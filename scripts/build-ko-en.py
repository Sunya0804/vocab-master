#!/usr/bin/env python3
"""Rebuild the English subset of the Korean Wiktionary gloss supplement.

Source / attribution / license: see KO-EN-SOURCE.md. Uses Python 3.10+ stdlib.
This is a separate Korean dictionary, not a translation aligned to enwiktionary.
"""
import argparse
import collections
import gzip
import hashlib
import json
from pathlib import Path
import re
import unicodedata

SOURCE = "https://kaikki.org/kowiktionary/raw-wiktextract-data.jsonl.gz"
SOURCE_ID = "kowiktionary-20261101-wiktextract-20261102"
SOURCE_SHA256 = "09d515e5f601058d0548c5cc712bf8c20b13ea6d68e5a075476ae43eb24de250"
HANGUL = re.compile("[가-힣]")
# Only retain natural plain text; never turn Wiktionary markup into HTML.
UNSAFE = re.compile(
    r"[<>|{}\\`]|\[\[|\]\]|https?://|www\.|(?:^|\s):?w:|"
    r"&(?:#?[0-9a-zA-Z]+);|(?:javascript|data|file):|\b(?:lua|template) error|"
    r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufffd]",
    re.IGNORECASE,
)
SOURCE_MARKER = re.compile(
    r"[《》〈〉「」『』“”\"©]|\b\d{4}\b|[가-힣]*출처\s*[:：]|출전[:：]|"
    r"\b(?:Tatoeba|VOA|Wikimedia|Wikipedia|ISBN|CC BY|public domain)\b|위키백과|타토에바|공공누리",
    re.I,
)
# A few entries in the pinned extraction have multiple source POS categories
# but the extractor attached the wrong category to a Korean gloss. Preserve
# the actual gloss text and choose only categories present on the source page.
CORRECTED = {
    "adj": {"candid", "instrumental", "peremptory", "successive", "virtuous"},
    "noun": {"waitress", "wench", "breadcrumb", "savvy"},
    "verb": {"harry", "scrutinize"},
    "adv": {"more or less", "entirely", "precisely"},
}
SPLIT_POS = {
    ("necessary", "필요한 행동, 물건."): "noun",
    ("quiver", "화살통."): "noun",
    ("quiver", "민첩한."): "adj",
    ("dominant", "(음악) 굴림"): "noun",
}
POS_CAT = {"noun": "영어 명사", "verb": "영어 동사", "adj": "영어 형용사", "adv": "영어 부사"}


def clean(s):
    if not isinstance(s, str) or UNSAFE.search(s):
        return ""
    return " ".join(unicodedata.normalize("NFC", s).split())


def gloss_of(sense):
    # Wiktextract nested glosses contain all ancestors. The last is the
    # actual definition; avoid repeating section headings as translations.
    if not sense.get("glosses") or "no-gloss" in sense.get("tags", []):
        return ""
    g = sense["glosses"][-1]
    if not isinstance(g, str):
        return ""
    # Source uses angle brackets around Korean grammar labels, e.g. <가산>.
    g = re.sub(r"<([가-힣·・… ]{1,24})>", r"(\1)", g)
    g = re.sub(r"\s*\(부록:[^()]*\)", "", g)
    g = re.sub(r"^\d+\.\s+:?\s*", "", g)
    g = clean(g)
    if (not HANGUL.search(g) or len(g) > 320 or
            re.search(r"^,|출처\s*[:：]|◄|:s:en:|뜻풀이가 필요|틀을 지워|위키백과|다음 관용구로|관련된 의미['’]?$|분류:|[《》]", g)):
        return ""
    if "slang" in sense.get("tags", []) and "속어" not in g and "슬랭" not in g:
        g = "(속어) " + g
    return g


def pos_of(entry, gloss):
    word = entry["word"]
    pos = entry.get("pos", "unknown")
    correction = SPLIT_POS.get((word, gloss))
    if not correction:
        correction = next((p for p, terms in CORRECTED.items() if word in terms), None)
    if correction and POS_CAT[correction] in entry.get("categories", []):
        return correction
    return pos if re.fullmatch("[a-z][a-z-]{0,24}", pos) else "unknown"


