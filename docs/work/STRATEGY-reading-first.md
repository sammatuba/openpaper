# Reading first: guided Socratic reading as the second step of a project

Strategy of 2026-11-29. Source baseline `feat/spatial-workspace` at `5f60075a`. The live client is release commit `4eb50921`.

Status: **approved by the owner as recommended, 2026-11-29** ("proceed as recommended"). Decisions A, B and C take the recommended answers: order with visible grounding and no lock; "read" is the reader's declaration backed by the record; slice 0, then slice 1. Slice 0 is [INTENT-reading-first-order.md](INTENT-reading-first-order.md).

Owner request, 2026-11-29: "we need to make reading of papers through the socratic method more guided and native to the platform. right now when im in a project it straight prompts me for my ideas with the presumptions of me having prior understanding. first and foremost and always with the research question is reading the papers first and establishing understanding of those so that insights are formed more naturally without hubris".

## Decision

A project runs in this order: **question → read → findings → claims → position → draft.** Today it runs question → claims and position, with reading left to the researcher.

Reading becomes a destination of its own, between the question and Evidence. Each paper in a project gets a **reading record**: a short account in the researcher's own words of what the paper asks, did, found and leaves open, each line tied to the passage it came from. The record is written while answering questions that sit beside the open paper. Nothing in the project asks what the researcher believes until it can show what they have read.

Three changes, in the order they should be built:

1. **Order and grounding.** Every surface that asks for a belief moves after reading and states what it rests on ("Provisional answer · 2 of 9 papers read").
2. **A Read destination and the reading record.** No model. The same six questions for every paper, asked with the research question pinned above them.
3. **A reading companion.** The tutor changes from examiner to guide: it stops placing and grading the reader, and instead points at a passage, asks about it, checks the answer against the text and helps word the record line.

The present study session (diagnostic, skill levels, final assessment) is kept, renamed "Test my understanding", and offered after a paper has been read.

For example, in the TARA project (9 papers), the researcher opens Read and sees the question and the papers in a suggested order, none read. They open the first. Beside the PDF: "What question is this paper answering? Read the abstract and the last paragraph of the introduction." They read, write one sentence, select the sentence in the paper that supports it and attach it. Five more questions take them through the method, the result, the authors' conclusion, what is left open and, last, what it means for their own question. Two of those lines become findings in one step. After three papers the Overview invites a first claim, and shows that it would rest on three papers of nine.

## What the product asks today

Read from source on `feat/spatial-workspace`; the live release was checked by reading the files at `4eb50921`, not by opening production.

| Surface | What the researcher meets | Source |
| --- | --- | --- |
| Project home, empty | "Start with the question", then Overview | [ProjectCanvas](../../client/src/components/project/canvas/ProjectCanvas.tsx) |
| Overview, next step | Five steps: state the question, add a paper, capture a finding, link it to a claim, draft a paragraph. None is reading. | [OverviewView](../../client/src/components/project/investigation/OverviewView.tsx) |
| Overview, first section | "Where it stands": "What do you currently believe, and how firmly?", directly under the question, on a project where nothing has been read | same |
| Overview, claims | "State one claim the evidence should support or refute", above any evidence | same |
| Discuss | "What do you want to work on?" Compare the evidence, resolve the tension, assess novelty, plan the next experiment. All four assume the papers are understood. | [Discuss page](../../client/src/app/(main)/(protected)/projects/[projectId]/discuss/page.tsx) |
| Tutor, opening | "a few questions, one at a time, to see what they already know"; "Teach nothing until it is finished"; then levels 0 to 5 that are "earned, not given" | [prompts.py](../../server/app/llm/prompts.py) |
| Tutor, place | A chat conversation with a collapsible panel. It tells the reader to open the paper elsewhere. | [TutorPanel](../../client/src/components/tutor/TutorPanel.tsx) |
| Reader in a project | A PDF in a side pane with tabs and notes. No research question, no reading state, no place for an account of the paper. | [ReaderPanel](../../client/src/components/project/ReaderPanel.tsx) |
| Data | The investigation document holds the case, claims, findings, relations and manuscript. A paper in a project is a bare link (`project_paper`: two ids). | [investigation.ts](../../client/src/lib/investigation.ts) · [models.py](../../server/app/database/models.py) |

Two facts sharpen the complaint:

