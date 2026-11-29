# Reading before position: order and grounding

Slice 0 of [STRATEGY-reading-first.md](STRATEGY-reading-first.md). The owner approved decisions A, B and C as recommended on 2026-11-29: order with visible grounding and no lock; "read" is the reader's to declare (slice 1); slice 0, then slice 1.

## Outcome

On every project screen, reading comes before the researcher is asked what they think, and anything that states a belief shows how much of the project's reading stands behind it.

A researcher who opens a project with nine papers and nothing captured is told to read a paper next, is shown the papers, and is not asked for a provisional answer. One who has captured findings from two papers sees "Findings captured from 2 of 9 papers" beside the claims, the position and the discussion tasks.

## Scope

Client only. No server change, no migration, no model call, no new stored state.

- **Grounding.** One pure function counts the project's papers that have at least one shown finding anchored to them, and, for a claim, the papers its linked findings come from. This is the only evidence of reading the product holds until slice 1 stores a reading state. The wording says "findings captured", never "read".
- **Overview.** The guide gains "Read a paper" after "Add a paper". A "Reading" section follows the guide: the grounding line and the papers nothing has been captured from, each opening in the reader. Claims come next, then "Where it stands", then Background. Each claim shows how many papers its evidence comes from. With nothing captured and no position written, the four position fields are replaced by a note that says to read first; one button opens a paper and another shows the fields anyway.
- **Discuss.** A "Start with the papers" section comes before the study session and the tasks. The tasks sit under "After reading, what do you want to work on?" with the grounding line, and say that the answer rests on the model's reading for papers nothing has been captured from. Nothing is disabled.
- **Canvas.** Drawn from the same document and papers as the map, so on a return visit it counts from the last saved copy while the current one loads, under the map's existing "Last saved copy" notice. The toolbar says how many papers have findings. A paper with none is drawn with a dashed border and says so in its accessible name. The question's detail carries the grounding line under the provisional answer.

## Constraints

- No lock: every field and task that works today still works, in the same number of steps or one more.
- The grounding line is shown only once the investigation and the paper list are in hand. While either is loading or has failed, no count is shown; a count of zero is never guessed. Discuss then lists the papers without one. Overview shows its Reading section once the investigation has loaded, as it does its guide.
- Archived findings, findings whose source is not a passage in a project paper, and papers no longer in the project do not count.
- Existing saved documents, links (`?claim=`, `#research-session`) and keyboard behaviour are unchanged.
- The tutor, its prompts and the reader are not touched. They are slices 1 and 2.

## Failure behaviour

- No papers: the reading sections are not shown; the existing "add papers" prompts stand, and the guide does not tick "Read a paper". The position note still stands in for empty position fields, and offers "Add papers".
- Investigation not loaded: no count anywhere; Discuss lists every paper; Overview shows the position fields as today.
- A viewer: sees the reading sections and can open papers; sees position fields as today (read-only), never the "show the fields" button.
- A project with a position already written and nothing captured: the fields stay, with "No findings captured from the 9 papers yet" above them.

## Checks

- Unit: the grounding function on the real module (no papers, none captured, some, all, archived, unbound and redacted sources, a paper removed from the project, per-claim counts). The canvas layout test covers the per-paper count.
- `tsc --noEmit`, lint on the changed files, `npm run test:textfold`, production build.
- Browser, API mocked, 1440 and 390 px: `test:investigation:browser` (guide order, position note, section order, grounding after capture), `test:project-workflow:browser` (reading section, tasks still start a discussion), `test:canvas:browser`, `test:project-tutor:browser`, `test:research-overview:browser`, `test:flow:browser`.
- Independent review of the diff.

## Not in this change

- A stored reading state, the Read destination and the reading record (slice 1).
- Any change to the tutor (slice 2).
- Release.
