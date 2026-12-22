"""Offline source/immutability checks, with only codec/network replaced by mocks."""
import hashlib, importlib, json, os, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import verify_canary as v

class Canary(unittest.TestCase):
    def setUp(self):
        self.d=tempfile.TemporaryDirectory()
        self.addCleanup(self.d.cleanup)
        self.root=Path(self.d.name)
        self.prev=os.getcwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir,self.prev)
        self.payload=b"abc"*60; sha=hashlib.sha256(self.payload).hexdigest()
        fname=f"{v.KEY}-{sha[:16]}.mp3"
        self.items=[("p1-"+str(i),"0"*64) for i in range(857,865)]
        self.track=dict(file=fname,sha256=sha,url=v.BASE+v.TAG+'/'+fname,cues=[dict(id=k,sourceHash=h) for k,h in self.items])
        self.meta=dict(schema=1,key="en-practice-1",revision=v.BANK,bankSha256="e"*64,tracks=[self.track])
        self.patch("source",return_value=("e"*64,self.items))
        self.patch("check",return_value=8)
    def patch(self,k,**args):
        x=patch.object(v,k,**args);self.addCleanup(x.stop);return x.start()
    def test_valid(self):
        self.patch("get",side_effect=[self.payload,self.payload[:64]])
        v.proof(self.meta,self.root,True)
        self.assertIn("Verified remote",Path("report.txt").read_text())
    def test_stale_source(self):
        self.track["cues"][3]["sourceHash"]="9"*64
        with self.assertRaisesRegex(ValueError,"cues"):v.proof(self.meta,self.root)
    def test_incomplete(self):
        self.track["cues"].pop()
        with self.assertRaisesRegex(ValueError,"cues"):v.proof(self.meta,self.root)
    def test_corrupt_remote(self):
        self.patch("get",return_value=b"x"*180)
        with self.assertRaisesRegex(ValueError,"wrong bytes"):v.proof(self.meta,self.root,True)
    def test_wrong_range(self):
        self.patch("get",side_effect=[self.payload,b"x"*64])
        with self.assertRaisesRegex(ValueError,"range mismatch"):v.proof(self.meta,self.root,True)
    def test_wrong_host(self):
        self.track["url"]="https://other.invalid/file"
        with self.assertRaisesRegex(ValueError,"remote source"):v.proof(self.meta,self.root,True)
    def test_partial_upload(self):
        self.patch("release",return_value=dict(draft=False,assets=[dict(name=v.KEY+".json")]))
        with self.assertRaisesRegex(ValueError,"partial"):v.published()
    def test_decline_foreign_filename(self):
        self.track["file"]="../outside.mp3"
        with self.assertRaisesRegex(ValueError,"filename"):v.proof(self.meta,self.root)
if __name__=="__main__":unittest.main()