- **The live service has no reading route in a project at all.** The project study session (`5b9a5e8d`) is not an ancestor of the live release, and the "Study these papers" card is absent from the Discuss page at `4eb50921`. In production, Discuss opens on the four synthesis tasks.
- **The product models the argument and not the reading.** There is an object for what the researcher claims and one for a result they have captured. There is none for what a paper says. So every screen can only ask for the output of understanding.

The earlier record [STRATEGY-folded-reading-and-socratic-research.md](STRATEGY-folded-reading-and-socratic-research.md) started from a saved finding, which already presumes the reading has happened. It named what would change it: "If users consistently want to study the entire paper, move the next entry to the paper reader." This record takes that branch. Its second step, a private check on one passage, was not built.

## Assumptions challenged

**"Socratic" means being tested.** The tutor follows a tutoring skill built for mastery of a subject: place the learner, teach, grade, assess. For a researcher meeting a paper for the first time, the Socratic move is a question that sends them into the text, answered with the text open. The method is the same (ask, do not tell). The opening move and the scorekeeping are what change.

**Asking before reading is the fault.** It is not, quite. A question attempted before study can help what is learned afterwards (the pretesting effect; cited from memory, not re-checked for this record). What grates is being *placed and graded* on the answer. So a prediction before reading stays available ("before Table 2, which baseline do you expect to come closest?"), unscored, and never as a gate.

**"Reading first, always" means a lock.** A lock would refuse the claim field until some reading count is met. It breaks for a returning researcher who knows the literature, and for the TARA project, which already holds claims. It also teaches clicking "read". The recommendation is order plus visible grounding: position and claims come after reading on every screen, and each shows how much reading stands behind it. A claim resting on one paper of nine says so. That is what guards against hubris, and it cannot be gamed by a checkbox.

**"Read the papers" means every page before anything else.** Nine papers at thirty pages is days. Reading for a research question is selective: a first pass for what the paper claims and whether it bears on the question, then a close pass on the parts that do. The guide should say which parts, and in what order across papers.

**Understanding is established when the model says so.** That moves the hubris from the researcher to the grader, and neither tutor has had a real-model teaching evaluation. Understanding is shown by the reader's own account checked against the passage. "Read" is the reader's to declare; the product shows what backs it (questions answered, passages attached). No level bars in reading.

**Native means a better chat.** A transcript is the wrong container: the questions belong beside the passage, and what the reader writes should become a project object that Evidence, the canvas and the Overview can use.

**The generated summary is a fair orientation.** Each paper has a model-written `summary` and `starter_questions`. Shown before the reader's own account, the summary is the prior understanding the owner wants to avoid borrowing. Default: show the authors' abstract before reading, and the generated summary only after the reader has written their own answer to the first question.

## Design

### Slice 0: order and grounding (client only, no model, no migration)

- Overview next step gains "Read a paper" after "Add a paper".
- "Where it stands" and Claims move below a new "What has been read" line, and each carries its grounding. Until slice 1 stores a reading state, grounding is derived from what exists: papers with at least one captured finding ("0 of 9 papers have findings").
- Empty position fields stop asking "What do you currently believe" on a project with nothing read. They say what to do first and link to it.
- Discuss leads with reading. The four tasks sit under "After reading" with the same grounding line. They are not disabled.
- Canvas paper nodes show whether anything has been captured from them (the detail already computes this).

### Slice 1: Read destination and reading record (no model)

- "Read" joins the workspace bar between Overview and Evidence. It lists the project's papers with a state (not started, reading, read) and the research question at the top.
- Opening a paper puts it in the main workspace, as the Textfold reading space does for folded documents, with a guide beside it.
- The guide asks six questions, the same for every paper:
  1. What question is this paper answering? (Theirs, not ours.)
  2. What did they do? (Model, task, data, comparison.)
  3. What did they observe, in their own terms?
  4. What do the authors conclude, and does the result carry it?
  5. What does it leave open?
  6. What does it mean for our question? ("Nothing" is a valid answer.)
