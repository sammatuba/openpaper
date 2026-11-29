# Verification: reading before position (slice 0)

Intent: [INTENT-reading-first-order.md](INTENT-reading-first-order.md). Strategy: [STRATEGY-reading-first.md](STRATEGY-reading-first.md). Written 2026-11-29.

State: implemented on `feat/spatial-workspace`, in the working tree on top of `5f60075a`. Not committed, not built into an image, not deployed. Client only: no server file changed.

## What changed

| File | Change |
| --- | --- |
| `client/src/lib/grounding.ts` (new) | Counts the project's papers that have a shown finding captured from a passage of theirs, and the papers behind one claim. Wording for the line. |
| `client/src/components/project/investigation/ReadingGround.tsx` (new) | `useGrounding`, the grounding line, and the list of papers to open. |
| `client/src/components/project/investigation/OverviewView.tsx` | Guide gains "Read a paper". Order is guide, Reading, Claims, Where it stands, Background. Claims show how many papers their evidence comes from. With nothing captured and no position written, a note stands in for the position fields. |
| `client/src/app/(main)/(protected)/projects/[projectId]/discuss/page.tsx` | "Start with the papers" above the study session and the tasks. Tasks are headed "After reading, what do you want to work on?" and say whose reading an answer rests on. |
| `client/src/components/project/canvas/ProjectCanvas.tsx`, `client/src/lib/project-canvas.ts` | Papers carry a count of findings captured from them. Toolbar says how many papers have findings; a paper with none is dashed and says so in its name; the question's detail carries the line. |
| `client/scripts/test-grounding.cjs`, `check-reading-first.cjs` (new); `test-project-canvas.cjs`, `check-investigation-workspace.cjs`, `check-project-workflow.cjs`, `check-canvas.cjs`; `client/package.json` | Checks, and the two new script entries. |

## What was run

All of it on the final code, after the review fixes below. Browser checks ran against the production build served on 127.0.0.1:3011, every API call intercepted, at 1440 and 390 px.

| Check | Result |
| --- | --- |
| `npm run test:textfold` (ten unit scripts, `test-grounding.cjs` added) | Pass |
| `tsc --noEmit` | Pass |
| `next lint` on the six changed source files | No warnings or errors |
| `npm run build` | Pass |
| `npm run test:reading-first:browser` (new) | Pass at both widths |
| `npm run test:investigation:browser` | Pass |
| `npm run test:project-workflow:browser` | Pass at both widths |
| `npm run test:canvas:browser` | Pass at both widths |
| `npm run test:project-tutor:browser`, `test:tutor:browser` | Pass at both widths |
| `npm run test:research-overview:browser`, `test:flow:browser`, `test:map-touch:browser` | Pass |
| `git diff --check` | Clean |

Not run: the server suites (no server file changed), a real model, production.

What the new browser check covers: papers with nothing captured (guide, note, list, no position asked); the position fields on request, with focus in the first and the field staying when emptied; focus returning to the button after the reader closes, from the guide and from the note; a position already written with nothing captured; per-claim paper counts (two papers, one, none); one paper of two; an archived finding not counting; no papers; a viewer; an investigation that fails to load; and a paper list that arrives after the investigation. It asserts that none of this sends a write.

## Review

A fresh Claude reviewer agent (same model family as the author; `./meos review` was not run, since it starts an external Codex job) read the intent and the diff. Verdict: **accept with findings**, none blocking. Disposition:

| # | Finding | Disposition |
| --- | --- | --- |
| 1 | Important. "Read a paper" was ticked on a project with no papers, and by any finding or an open reader tab. | Fixed. The step is done only when a finding has been captured from a passage of a project paper. Covered by the new check. |
| 2 | Important, low impact. Overview showed no reading section while the investigation was loading or had failed, against the intent's wording. | Intent amended: Overview shows the section once the investigation has loaded, as it does its guide. Discuss lists the papers without a count. The failed-load case is checked on both pages. |
| 3 | Minor. Overview showed the reading section with no papers. | Fixed: not shown. The position note stays, with "Add papers"; the intent now says so. |
| 4 | Minor. The position fields could be shown and then replaced by the note when the paper list arrived late, taking a focused field away. | Fixed. Nothing is shown until it is known which applies, and a field that has been focused stays. Checked with a delayed paper list. |
| 5 | Minor. The guide's "Open a paper" button removed itself, losing keyboard focus. | Fixed by a change of design: an open reader no longer counts as reading done, so the button stays and focus returns to it. "Capture a finding" is offered beside it while a paper is open. Checked. |
| 6 | Minor. "For the rest" with nothing captured. | Fixed. Checked for nothing captured and for one paper left; the wording for several papers left ("For the other 7") has no check. |
| 7 | Minor. Opening a paper from "Start with the papers" puts it in the next discussion's scope while the reader is open. | Not changed. The coupling of open reader tabs to discussion scope predates this, and the page states the scope. Open question below. |
| 8 | Minor. The canvas counts from the last saved copy while the current one loads. | Accepted and written into the intent: it is the same copy the map is drawn from, under the map's existing notice. |
| Tests | No browser check for a viewer, no papers, a written position, or a failed load on Overview; a per-claim assertion that any number would pass. | Added `check-reading-first.cjs`; the per-claim assertion now compares against the count derived from the saved document. |

The fixes were made after the verdict and have not been re-reviewed.

One finding was first fixed another way. Moving focus to the guide panel when a paper opened made `test:investigation:browser` fail later in its journey ("Back preserves the editor scroll position" on Write). That fix was withdrawn for the design in row 5, and the check passes.

## Known and left

- **Reading is inferred, and only loosely.** A paper counts when a finding has been captured from it. A paper read with nothing captured counts for nothing, and one skimmed for a single quotation counts in full. The wording never says "read". Slice 1 replaces this with a reading state the researcher declares.
- **A claim link can land a little high.** If the paper list arrives after the investigation, the Reading section appears above the claims after a `?claim=` link has scrolled to its claim, and the page does not scroll again. Seen by reading the code, not reproduced.
- **Discussion scope follows open reader tabs** (finding 7). Whether "Start with the papers" should leave the scope alone is the owner's call.
- **Seen on the way, not caused by this change and not fixed:** on the Write page the document itself was scrolled by script during the investigation journey (44 and 89 px at 1440, 121 px at 390), in passing and failing runs alike, although the workspace is meant to scroll inside its own panes. The journey's scroll assertion is sensitive to it. The cause was not established.
- The study session card on Discuss still says it "places your level with a few questions". Its wording and behaviour belong to slice 2.

## Releasing it, when the owner says

Owner instruction, 2026-11-29: one release line. This slice is released from that line with everything else on the branch, in the steps of [INTENT-single-release-line.md](INTENT-single-release-line.md). It is not ported anywhere.

For reference, read from the release branches the same day: the live client has the Overview as the first screen of a project and no canvas. So the Overview reordering is the part of this slice the owner will meet first, and the canvas part arrives with the canvas itself.

## Not in this change

Slices 1 to 3 of the strategy; any change to the tutor; commit; release.
