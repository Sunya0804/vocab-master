import unittest
from render_de import *
def group(title,text):return {'title':title,'text':text,'plays':2,'items':[dict(q='?',options=['1','2'],answer=0)]}
class CastTests(unittest.TestCase):
 def test_never_split_news_dashes_or_colons(self):
  g=group('Teil 2 · Durchsage','Bitte aufpassen: Der Bus kommt – allerdings später.');a,s=turns(g,'a1')
  self.assertEqual(s,[('Narration',g['text'])])
 def test_a1_authored(self):
  t=group('Teil 1 · Gespräch 1','Wohin? – Nach Berlin. – Gut.')
  _,seq=plan(t,'a1','x');self.assertEqual(seq[0][1],seq[2][1]);self.assertNotEqual(seq[0][1],seq[1][1]);self.assertEqual(seq[0][2],'Wohin?')
 def test_authored_qa(self):
  g=group('Teil 3','Herr Weber: Wie spät ist es?\nFrau Rock: Halb sieben.\nHerr Weber: Vielen Dank.')
  _,s=plan(g,'b2','v');self.assertEqual([x[1] for x in s],['thorsten','kerstin','thorsten'])
 def test_named_narrator(self):
  g=group('Teil 1 · Hinweis','Hier spricht Frau Roth aus der Hausverwaltung.')
  self.assertEqual(plan(g,'a2','q')[1][0][1],'kerstin')
 def test_distinct_third(self):
  g=group('3.','Moderation: Beginnen wir.\nHerr Schmidt: Gern.\nFrau Lang: Bitte.\nHerr Schmidt: Ja.')
  _,s=plan(g,'b2','v');self.assertEqual(len(set(x[1] for x in s)),3);self.assertEqual(s[1][1],s[3][1])
 def test_multiline_not_fake_speakers(self):
  g=group('Vortrag','Ein Problem: Die Spitze dreht sich.\nNun zu den Kosten: Diese fallen später an.')
  self.assertEqual(turns(g,'c1')[1],[('Narration',g['text'])])
 def test_source_hash_changes_answer(self):
  g=group('T','Text');a=rowhash(g);g['items'][0]['answer']=1;self.assertNotEqual(a,rowhash(g))
if __name__=='__main__':unittest.main()
