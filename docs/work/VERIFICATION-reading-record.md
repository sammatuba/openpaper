# Verification: Read destination and the reading record

Slice 1 of [STRATEGY-reading-first.md](STRATEGY-reading-first.md), against [INTENT-reading-record.md](INTENT-reading-record.md). Layout as recommended (owner's "proceed as recommended" and "focus on executing the next steps"): the six questions are the page and the paper is the docked reader beside it, widened to 58% on this route.

## What was built

- **Server.** Table `project_paper_reading` (migration `project_reading_01`, parent `research_core_01`); strict record schema (`app/schemas/reading.py`); service `app/services/reading.py`; router `app/api/projects/project_reading_api.py` mounted under `/api/projects`: `GET /{project}/readings`, `GET|PUT /{project}/readings/{paper}` (ETag `"reading:{project}:{paper}:{revision}"`, `If-Match` required, proxy-suffixed tags accepted), `POST /{project}/investigation/sources/{paper}/locate`. Locate folds ligatures, typographic quotes and dashes, case and NFKC forms, joins words hyphenated across a line break, collapses whitespace, and falls back to a match with whitespace removed for extraction that joined words.
- **Client.** `lib/reading.ts`; `ReadingsProvider` (once per project, in the layout); routes `/projects/{id}/read` (`ReadList`) and `/projects/{id}/read/{paperId}` (`ReadGuide`); "Read" in the workspace bar after Overview; the project reader reports text selections (`onTextSelected`, an optional prop of the PDF viewer); Evidence opens a finding linked by `?finding=`.
- **Slice 0 surfaces.** The line reads "Read 2 of 9 papers · findings captured from 3"; it falls back to slice 0's findings line when reading records cannot be loaded. "Read a paper" is done when one paper is marked read (findings rule without records). Papers to read are those not marked read and link to the Read route. Canvas paper nodes carry the reading state (icon, `data-reading`, label) and the toolbar says how many are read; a paper's detail offers "Read it".

## Checks run

| Check | Result |
| --- | --- |
| Server unit suite (`unittest discover`) | 708 tests OK (145 skipped: need PostgreSQL) |
| `tests.test_project_reading`: record bounds and refusals; locate on clean text, across a line break, hyphenated (three spellings), ligature and typographic marks, repeated, joined words (flagged not exact), a phrase that only matches with word boundaries erased ("no table" in "notable": not found), a match starting or ending inside a word ("significant change" in "insignificant change": not found, with or without spacing), a word broken across lines by a hyphen or joined by one ("in-⏎significant", "change-⏎able", "non-significant": not found), absent and empty | 14 OK |
| Isolated PostgreSQL runner, all suites including new `test_project_reading_postgres` (a read creates no row; 428; save; 412 on stale; weak and `-gzip` tags; 422 out of bounds; viewer has their own record and never sees the owner's; outsider 404 on list, read and save; unknown paper 404; removed paper not served and kept, re-added served; cascade on project deletion; a save answered with its own revision when another session saves right after its commit; locate found/absent/no text/unknown paper/empty/outsider; migration upgrade, downgrade, upgrade) | 222 tests OK |
| `test_single_additive_migration_head` updated to head `project_reading_01` | OK |
| Client unit scripts (`test:textfold`, now with `test-reading.cjs`, including the word-bounded quotation check capture uses, and `test-reading-drafts.cjs`: account change with a failed and with an in-flight save, a read arriving after a save, a removed and re-added paper with and without a change meanwhile, replacing with a newer copy) | OK |
| `tsc --noEmit`, `next lint` on the changed files, ESLint on the changed browser scripts, `npm run build` | OK |
| New browser check `test:reading-record:browser`, 1440 and 390 px | OK |
| Every existing browser check: reading-first, investigation, project-workflow, canvas, project-tutor, tutor, research-overview, flow, map-touch | OK, with `test:flow` flaky on the final build: it passed twice in three reruns, failing once on its timing assertion that project requests are still in flight when the cached name shows and once on a 30 s page-load timeout. Nothing in the last round touches that path, and it passed on every earlier build of this slice. |

The new browser check covers: list states and the bar order; the guide with the question and the abstract; the paper docked and wider at 1440, not over the questions on arrival at 390 ("Show paper" opens it); autosave creating the record as "reading"; a selection made in the PDF text layer attached and located (1440), a typed passage located (390), a typed passage not located and kept with its page; mark read, unmark (saved, list and line follow), mark again; leaving by "All papers" while a save is on its way (it lands), after a failed save (shown again and saved on reopening), and after a conflict (still there on return with the typed text); a return visit restoring the record; the reading line on Overview, Discuss and the canvas toolbar, nodes and question detail, and the guide step done; a refresh of the readings that fails after one that worked (falls back); capture as a finding landing on that finding in Evidence with every field carried and anchored to the located lines, with no investigation write; capture from an unlocated passage giving an unbound finding whose card shows the paper, page and quotation; a selection over 2,000 characters refused with the selection kept (1440); a stale save keeping what was typed and "Load the newer copy", which keeps the draft and the offer when the newer copy cannot be loaded; a passage found approximately and twice still saying so after a reload; a Read list row after a failed refresh showing nothing of the old summary; the unbound finding then bound in Evidence (inspect, rebind, the passage offered); a failed save and Retry; a viewer saving their own record with no capture; a paper not in the project; the findings fall-back when readings fail; no papers.

## Changed existing checks

- `check-reading-first.cjs`, `check-project-workflow.cjs`, `check-investigation-workspace.cjs`: papers to read and the guide's "Open a paper" are links to the Read route now, not buttons opening the reader; assertions follow. Slice 0's focus-return assertions for those buttons are gone with the buttons.
- `check-investigation-workspace.cjs` serves the readings list as 503, so its journey runs on the findings fall-back (reading records are covered by the new check). Its test link for leaving the project is now fixed-position, so it no longer lengthens the document. Its "Back preserves the editor scroll position" assertion compares every ancestor including the document element, plus the launcher's position on screen; before it, a new assertion requires that neither the document nor the workspace shell has anything to scroll.

## Found and fixed while verifying

- On a phone the guide opened the paper over the questions on arrival: the width check started as "wide" for one render. It is now unknown until measured.
- The Read list could show a state one save behind after leaving a guide; it refreshes when it opens.
- The 44 px scroll on Write recorded in slice 0 as unexplained: screen-reader-only "Section title" labels in the Write editor are absolutely positioned, and no scroll container on the way up was positioned, so they were laid out against the page up to 1,600 px below the window. The document (and, once the shell was positioned, the shell) became scrollable, and focus or scrolling into view shifted the whole workspace, bar included. The shell and every project page's scroll container are now `relative`, which keeps such labels inside the container that scrolls them.

## Review

Round 1, `./meos review` (Codex), `.meos/reviews/20261129T103449Z.md`: **rework**, 2 blocking, 6 important, 2 minor. Disposition, all fixed:

| Finding | Fix |
| --- | --- |
| Blocking: leaving the guide could discard unsaved answers (client navigation, 412 on the way out, in-flight save cleared the dirty flag) | Answers live in `lib/reading-drafts.ts`, outside the page: a draft is acknowledged edit by edit, saves outlive the guide, a failure or conflict stays with the draft and is shown on return, closing the tab with any unacknowledged answer asks first. Browser check covers leaving during a delayed save, after a 500 and after a 412. |
| Blocking: capture could anchor a finding to text the reader never selected; a long passage was cut at 200 lines | Capture anchors only when the lines read now contain the whole attached quotation (`quoteInSource`, word boundaries kept) and the range is within one read; otherwise the finding is unbound with the quotation and page. Unit tests include the reviewer's case. |
| Locator matched a different phrase with word boundaries erased | Space-free matching only for quotations of 24+ letters and 4+ words, answered with `exact: false` and shown as "spacing differs there; check it"; capture never anchors on such a match. |
| A successful save could return another tab's revision | The answer is built under the row lock, before the commit. Two-session test. |
| Unbound finding gave no way to see what to bind | The Evidence card of an unbound finding with notes shows its paper and the notes (quotation, page). Browser check. |
| Long selection silently shortened | Refused with the length stated; the selection is kept. Browser check. |
| Failed refresh left stale counts shown as current | A failed refresh marks the counts unavailable; every surface falls back. Browser check. |
| Canvas question detail still findings-only | It shows "Read N of M papers." before the findings line when records are in. Browser check. |
| Minor: unmark untested | Tested. |
| Minor: weakened Write scroll check | Restored in full and extended; the real cause found and fixed (above). |

Round 2, `.meos/reviews/20261129T111835Z.md`: **rework**, 2 blocking, 4 important, 3 minor. Disposition, all fixed:

| Finding | Fix |
| --- | --- |
| Blocking: a draft could cross accounts in one tab and be saved as the next reader | Drafts belong to the investigation session: sign-out or an account change drops them, cancels queued saves and ignores answers still on their way; the guide and the readings list reload as the new reader. Unit tests with a failed and an in-flight save. |
| Blocking: a quotation could match from inside a word ("significant change" in "insignificant change") | The locator checks word boundaries against the original text at both ends, in both matching modes; the capture check does the same. Tests on both sides. |
| A read arriving after a save rolled the draft and its tag back | A read older than the draft's saved revision is ignored. Unit test. |
| "Load the newer copy" dropped the draft before the copy arrived | The draft is replaced only with the copy in hand; on failure the text and the offer stay with a message. Browser check. |
| A removed and re-added paper stayed "no longer in the project" | An authorized read recovers the draft: saved again if the record is unchanged, offered as a conflict if it changed. Unit tests. |
| Approximate and repeated matches lost their warning on return | `exact` and `occurrences` are kept on the passage (schema on both sides); capture never anchors an approximate match. Browser check after a reload. |
| Minor: stale icon and passage count after a failed refresh | Rows show nothing of a list that is not current. Browser check. |
| Minor: unbound finding not taken through binding | The browser check binds it in Evidence. |
| Minor: pointer totals | Updated. |

Round 3: the Codex review ran out of credits before a verdict (`.meos/reviews/20261129T113559Z.md`). A fresh Claude reviewer agent (same model family as the author) stood in, read the code and probed it: **rework**, 1 blocking, 1 important, 2 minor. It confirmed round 2's findings 1 and 3 to 6 fixed, and finding 2 only partly fixed.

| Finding | Fix |
| --- | --- |
| Blocking: the server's word-boundary check read the raw text, so "significant change" matched inside "in-⏎significant change" (and before "change-⏎able"); capture rechecked only the anchored line and could not see it | Boundaries are read in the folded text where broken words are already joined, and capture rechecks with one line of context on each side. Tests on both sides. |
| Important: a hyphen counted as a boundary ("significant change" inside "non-significant change") and the first of several matches was used | A hyphen continues a word on both sides. A quotation found more than once is left unbound at capture for the reader to bind. |
| Minor: an edit made during a save that then fails waits for the next edit or Retry | Left as designed: the text is kept, the page says so and the unload guard holds. |
| Minor: "no longer in the project" had no way to look again while open | A "Check again" button reloads. |

The fixes after round 3 are not re-reviewed.

## Release

Committed on `master` as `9fb3c91c` and pushed. Images `master-9fb3c91c` (Cloud Build `ad167ac0`, 14 min); migration `openpaper-migrate-9nmwx` to `project_reading_01`; web revision `openpaper-00025-hgg` at 100% with the client, server and caddy digests of that build; jobs `openpaper-jobs-00011-8j2`. Public `/`, `/api/health`, `/login` 200; `/api/projects/{id}/readings` 401 without a session. Rollback: `openpaper-00024-gzp` (`master-c772fba2`); the migration only adds a table. Not exercised: a signed-in session in production.

## Known and left

- Reading state is the signed-in reader's own; nothing shows one member's record to another (single author for now).
- Drafts are held in memory for the life of the tab, never in browser storage: a reload with unacknowledged answers asks first, and answers discarded there are gone.
- Server formatting: the new Python files are not run through black; the repository's existing files are not either, and nothing enforces it.
