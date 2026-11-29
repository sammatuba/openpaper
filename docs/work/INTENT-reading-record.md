# Read destination and the reading record

Slice 1 of [STRATEGY-reading-first.md](STRATEGY-reading-first.md). Follows [INTENT-reading-first-order.md](INTENT-reading-first-order.md) (slice 0, implemented, uncommitted). Owner request, 2026-11-29: "meos-intent: proceed accordingly". No model is called anywhere in this slice.

## Outcome

A project gains a **Read** destination between Overview and Evidence. It lists the project's papers under the research question, each with a state: not started, reading, read.

Opening a paper there shows the paper and, beside it, six questions with the research question pinned above them. The researcher answers each in a sentence or two and attaches the passage the answer rests on by selecting it in the paper. The answers are kept as that paper's **reading record** in this project. The researcher marks the paper read when they judge it is; the page shows what backs that (questions answered, passages attached). One step turns the recorded result into a finding, ready for review in Evidence.

Everything slice 0 inferred from findings is then stated from reading: "Read 2 of 9 papers" on Overview, Discuss and the canvas.

For example, in the TARA project the researcher opens Read, sees nine papers not started, opens the first. Question 1: "What question is this paper answering?" They read the abstract, write a sentence, select the sentence in the paper and attach it. After question 3 they press "Capture as a finding"; Evidence opens on a new finding with the observed result, the method, the authors' conclusion and the passage already in place. They mark the paper read. Overview now says "Read 1 of 9 papers".

## The six questions

Fixed, the same for every paper, in this order:

| # | Question | Hint | Carried into a finding as |
| --- | --- | --- | --- |
| 1 | What question is this paper answering? | Theirs, not ours. Abstract and the end of the introduction. | (not carried) |
| 2 | What did they do? | Model, task, data, comparison. | `setup.other` |
| 3 | What did they observe, in their own terms? | The number, table or figure. | `observed_result`, and its passage is the source |
| 4 | What do the authors conclude, and does the result carry it? | | `author_interpretation` |
| 5 | What does it leave open? | | `limitations` |
| 6 | What does it mean for our question? | "Nothing" is a valid answer. | `our_interpretation` |

Question 6 is last on purpose. Before the questions the page shows the authors' abstract when the paper has one. The generated summary and starter questions are not shown on this page.

## Scope

### Server

- **Table** `project_paper_reading`: `id`, `project_id` (cascade), `paper_id` (cascade), `user_id` (cascade), `status` (`reading` or `read`), `record` (JSONB), `revision` (integer), timestamps; unique on project, paper and user. No row means not started.
- **Record**: `{format: "openpaper/reading", version: 1, answers: {asks, did, observed, concludes, leaves_open, bears}}`. Each answer is `{text, passages}`; a passage is `{quote, page?, start_line?, end_line?}`. Bounds: text 4,000 characters, six passages an answer, quote 2,000 characters, the whole record 64 KB. Out-of-bounds input is refused (422), never repaired: a person wrote it.
- **API**, under `/api/projects/{project_id}`:
  - `GET /readings`: the caller's records for papers now in the project, each with status, answers written, passages attached, revision.
  - `GET /readings/{paper_id}`: the record, with an ETag. A paper with no row answers 200 with an empty record at revision 0; a read never creates a row.
  - `PUT /readings/{paper_id}` with `If-Match`: saves status and record. 412 on a stale revision, 404 when the paper is not in the project.
  - `POST /investigation/sources/{paper_id}/locate` with a quotation: the line range of the extracted text that holds it, found after normalising whitespace, line-break hyphenation and ligatures on both sides. 404 when it is not found. It writes nothing.
- A record belongs to the reader. Any member of the project, viewers included, reads and writes their own and no one else's. A paper removed from the project keeps its record, which is not served until the paper is back.

### Client

- Routes `/projects/{id}/read` (the list) and `/projects/{id}/read/{paperId}` (one paper). "Read" joins the workspace bar after Overview.
- On the paper route the guide is the page and the paper is the docked reader beside it, wider on this route than elsewhere. Below 768 px they alternate: the guide has a "Show paper" button and the reader its close.
- The project reader reports a text selection (words and page). "Attach selection" on a question adds it as a passage and asks the server for its lines. A passage can also be typed or pasted, for PDFs with no text layer.
- Answers save on their own: a second after typing stops, on leaving a field, on leaving the page. The page shows Saving, Saved, or what went wrong. A stale save keeps what was typed and offers to load the newer copy.
- **Capture as a finding** (editors, question 3 answered with a passage): adds one finding to the investigation in memory from the table above. With lines found, its source is anchored exactly as Evidence anchors one, from the source endpoint. Without, the source is unbound and carries the quotation and page for binding in Evidence. The researcher lands on it in Evidence; nothing is saved to the investigation until they save there.
- **Slice 0 surfaces.** The line becomes "Read 2 of 9 papers", with the findings count after it where both are shown. The guide's "Read a paper" step is done when one paper is marked read. "Open a paper" buttons and the papers-to-read lists lead to the Read route. Canvas paper nodes carry the reading state.

