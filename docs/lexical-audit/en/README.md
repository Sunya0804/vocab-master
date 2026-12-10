# English built-in deck review

The combined TOEIC, 수능 and TEPS inventory contains **10,804 distinct card positions** across 7,817 normalized English headwords (1,649 multiword heads). Every card was inventoried, compared across packages and screened. **1,977 cards receive 2,619 additional labeled senses** (1,344 distinct headwords; 81 multiword heads). Of those cards 1,561 received a POS not previously labeled and 574 received a new reading under an already-labeled POS; the categories overlap. 460 added examples are bilingual. No original headword, Korean answer, card position, main example or existing additional example is rewritten. The overlay is keyed by package, zero-based index, *and* a copy of the original headword/gloss/POS. It must not be displayed for an anchor mismatch.

The artifact is a practical supplement, **not an exhaustive bilingual dictionary**. Our census covers every card; this does not mean a speaker individually ruled on every sense in every dictionary. Inspection combined British/American and exam/workplace vocabulary judgment, explicit source-card evidence, and programmatic checks. Every emitted entry has a Korean gloss; English dictionary definitions were not copied or machine-translated.

## Reproducibility and licensing

1. **Princeton WordNet 3.0** [database archive](https://wordnetcode.princeton.edu/3.0/WNdb-3.0.tar.gz), [licence](https://wordnet.princeton.edu/license-and-commercial-use). Archive SHA-256: `658b1ba191f5f98c2e9bae3e25c186013158f30ef779f191d2a44e5d25046dc8`; file `dict/index.sense`: `68b3a468cddfd8e92134b9b0624339a02a1b837159243c297c5f138a3d618392`. Source and copyright notice: [WORDNET-LICENSE.txt](WORDNET-LICENSE.txt). The derived `wordnet-index.tsv` selects only built-in headwords, folds WordNet’s adjective satellites into adjectives, maps POS labels to Korean and aggregates synset counts, total tagged counts and second-largest tagged count per POS. It does **not** redistribute dictionary definitions or examples. Tagged counts reflect WordNet's tagged corpora, not TOEIC usage, and zeros don't mean a sense is invalid. Match English headwords with lowercasing and underscore/space equivalence, not arbitrary stemming, splitting or synonym expansion. In particular, ambiguity inside a phrase's constituent words doesn't automatically make the phrase ambiguous. Proper-name homographs (e.g. Polish vs polish) require a case-sensitive editorial decision before adding Korean content.
2. Baseline: Sunya0804/vocab-master, main `04ca36baf1156a09337cb44dc76c179ccad5170d`. Reviewed native senses and examples come from that repository's `packages/{toeic,suneung,teps}.json` and `docs/senses/{final,suneung-final,teps-final}.json`. `native` in `reviewed.tsv` bridges missing POS with explicitly screened native glosses; it only applies when a target lacks that POS. `extra` includes manually selected same-POS readings from native examples. Never blindly zip POS labels and semicolon-delimited meanings: e.g. original's noun is 원본, not 최초의, 독창적인. The other source groups are authored learner glosses: `primary` high-ranked and follow-up candidates, `a/b/c` other WordNet candidate ranges, `cross` and `family` cross-package and common-usage reconciliation, `d` additional same-POS/phrase review. Exam-specific Korean glosses and examples are original or reused from existing authored repo content. No externally scraped bilingual dictionary text is included.
3. Inspect `reviewed.tsv` to adapt/extend author decisions. Columns are source, canonical English head, POS, Korean meaning, Korean duplicate-detection markers (separated by |), optional English and Korean example. A marker suffixed @ matches only a full gloss segment; two-character tokens do not become false positives inside a different Korean word (전하 versus 충전하다). This is **not** a semantic proof: wording, context or source label errors can require explicit decisions. Independently authored POS and glosses are applied only where not already represented, taking into account the existing card's POS and Korean wording. A previously unlabeled POS may be clarified even when its reading appeared without a POS label in the base gloss.
4. Build from the repository root, offline, on Python 3.9+:

   ```sh
   python3 scripts/lexical-audit/build-english.py
   python3 scripts/lexical-audit/build-english.py --check
   python3 scripts/lexical-audit/check-english.py
   # Only when expanding the vocabulary or rechecking the external snapshot:
   python3 scripts/lexical-audit/project-english-wordnet.py /path/to/WordNet-3.0/dict/index.sense --out docs/lexical-audit/en/wordnet-index.tsv
   ```

   The supplemental JSON feeds the app's offline data build. The compressed tab-separated full-inventory ledger is for maintainers, not the app or quiz. Reprojection requires the pinned external file; ordinary builds/tests do not. `build-english.py --check` verifies deterministic output, including the uncompressed contents of the gzip ledger.

## Coverage and unresolved cases

| Deck | Original rows | Supplemented | Added senses |
|---|---:|---:|---:|
| TOEIC | 5,804 | 738 | 959 |
| 수능 | 3,000 | 760 | 1,008 |
| TEPS | 2,000 | 479 | 652 |

6,446 of 7,817 unique heads had exact WordNet evidence. **1,371 unmatched heads** include inflected forms, phrasal templates, functional words and highly compositional collocations. Some unmatched phrases were supplemented editorially (e.g. *on sale*: 할인 판매 중인); absence in WordNet is neither an error nor evidence that the existing gloss is complete. `inventory.tsv.gz` has a row for every card, including all no-reference matches, exact POS signals and polysemy signals. The ledger still contains **86 distinct head/POS pairs** with at least one tagged usage and no matching base/supplemental POS in at least one package, plus untagged POS and same-POS polysemy signals. These may be non-equivalent POS conventions (someone), names (Polish), colloquial conversions, or uncommon domain readings; they are **candidates**, not 86 confirmed errors. A multi-synset flag counts dictionary groupings, not missing Korean meanings. Keep candidates visible for a later teacher or native-speaker review rather than presenting every rare or literal reading as required.

Examples: TOEIC Day 2, overall card #37 (zero-based index 36) *bottle* retains verb 병에 담다 and gains noun 병 with a native example. 수능 *bottle* (index 520) gains the reverse. *school* can also refer to a school of thought or a school of fish; *take off* can mean to remove clothing or rapidly become successful. The engine does not treat these supplemental answers as replacements for existing quiz answers.
