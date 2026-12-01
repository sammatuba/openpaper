# Reading companion

Slice 2 of [STRATEGY-reading-first.md](STRATEGY-reading-first.md). Builds on slice 1 ([INTENT-reading-record.md](INTENT-reading-record.md)), live from `master-9fb3c91c`. Owner, 2026-11-30: "let's skip [the signed-in walkthrough] for now. so far superficial checks are working. i'd rather we continue building for further testing".

## Outcome

The six fixed questions on a paper's Read page gain a guide. On request it rewrites each question for this paper and says where to read for it ("What did they do?" becomes "Which two training sets do they compare, and on which task?", with "Section 4 and Table 2, pages 5–6"). Under each answer the reader can ask for a check. The check quotes the lines of the paper that bear on the answer, each one verified against the extracted text. It says what the passage does not settle and offers a wording for the answer. It may ask one follow-up question. It never scores, grades or places the reader, and it never writes the record: a wording or a quotation enters the record only when the reader presses for it, and stays editable.

For example, in TARA the reader opens a paper and presses "Guide me through this paper". Question 3 now reads "What accuracy gap do they report between the two conditions in Table 2?", and points to page 6. They write "The model is 12 points better with the probe." and press "Check against the paper". The check quotes the Table 2 caption and the sentence under it, both marked "lines 210–212". It says the passage gives the gap on one benchmark only and does not say whether it is significant. It offers "On benchmark X the probe condition scores 12 points higher (Table 2); no significance test is reported." The reader presses "Use this wording", edits a word, and attaches the second quotation as the passage.

## Scope

### Server

- **Table** `project_paper_guide`: `id`, `project_id`, `paper_id`, `user_id` (all cascade), `question_sha256` (the research question the guide was written for), `guide` (JSONB), `model`, timestamps; unique on project, paper and user. Migration `project_reading_02`, parent `project_reading_01`.
- **Guide**: `{format: "openpaper/reading-guide", version: 1, questions: {asks, did, observed, concludes, leaves_open, bears}}`, each `{prompt, where}`. Model-written, so it is repaired, not refused. Each text is cut to its bound (prompt 300 characters, where 200). A missing or empty question falls back to the fixed one with no pointer. A guide with no usable question at all is not stored and is reported as a failure.
- **Check**: `{quotes: [{quote, note, located: {start_line, end_line, occurrences, exact} | null}], not_settled, wording, follow_up}`. At most four quotations (500 characters each), `not_settled` and `wording` 600 characters each, and `follow_up` one question of 300 characters or null. Every quotation is run through the slice 1 locator against the paper's extracted text, and the result is attached. A check is not stored.
- **API**, under `/api/projects/{project_id}/readings/{paper_id}`:
  - `GET /guide`: the stored guide with `stale` (true when the research question has changed since), or 404 when there is none. It never calls a model.
  - `POST /guide`: writes the guide with the model from the PDF (extracted text when the PDF cannot be read), the research question and the six questions, stores it, and returns it. It replaces any guide already stored.
  - `POST /check` with `{question, text, passages}`, bounded as the record bounds an answer: the check, or 502 with a plain message when the model fails or returns nothing usable.
  - Access as for reading records: any member of the project, for their own; 404 for a paper not in the project. Membership and the paper's place in the project are read again after the model call, before a guide is stored.
  - Cost: both POSTs check the plan's weekly chat allowance as drafting does, then a cap of 40 companion calls per reader per hour (per server instance). Either refusal is a 429 before the model is called. Added after review: without it, a loop could spend unlimited model credits.
- **Prompts**: `READING_GUIDE_PROMPT` and `READING_CHECK_PROMPT` in `prompts.py`, with structured output schemas. Rules both carry: no levels, scores, grades or praise; nothing the reader has not yet written is supplied as their answer (the guide points and asks; it does not answer); quotations are verbatim from the paper; "the paper does not say" is a valid and expected result. The check's wording stays within what the reader wrote and what the quoted text supports.

### Client

- Read page, one paper: a "Guide me through this paper" button above the questions. While it is being written, the page says so; the questions stay usable. With a guide stored, each question shows the guide's prompt with the fixed question as a smaller line under it, plus the pointer. When the research question has changed since, a line says the guide was written for the earlier question and offers to rewrite it.
- Under each answer with text: "Check against the paper". The result shows under the answer:
  - each quotation with its lines, or "not found in the extracted text; check it in the paper", and "Attach as passage" for a located one;
  - what the passage does not settle;
  - the offered wording with "Use this wording", which replaces the answer text, followed by "Undo" for this visit;
  - the follow-up question, if any.
  Once the answer or its passages change, the check stays visible and is marked "about an earlier version of your answer".
