# Example cloze coverage audit

The repeatable command is `node scripts/build-cloze-lookup.cjs --check`. It scans all 9 bundled books (29,161 physical rows: 10,804 English; 18,357 German). German level books are cumulative, so these are not counts of distinct words.

- 27,951 rows support at least one cloze, validating 27,950 primary and 636 supplemental example positions.
- There are 11,099 English and 4,113 German distinct eligible headword/example combinations.
- 1,210 rows do not currently make a cloze, because the existing example matcher cannot safely identify a target or because a usable example is absent. The audit does not turn those rows into speculative questions.
- Every indexed headword, and applicable German noun aliases without the article, was checked against its language's generated router. The index is probabilistic only for routing, and cannot invent or display a definition. The app loads a candidate book if needed and then checks the exact registered headword/senses.
- If no local definition is confirmed, the learner can request an explicit lookup from the public dictionary. No original-answer scores are changed by the meaning display, and an alternate expression is not asserted to be wrong in every context. This is exhaustive book/example coverage, not a claim that every possible wrong word has a manually written pairwise contrast.