def pair_of(example, word):
    # No imported quotes, explicit source references or notes. Include only
    # complete short sentences with an unambiguous EN / KO boundary.
    if any(key in example for key in ("ref", "note", "quote", "source")):
        return None
    en = clean(example.get("text"))
    ko = clean(example.get("translation"))
    if not en:
        return None
    if "translation" not in example:
        pair = re.fullmatch(r"([^가-힣]+?[.?!])(?:\s+|\s*[:：]\s*)([가-힣].+)", en)
        if not pair:
            return None
        en, ko = pair.groups()
    if (not 5 <= len(en) <= 132 or not 3 <= len(ko) <= 150 or
            not 2 <= len(en.split()) <= 20 or len(HANGUL.findall(ko)) < 2 or
            SOURCE_MARKER.search(en + " " + ko) or
            not re.fullmatch(r"[A-Z][A-Za-z0-9 ,‘’'\-]+[.!?]", en) or
            not re.fullmatch(r"[가-힣0-9][가-힣0-9 ,·‘’'\-]+[.!?]", ko)):
        return None
    # Require a literal headword (or ordinary regular inflection). Do not
    # join examples from other entries by searching for substrings.
    if not re.search(r"(?<!\w)" + re.escape(word) + r"(?:s|es|d|ed|ing)?(?!\w)", en, re.I):
        return None
    # Sample review: the source gloss for 'bottle' as a verb was paired
    # with an adjective and its Korean translation omitted bottled entirely.
    if en == "We have bottled water, juice, and Coke.":
        return None
    return [en, ko.replace("보혐료", "보험료")]


def build(path):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != SOURCE_SHA256:
        raise SystemExit(f"Input SHA256 mismatch ({digest}). {SOURCE} is a rolling URL; review and pin the new dump before rebuilding.")
    groups = {}
    candidate_pairs = collections.defaultdict(list)
    stats = collections.Counter()
    with gzip.open(path, "rt", encoding="utf-8") as raw:
        for line in raw:
            entry = json.loads(line)
            if entry.get("lang_code") != "en":
                continue
            stats["english_source_entries"] += 1
            word = clean(entry.get("word"))
            if (not word or len(word) > 100 or not re.search("[a-zA-Z]", word) or
                    HANGUL.search(word) or word in ("__proto__", "prototype", "constructor")):
                continue
            for sense in entry.get("senses", []):
                stats["english_source_senses"] += 1
                g = gloss_of(sense)
                if not g:
                    continue
                pos = pos_of(entry, g)
                group = groups.setdefault(word, {}).setdefault(pos, {"pos": pos, "glosses": [], "examples": []})
                if g not in group["glosses"]:
                    group["glosses"].append(g)
                for ex in sense.get("examples", []):
                    pair = pair_of(ex, word)
                    if pair and pair not in candidate_pairs[word, pos]:
                        candidate_pairs[word, pos].append(pair)

    out = {}
    for word in sorted(groups):
        out[word] = list(groups[word].values())
        seen = set()
        # Prefer one example per POS before a second example of the same POS.
        for _ in range(2):
            for group in out[word]:
                if len(seen) == 2:
                    break
                for pair in candidate_pairs[word, group["pos"]]:
                    if pair[0] not in seen:
                        seen.add(pair[0])
                        group["examples"].append(pair)
                        break
        stats["paired_examples"] += len(seen)
        stats["words_with_examples"] += bool(seen)
        stats["glosses"] += sum(len(group["glosses"]) for group in out[word])
        stats["pos_groups"] += len(out[word])
    stats["headwords"] = len(out)
    return out, dict(stats)


def audit(data):
    assert len(data) > 14000
    assert {g["pos"] for g in data["bottle"]} == {"noun", "verb"}
    assert data["successive"][0]["pos"] == "adj"
    assert "연속적인" in data["successive"][0]["glosses"][0]
    assert data["polite"][0]["examples"] and data["successive"][0]["examples"]
    assert "제국주의" in data["imperialism"][0]["glosses"][0]
    for word, groups in data.items():
        assert word == clean(word) and groups
        assert sum(len(g["examples"]) for g in groups) <= 2
        for g in groups:
            assert set(g) == {"pos", "glosses", "examples"} and g["glosses"]
            assert all(clean(t) == t and HANGUL.search(t) for t in g["glosses"])
            for en, ko in g["examples"]:
                assert not HANGUL.search(en) and HANGUL.search(ko) and not SOURCE_MARKER.search(en + " " + ko)
                assert clean(en) == en and clean(ko) == ko


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="Pinned raw-wiktextract-data.jsonl.gz")
    parser.add_argument("--out", type=Path, default=Path("ko-en.json.gz"))
    args = parser.parse_args()
    data, stats = build(args.source)
    audit(data)
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with args.out.open("wb") as f, gzip.GzipFile(filename="", mode="wb", fileobj=f, compresslevel=9, mtime=0) as gz:
        gz.write(payload)
    blob = args.out.read_bytes()
    assert json.loads(gzip.decompress(blob)) == data
    print(json.dumps(dict(source=SOURCE_ID, source_sha256=SOURCE_SHA256, **stats,
                          json_bytes=len(payload), gzip_bytes=len(blob),
                          json_sha256=hashlib.sha256(payload).hexdigest(),
                          gzip_sha256=hashlib.sha256(blob).hexdigest()), indent=2))


if __name__ == "__main__":
    main()
