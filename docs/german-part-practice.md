# German section practice

In 문제 → 독일어, the top section is the existing independent mock exams. The next section, **파트별 연습**, links to independent practice by CEFR level and by listening, reading, writing or speaking. A second filter on each skill page lets the learner run only a specific Teil rather than a whole set. The two modes have separate attempt state. Links, selections and tests do not share TOEIC IDs, or German mock session keys. German mocks keep all of their original links.

| CEFR | Set equivalents | Listening / set | Reading / set | Writing / set | Speaking / set |
| --- | ---: | ---: | ---: | ---: | ---: |
| A1 | 9 | 15 | 15 | 2 | 3 |
| A2 | 9 | 20 | 20 | 2 | 3 |
| B1 | 8 | 30 | 30 | 3 | 3 |
| B2 | 8 | 30 | 30 | 2 | 2 |
| C1 | 8 | 30 | 30 | 2 | 2 |
| C2 | 8 | 30 | 30 | 2 | 2 |
| Total | 50 | 1,275 | 1,275 | 108 | 126 |

The self-authored practice bank is separate from the existing 30 mock exams. It is not official Goethe content or an official score. “50 exam equivalents” describes coverage by the same item/task counts per level, not 50 more timed exams or an exact simulation of a certified exam. The label “Part” in the practice menu is an app navigation label for a skill, not an official Goethe subtest label.

The bank is loaded on demand, one CEFR level at a time, and cached separately from the mocks. Objective practice grades one passage/audio group at a time, revealing the answer and Korean explanation after grading. The result view lets the learner review all groups. Writing and speaking provide original sample responses and Korean self-check criteria, not automated grading. Listening uses the device’s installed German voice and has a transcript fallback. The local microphone and draft behavior are the same as in the existing German mocks. Attempt progress and text drafts are browser-session data; there is no cloud sync for this bank.

Checks: `node --test test/german-exam.test.js test/german-practice.test.js`. The practice tests cover all six counts, runtime validation, answer ranges, repeated sources/tasks across both banks and Korean explanation/self-check fields. These checks do not substitute for a native-speaker editorial review.