- Failures say what happened in one line and leave the fixed questions and the answer as they were.
- A typed library (`lib/reading-companion.ts`) with the guide and check types, the staleness rule and the "earlier version" rule, unit-tested.

## Decisions

1. **Structured calls beside each question, not a chat.** The strategy put the companion on the paper chat path, because that path hands the model the whole paper. These calls do too. What a chat would add is a transcript, a hidden state block and storage in a conversation that a shared paper shows. The guide needs none of these: the reading record is the state. The paper's tutor chat is unchanged.
2. **The guide is stored; a check is not.** A guide costs one long model call and is reused on every visit, so it is kept per reader, paper and project, with the question it was written for. A check is about one version of one answer. Keeping it would put model text beside the reader's record as if it were part of it. Asked again, it is made again.
3. **Quotations are verified, not trusted.** The model's quotations go through the slice 1 locator before they are shown. One that is not found is shown marked as such, never as the paper's lines, and cannot be attached with lines. Extraction garbles some papers ([REPORT-tara-e2e.md](REPORT-tara-e2e.md)), so "not found" is not proof the model invented it.
4. **Nothing enters the record without a press.** "Use this wording" and "Attach as passage" are the only ways model text reaches the record, and both go through the record's ordinary edit and save path.
5. **The guide does not reorder or hide the six questions.** The fixed question stays on the page under the guide's version. A record answers the same six questions whatever the guide said, so records stay comparable across papers and with slice 1.

## Constraints

- Slice 1 behaves exactly as now for a reader who never asks for a guide or a check. The record format is unchanged.
- No change to the tutor, its prompts, the paper chat or the project chat.
- The generated summary and starter questions stay off this page.
- No model call on any GET, on page load, or without the reader pressing a button.
- One provider path: `generate_content` with a schema and the fallback provider, as other structured calls use.

## Failure behaviour

- Model error, timeout, block, or output with nothing usable: 502 with "The guide could not be written just now" or "The check could not be made just now". The page keeps the fixed questions and offers to try again.
- The PDF cannot be fetched: the extracted text is sent instead. Neither is available: 409, "This paper has no readable text yet".
- No extracted text: every quotation is shown as not found, and the check says so once.
- Research question empty: the guide is written for the paper on its own terms, and `bears` points to where the paper states its implications.
- Paper removed from the project: 404, as for the record.
- Two presses of "Guide me" at once: the last write wins (one row, upsert). Both are the reader's.
- A second check pressed while one is running is refused on the client.

## Checks

- **Server unit:** guide repair (missing, empty, over-long, unknown keys, nothing usable); check repair (more than four quotations, over-long fields, a follow-up holding two questions cut to the first); quotation locating attached, found and not found; the staleness hash; the prompt handed to the model carries the research question, the question key and the reader's text; no model on GET; 502 on model failure; 409 on no text.
- **Isolated PostgreSQL:** guide stored, replaced, scoped to its reader; a non-member gets 404; cascade on project deletion; migration upgrade, downgrade, upgrade.
- **Client unit:** staleness, "earlier version", applying and undoing a wording, attaching a located quotation.
- **Browser** (API mocked, 1440 and 390 px): guide asked for, shown, stale; check shown with located and unlocated quotations; use the wording, then undo; attach a quotation; check marked earlier after an edit; guide and check failures; slice 1 page unchanged with no guide.
- Existing unit scripts, `tsc`, lint, production build, every existing browser check, the server suite.
- Independent review.
- **Real-model run (needs the owner's go; uses the model provider's credits):** a script that runs the guide and a check on three papers with scripted answers (one right, one thin, one wrong), and records for each: one question per prompt; quotations located; "does not settle" present where warranted; no score or praise; a wording within the reader's answer. The strategy's condition for release: if it cannot hold to these, keep the fixed frame and use the model only to point to sections.

## Not in this change

- "Test my understanding" from the Read page (the paper tutor stays where it is).
- A suggested reading order across papers.
- Questions across reading records (slice 3).
- Storing checks, or a history of them.
- Commit and release.