- Each answer is one or two sentences with a passage attached by selecting text in the paper. Question 6 is last on purpose.
- Questions 2 to 6 line up with the fields a finding already has (`setup`, `observed_result`, `author_interpretation`, `limitations`, `our_interpretation`). Promoting an answer to a finding carries the text and the passage over; the researcher reviews and saves it through Evidence as now.
- The PDF is the authority. Extraction is known to garble some papers ([REPORT-tara-e2e.md](REPORT-tara-e2e.md)); the guide names sections and pages, and a passage that cannot be matched to extracted lines is kept as a quotation without a line range.
- Storage: one record per project and paper, outside the investigation document. The document's schema is strict on both client and server, and reading notes are not part of the shared argument. Whether that is a column on `project_paper` or a table of its own is for the intent.

### Slice 2: reading companion (model)

- A third tutor prompt, for reading. No diagnostic, no levels, no final assessment. Each turn: say what to read and why, ask one question about it, wait. On an answer: check it against the passage, quote the lines, say what the passage does not settle, and offer a wording for the record line that the reader edits and accepts. It never writes the record itself.
- It makes the six questions specific to the paper ("What did they do?" becomes "Which two training sets do they compare in Section 4?") and adds follow-ups where an answer is thin.
- It runs on the **paper** chat path with the project's question added. That path hands the model the whole paper. The project path has one model fetch passages for another, which suits questions across papers and is the wrong tool for reading one.
- "I have not read that yet" gets a pointer to the section, never a mark.
- "Test my understanding" (the present session) is offered once a paper is marked read.

### Slice 3: across papers

- Once two or more papers are read, questions that set reading records against each other: what one result would lead you to expect in another, what would let two conflicting findings both hold. The project tutor's cross-paper units already do this; they start from the records instead of a diagnostic.
- Answers here are where claims come from. The Overview's "Add claim" is offered with the findings it would draw on.

## Sequence and what would change it

1. Slice 0 first: it is small, needs no server release, and corrects the order the owner objected to on every screen. If the owner's objection turns out to be only the tutor's diagnostic, skip to slice 2 and treat slice 0 as tidying.
2. Slice 1 before slice 2. It gives the companion a place to live and a record to write toward, and the fixed questions are a baseline to compare the model against. If the fixed questions prove enough on real papers, slice 2 shrinks to follow-ups.
3. Slice 2 needs a separately authorized real-model run before release: one question per turn, feedback that quotes the right lines, a warranted "the passage does not say", no record line the reader did not accept. If it cannot hold to that, keep the fixed frame and use the model only to localize questions to sections.
4. Slice 3 after at least one project has several reading records.

A hard lock (owner decision A) would add server enforcement to slice 1 and change slice 0 from reordering to disabling.

## Material unknowns

| Unknown | Default taken | What would change it |
| --- | --- | --- |
| Which screen the owner meant by "straight prompts me for my ideas" | All three do it (Overview, Discuss, tutor); all are covered | The owner names one; the order of slices follows |
| Order with grounding, or a lock | Order with grounding | Owner wants claims refused until papers are read |
| What "read" means | The reader declares it; the product shows what backs it | Owner wants it derived (all six answered) or judged by the model |
| Depth: whole paper or the parts that bear on the question | Six questions, which reach the abstract, method, results and limits; the reader decides how much more | Owner wants section-by-section coverage tracked |
| Where the reading record is stored | Per project and paper, outside the investigation document | Owner wants reading records inside the exported investigation |
| Whether the six questions fit non-empirical papers (surveys, position papers, theory) | Same six, with "did" and "observed" read loosely | First real use shows they do not fit; then a second frame |
| Whether the model can guide without grading or leaking the answer | Unmeasured; no real-model run of either tutor exists | A run that fails the checks in sequence step 3 |
| Reading order across papers | The order the papers were added, until slice 2 can propose one | Owner wants a suggested order in slice 1 (needs a model or manual ordering) |
| Generated summary before reading | Hidden until the reader has answered question 1 | Owner wants it as orientation |
| What other project members see of a reading record | Not designed; single author | To settle when collaboration is taken up |

## Owner decisions

Answered on 2026-11-29: the recommended option in each.

- **A.** Order with visible grounding (taken), or a lock that refuses claims and position until papers are read?
- **B.** Is "read" the reader's declaration backed by the record (taken), or decided by the product?
- **C.** Build order: slice 0 then slice 1 (taken), or go straight to the reading companion?

Not yet put to the owner as a decision, default in force: the generated summary stays hidden until the reader has answered the first question (slice 1).

## Boundaries of this pass

Source and work records only. No application code changed. No browser, production or model run. The claim about the live service rests on the files at the release commit.
