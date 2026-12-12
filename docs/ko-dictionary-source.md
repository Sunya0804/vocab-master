# English entries in Korean Wiktionary | 한국어 위키낱말사전의 영어 항목

**Attribution for the data:** [한국어 위키낱말사전 기여자](https://ko.wiktionary.org/)
(Wiktionary contributors), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ko).
Extracted by [Kaikki.org](https://kaikki.org/kowiktionary/rawdata.html)
using [Wiktextract](https://github.com/tatuylonen/wiktextract); selected and
edited for Vocab Master. This supplement and its adaptations remain
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). This notice
concerns the dictionary data, not unrelated application code.

When displaying an entry, link the headword to its original page
(e.g. [bottle](https://ko.wiktionary.org/wiki/bottle#영어)), where edit
history identifies contributors. Use the exact NFC key, replace spaces with
underscores, URL-encode as one path component, and append `#영어`.
Recommended visible credit:

> 한국어 위키낱말사전 기여자 · Kaikki.org/Wiktextract 추출 · Vocab Master 선별·수정 · CC BY-SA 4.0

## Provenance and modifications

- Source ID: `kowiktionary-20261101-wiktextract-20261102` (Korean Wiktionary
  dump 2026-11-01, extracted 2026-11-02, retrieved 2026-12-12).
- Source: [raw-wiktextract-data.jsonl.gz](https://kaikki.org/kowiktionary/raw-wiktextract-data.jsonl.gz)
  (rolling URL; preserve the pinned input separately for future rebuilds).
- Input SHA-256: `09d515e5f601058d0548c5cc712bf8c20b13ea6d68e5a075476ae43eb24de250`.
- Input scope: only English headwords (`lang_code=en`) from the Korean
  edition, not the English edition's entries in Korean. Preserve case, NFC,
  and source POS. Normalize spacing; select Korean glosses; remove leftover
  templates, source references, problematic markup, and duplicate senses.
  Correct a small set of mismatched POS labels by selecting among categories
  on the same source entry, including adjective *successive*. Preserve slang
  when identified by the source. Omit examples with explicit references or
  quote markers. Retain up to two short sentence/translation pairs from the
  same entry, including unambiguous inline pairs. A sampled typo is repaired
  and an unsuitable example for *bottle* is omitted. No machine translation
  is used in this data. Like other community dictionaries, the source may
  contain mistakes; not every sense or example has been individually reviewed.
- Keep this collection visibly separate from English Wiktionary: definitions,
  homonyms, POS and sense numbering do not necessarily match. Examples belong
  to a headword and POS group, not necessarily to the first definition.

## Build and verify

With Python 3.10+ (standard library only) and the pinned gzip input:

```sh
python3 build-ko-en.py raw-wiktextract-data.jsonl.gz --out ko-en.json.gz
```

The builder rejects an input hash mismatch, checks the data shape, sample
entries and all example counts/language boundaries, and verifies the gzip
round trip. No online API, credentials, or search history are needed.

- Format: gzip of a UTF-8 JSON object. Each key is an original-case English
  headword; each value is an array of objects with `pos` (source POS code),
  `glosses` (Korean strings), and `examples` (pairs of English and Korean
  strings). Some entries have `pos: "unknown"` or no examples.
- Generated output: 15,346 unique headwords, 16,312 POS groups, 21,545 glosses,
  1,656 bilingual example pairs across 1,349 headwords. This supplement is
  not a translation of every headword in a separate full-text index.
- Uncompressed JSON: 1,850,252 bytes; SHA-256
  `986a503f2d962c08e599cda61c4f424e06099a15fe2332ac8adc79406d59b48d`.
- Gzip (Python 3.12): 541,056 bytes; SHA-256
  `cdd32d49384c91421516353bd79638b1f185bfc77add2a2317a8177222e1bf16`.
  Verify JSON hash across different versions of zlib.
