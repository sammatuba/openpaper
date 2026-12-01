# Verification: reading companion

Intent: [INTENT-reading-companion.md](INTENT-reading-companion.md). Base: `master` at `038291c5`, uncommitted. Run on 2026-11-30 in WSL.

## What was run

| Check | Result |
| --- | --- |
| Server unit, `tests.test_reading_companion` with `tests.test_project_reading` | 27 OK (28 after review fixes) |
| Server suite, `unittest discover -s tests` | 725 OK, 149 skipped (the PostgreSQL-only suites, run below) |
| Isolated PostgreSQL, `scripts/ci/run_isolated_postgres.py` with the new `tests.test_reading_companion_postgres` | 226 OK (230 after review fixes) |
| Client unit, `npm run test:textfold` with the new `test-reading-companion.cjs` | pass |
| `tsc --noEmit`, `eslint` on the three changed or new client files | pass |
| Production build (`npm run build`) | pass |
| New browser check `test:reading-companion:browser`, 1440 and 390 px | pass |
| Every existing browser check at 1440 and 390 px: reading-record, reading-first, tutor, project-tutor, investigation, research-overview, project-workflow, map-touch, flow (including reduced motion), canvas | pass, each on its first run |
| `git diff --check` | pass |
| `scripts/research/companion_eval.py` against a fake model and a generated PDF | runs, writes its report, flags the planted problems |

The new PostgreSQL suite covers: GET never calls the model; the guide written, replaced (one row), scoped to its reader; staleness ignores spacing and follows a changed question; outsider and foreign paper get 404; failures (model error, unparsable answer, nothing usable) answer 502 and store nothing; 409 for a paper with no text; check quotations located (found lines, invented one null); a check writes nothing; 422 for blank text or an unknown question; cascade on project deletion; migration upgrade, downgrade, upgrade.

The browser check covers, at both widths: the page without a guide is slice 1's and asks nothing on load; a failed guide; the guide's prompts and pointers with an empty question falling back; a check with a verified and an unverified quotation, nothing settled, wording and follow-up, no grading words; attaching a verified quotation (stored with its lines) and the check then marked as about an earlier answer; "Use this wording", Undo, and Undo gone once the reader edits; a failed check keeping the last one; a stale guide after reload with the check not kept.

Screenshots: `.meos/artifacts/reading-companion/` (ignored).

## Not run

- **The real-model run.** No model was called. Whether the prompts hold a real model to one question per turn, verbatim quotations, a warranted "does not settle" and no grading is unmeasured. `scripts/research/companion_eval.py` is ready for it and needs the owner's go (it spends model credits).
- Formatters. The slice 1 files these sit beside are not black-formatted, so the new code follows their layout.
- Production, a signed-in session, a real phone.

## Review

`./meos review --base HEAD` did not run: codex refused to write its report ("path contains a reparse point" on `.meos/reviews/…`). A fresh Claude reviewer agent stood in (same model family as the author), given the intent and the files, not the author's conclusions. Verdict: **accept with findings**, 2 important and 6 minor. It found no path by which model text enters the record without a press, and none by which an unlocated quotation is shown with lines. All eight fixed:

| # | Finding | Fix | Test |
| --- | --- | --- | --- |
| 1 | No cost guard on whole-paper model calls | Plan allowance (drafting's `quota`) and 40 calls per reader per hour, both 429 before the model | `SpendTests`; `test_companion_calls_are_capped_per_reader`; `test_the_plan_allowance_is_checked_first` |
| 2 | Guide not reset on a change of account; could stick on "loading" | `useGuide` subscribes to the session and reads again; a write answered for an earlier session is dropped | Not covered by a browser check: a change of account on one page cannot be produced in the mocked journey (sign-out leaves the page) |
| 3 | Guide written during a question edit labelled current | `stale` computed against the question re-read after the call | Postgres, edit during the call |
| 4 | Race retry crashed when the row was gone; membership not re-read | Re-read access and project membership after the call; 404 when nothing to store against | Postgres, raced write replaced; paper removed during the call is 404 and stores nothing |
| 5 | Second wording lost the reader's text for Undo | The earliest text is kept while the answer still reads as the last wording | Browser, two wordings then Undo |
| 6 | Double click sent two checks | Ref guard | Browser, double click sends one |
| 7 | Six disabled check buttons on an empty page | Shown only under an answer with text (or with a check or error to show) | Browser |
| 8 | Malformed stored question would break the page | Every question's shape is validated; `guidePrompt` checks types | Client unit |

Test gaps it named, now covered: another reader's POST leaves a guide unchanged; a check on a PDF with no extracted text; the upsert race.

After the fixes: server unit 28 OK; isolated PostgreSQL 230 OK; client units, `tsc`, lint, build; all 12 browser checks at 1440 and 390 px pass. The fixes are not re-reviewed.

## Local evaluation follow-up, 2026-12-01

The evaluator now counts an unusable guide as a failure, flags reader-directed praise or grading in reading pointers, and flags a served follow-up with no question mark. Paper metrics such as "F1 score" are allowed in pointers.

All 39 research-script tests passed. With a generated PDF and a stub provider, the evaluator returned 0 for a clean guide and 1 for a failed guide. The Markdown totals and JSON findings agreed in both runs. The MEOS review command again hit the WSL reparse-point error. An independent agent reviewed the evaluator changes and accepted them after the F1 pointer regression was added.

The owner chose a local-only run. Real-model behavior on the three TARA papers remains unmeasured.
