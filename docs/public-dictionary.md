# Public English and German dictionary lookup

The app's English and German search scopes filter the local learning books and, when needed, query the same language's index from [FreeDictionaryAPI.com](https://freedictionaryapi.com/) on explicit submission. The separate “단어장 전체” scope preserves combined local search. The app sends only the headword and language code, with no credentials or referrer. The API searches its public English Wiktionary database; this repo does not mirror that entire corpus. Each browser retains up to 120 normalized successful lookups for reuse, including offline. Service-worker upgrades preserve that cache.

Definitions, ordinary usage examples, usage labels, forms, and available Korean equivalents come from English Wiktionary contributors via [FreeDictionaryAPI.com](https://freedictionaryapi.com/), licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Each result links to its source article and license. Rendering limits long lists and omits attestations/quotations. Labels such as slang and grammatical gender are shown only when supplied. The app-authored Korean explanations and usage examples for archduke and imperialism are displayed separately. Repository-managed Korean translations are labeled separately from the source glosses.

## English autocomplete and Korean reading support

The English prefix index includes 1,388,298 distinct searchable headwords/forms after normalization from the complete 1,499,161-row Kaikki English postprocessed JSONL snapshot (English Wiktionary dump 2026-10-01). A text-search filter omits symbol-only, overlong, or unsupported forms; this is not a claim that every possible English word exists in the dataset. The normalizer preserves headword casing and records 21,394 titles with a source slang sense and 2,501 with Hangul translation candidates. A small bundled manifest serves one-letter suggestions, then the browser retrieves only the relevant content-hashed gzip ranges. All title data are derived from [English Wiktionary](https://en.wiktionary.org/) via [Kaikki/Wiktextract](https://kaikki.org/dictionary/English/) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Regenerate with `python scripts/build-dictionary-index.py <full-en.jsonl> data/english-dictionary`.

The Korean lexical supplement is drawn from the [Korean Wiktionary](https://ko.wiktionary.org/) dump of 2026-11-01 via Kaikki/Wiktextract: 15,346 headwords, 21,545 grouped Korean glosses, and 1,656 bilingual example pairs. It is shown as a distinct source because its senses are not guaranteed to align with the English entry. See [generation and attribution](ko-dictionary-source.md). Create assets with `python scripts/shard-korean-dictionary.py <normalized-ko-en.json.gz> data/english-dictionary`.

The complete raw English snapshot was downloaded for indexing, but the app does not download that multi-gigabyte raw dump on each phone. Full English senses still come from the original live public dictionary and are kept in the existing bounded lookup cache. Previously loaded autocomplete and Korean ranges can be reused offline.

Where a public English definition or example has no Korean text, the reader may explicitly request a labeled automatic interpretation. The app tries [Chrome's Translator API](https://developer.chrome.com/docs/ai/translator-api) on the device and otherwise sends only the selected public dictionary sentence to [MyMemory](https://mymemory.translated.net/doc/spec.php). It never sends learner notes, the typed query, or imported wordbook examples to the translation service. MyMemory's anonymous quota applies and the provider can keep text; the app does not persist or redistribute its machine responses. On failures, original text remains available.

## Korean overlays for English definitions and usage examples

The selected English texts are from [English Wiktionary contributors](https://en.wiktionary.org/) via [Kaikki/Wiktextract](https://kaikki.org/dictionary/English/), English dump 2026-10-01. They were filtered, normalized and adapted with AI-generated Korean translations. The data and adaptations in `data/english-dictionary/auto/` remain [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Each result links to the article and its edit history via the headword. Translations are not official Wiktionary translations and may be imperfect. Only ordinary usage examples are eligible, not attributed quotations or attestations.

English autocomplete is unchanged. On a suggestion pick or explicit lookup, a local translation hit displays the original and Korean together without an external provider request. “온라인 원문 더 보기” explicitly requests additional senses. Local study notes and Korean Wiktionary entries remain distinct. Online entries retain any source-provided Korean; redundant manual translation buttons are suppressed only for exact matches of headword, part of speech, source kind and normalized text. With no overlay, the existing public lookup remains available. Previously loaded routes and recent packs can work offline, not the whole corpus.

From the repository root, run `python3 scripts/pack-dictionary-ko.py reviewed.jsonl [more.jsonl ...]` for each reviewed release. Provide UTF-8 JSON lines with `headword`, `pos`, `kind` (`gloss` or `example`), English `text` and Korean `ko`. Optional `labels` are lists of source usage tags. Include `aliases` only for verified exact same source texts (objects containing `headword`, `pos`, optional `labels`). Optional `id` is the hex SHA-256 of UTF-8 kind, LF, then NFC text with whitespace runs collapsed and outer whitespace removed. Never commit input queues. Keep the prior data directory, run the publisher once per release, check counts, and publish new packs and changed routes atomically.

The browser requests just one of eight active route catalogs by SHA-256 of the lowercased, cleaned English headword. Each gzip pack is content-addressed (≤110,000 bytes). A Bloom filter (20 bits per headword, eight probes) skips unrelated packs. False positives cannot supply a translation without an exact record. Catalogs roll over at 75 kB: previous filters freeze in numbered segments and only the small active catalog changes. Active routes refresh after two minutes in memory, then use network-first with cached fallback. Never renumber or rewrite frozen segments; no global manifest download or shell bump is needed for data-only releases. If a bucket approaches the reader limit of 64 archived segments, introduce a versioned route family and rebuild from the reviewed inputs before changing the reader, retaining old files for cached builds.

### App-authored usage examples

The optional **직접 작성 예문** section contains independently written English
sentences and matching Korean translations. These sentences are not quotations
or translations of withheld source examples. A usage example is shown only for
an exact, already published English Wiktionary sense (the same headword, part of
speech and gloss). The adjacent meaning remains credited to its existing source
under the terms described above. The source dictionary and historical example
exclusions are unchanged. The supplementary examples are stored separately
under `data/english-dictionary/authored/` and are requested only on explicit
English dictionary lookup, not while typing.