## Decisions

1. **The guide is the page and the paper is the docked reader.** The reader already holds tabs, keeps its scroll position, and opens from every other screen. Putting the PDF in the main area would mean a second viewer host for the same file. Cost: the paper gets the narrower side, so the reader is widened on this route.
2. **Its own table, keyed by project, paper and reader.** The investigation document is the shared argument, strict on both sides and exported; reading notes are neither. Per reader because "read" is that reader's declaration (owner decision B). What other members may see of it is to settle when collaboration is taken up.
3. **The migration follows research core, on the one release line.** The new revision `project_reading_01` takes `research_core_01` as its parent, the head of this branch. Production is at `project_investigation_01`, so this slice reaches production after, or with, the release that brings the line together ([INTENT-single-release-line.md](INTENT-single-release-line.md)). Nothing is re-parented and nothing is ported.
4. **Passages are located on a best effort.** Extraction joins words and interleaves columns in some papers ([REPORT-tara-e2e.md](REPORT-tara-e2e.md)). A quotation that cannot be found is kept as written with its page. It never blocks the answer, and a finding made from it is unbound until bound in Evidence.
5. **One finding from question 3.** A finding is one observed result with its setup, interpretations and limits, which is what questions 2 to 6 are about one result. Further results from the same paper are captured in Evidence as now.
6. **"Read" is never set for the reader, and never refused.** Marking read with one question answered is allowed; the list shows "read · 1 of 6 answered".

## Constraints

- No model call, no change to the tutor or its prompts, no change to the investigation document's format.
- Evidence, Write and the canvas behave as now for a project with no reading records.
- The reader's existing behaviour (tabs, focus return, search from a citation, PDF URL refresh) is unchanged; reporting a selection is an optional addition to it.
- Capturing a finding goes through the investigation's own edit and save path; this slice adds no second way to write that document.
- The source endpoints' access rule is unchanged: locate answers only for a paper in a project the caller belongs to.

## Failure behaviour

- Save fails (network, 5xx): the text stays, the page says so and retries on the next change; leaving with unsaved text asks first.
- Stale revision (two tabs): 412; nothing typed is lost; "Load the newer copy" replaces it on request.
- Locate finds nothing, or the paper has no extracted text: the passage is kept with its quotation and page, marked "not located in the extracted text".
- The quotation occurs more than once: the first occurrence is used and the passage says how many there are.
- Paper removed from the project while open: the page says the paper is no longer in the project; the record is not lost.
- A viewer: can keep a reading record; has no "Capture as a finding".
- Readings fail to load: Overview, Discuss and the canvas fall back to slice 0's findings line; no reading count is guessed.
- Investigation not loaded: "Capture as a finding" is unavailable and says why.

## Checks

- **Server unit:** record bounds and refusals; locate on clean text, across a line break, with a hyphenated break, with a ligature, repeated, absent, and on a paper without text.
- **Isolated PostgreSQL** (new suite, added to the runner): a read creates no row; save and conditional save; 412; two members each see only their own; a non-member gets 404; paper not in the project; removed then re-added paper; cascade on project deletion; migration upgrade, downgrade, upgrade.
- **Client unit:** record validation, backing counts, the finding built from a record (anchored and unbound), the reading line and its fall-back.
- **Browser**, API mocked, 1440 and 390 px (new check): list states; answer and autosave; attach by selection and by typing; located and not located; mark read and unmark; capture as a finding and land in Evidence; conflict; failed save; viewer; no papers; return visit restores the record; slice 0's surfaces show the reading line.
- Existing unit scripts, `tsc`, lint, production build, every existing browser check, the server suite.
- Independent review.

## Release, which is not part of this change

Owner instruction, 2026-11-29: "we should have only one release line for cost-efficiency. cut anything else". This slice is written for that line: one branch, server and client built from the same commit, migrations in one history. See [INTENT-single-release-line.md](INTENT-single-release-line.md).

Order when it is released: migrate, server, client. The server change is additive, so a client from before it keeps working. Release is a separate step on the owner's go.

## Not in this change

- Any model: questions made specific to the paper, feedback on answers, a suggested reading order (slice 2).
- Questions across reading records (slice 3).
- Section-by-section coverage of a paper; reading time; highlights in the project reader.
- Showing one member's record to another.
- Commit and release.

## For the owner before implementation

- **Layout (decision 1):** guide as the page with the paper docked beside it, as recommended, or the paper in the main area with the guide in a side panel?
- Slice 0 is still uncommitted. This slice edits the same files, so slice 0 should be committed first, on its own.
