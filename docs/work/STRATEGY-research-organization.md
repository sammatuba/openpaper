# One front door for research: OpenPaper as the hub, research repositories as the bench

Strategy of 2026-12-04. Status: **approved by the owner and carried out the same day** ("proceed and cnosolidate and organize everything"). [What was done](#carried-out-on-2026-12-04) is recorded below. No application code, live project or cloud setting was changed.

Owner request, 2026-12-04: "how do we organize moving forward since i also have ai-safety project dir here. there's also TARA. I think it's best if we could facilitate all research through openpaper but we have to ensure the architecture is best".

Owner statement with the approval: the TARA capstone idea is not final, and the two Apart Research sprint entries are the completed and submitted projects.

## Recommendation

Every research effort gets one OpenPaper project and one folder in a research repository, tied together by a binding file. OpenPaper holds the chain from question to manuscript. The research repository holds whatever runs or must be frozen: code, cases, preregistrations, run outputs and the program's shared vocabulary. The OpenPaper repository holds the application and nothing else.

"All research through OpenPaper" then means every project starts there, is read, argued and written there, and every other record is reachable from it. It does not mean code and data move into the application.

This replaces the boundary set on 2026-11-04 in [STRATEGY-project-workspaces-and-research.md](STRATEGY-project-workspaces-and-research.md) ("OpenPaper for reading state; local directories for hypotheses, decisions, experiments and results"). OpenPaper has since gained the question, reading records, findings, claims, position, manuscript and peer review, so that line no longer describes the product.

## What exists today

This section describes the state before the reorganization. Inspected on 2026-12-04 from the three repositories and their work records. The project list comes from those records. The live service was not queried.

| Place | What it holds |
| --- | --- |
| OpenPaper, live | Five research projects: Did They Collude or Just Agree (`a5cf0e26`), TARA capstone on shared briefs (`52bd2d45`), landscape walk group 3 (`297d4b9c`), Plato's Key (`e6391ec7`), The One-Step Horizon (`d09022ca`). |
| `ai-safety` | The research program: glossary, nine foundations, hypothesis registry, literature index and dossiers, landscape database, `lab/` code, four dated project folders, study material and a 119 KB status log. |
| `critical-infrastructure-research` | A separate repository behind The One-Step Horizon. |
| `openpaper` repository | Research content alongside the application: the frozen [provenance pilot protocol](PROTOCOL-provenance-pilot.md), its case generator, `collusion_cases.py` and a hackathon resource list under `scripts/research/`. |
| TARA | Three places: application notes and the thesis at `ps/other/tara/` (one Markdown file, outside git and outside the estate registry), the capstone folder `ai-safety/projects/2026-11-tara-project/`, and one or two of the OpenPaper projects above. |

Three facts shape the recommendation.

- **No binding exists.** `scripts/research/workspace.py` was built on 2026-11-04 to tie a project UUID to a research folder. No `openpaper-project.json` is present in `ai-safety`. Five projects were created since, each linked to its folder only by prose in a status log.
- **`ai-safety` has uncommitted work.** 16 modified files and at least 14 untracked ones, including new `lab/` modules and their tests. The disk holds the only copy.
- **The TARA topic is open and the dates are near.** `ai-safety/STATUS.md` of 2026-12-03 says the topic is open. The capstone README gives milestones on 2026-12-05 and 2026-12-11 and a presentation on or about 2026-12-12.

## Assumptions challenged

**"Through OpenPaper" means "inside OpenPaper".** An experiment needs what git already gives: a preregistration frozen at a commit, a run that names the code version it used, a diff when the scorer changes. OpenPaper has no execution and no code versioning, the local lab package (P08) is not started, and the cloud service cannot read a local directory. Building those in would repeat git inside a web application.

**TARA needs its own home.** TARA is a course with one deliverable. The capstone is one project in the `ai-safety` program and already has a folder there. The stray application file belongs in that folder as history.

**OpenPaper can already carry your own results.** It cannot. A finding's source is `anchored` to lines of a project paper, `unbound`, or `redacted`, and explicit review refuses a paragraph whose evidence is not current and accessible ([investigation.py](../../server/app/services/investigation.py#L258)). A number from your own run has no source to anchor to. The TARA end-to-end run reported this on 2026-11-19 as problem 3. This is the one gap that stops "all research" from being literally true.

**The repository and OpenPaper record different things.** Some of them now record the same thing twice. A dossier and a reading record both say what a paper says. A paper draft in `projects/*/paper/` and the Write page both hold the manuscript. Without a rule, each session picks one and the two drift.

**No backups is still the right setting.** It was right while the service held test data ([INTENT-single-release-line.md](INTENT-single-release-line.md)). A hub holds the only copy of reading records, claims and manuscripts.

**Reorganize first.** With the presentation eight days away, the capstone is the test of this arrangement. Nothing below that the capstone does not use should be built before 2026-12-12.

## Who holds which record

One home per record. The other side holds a pointer or a dated copy, never a second editable version.

| Record | Home | What the other side holds |
| --- | --- | --- |
| Paper file, extracted text, metadata | OpenPaper library | The literature index row keeps its id (`[T127]`) and gains the OpenPaper paper id. |
| Highlights, notes, reading record | OpenPaper | Nothing. For a new paper the reading record takes the place of a dossier. Existing dossiers stay as written. |
| Question, findings, claims, position | OpenPaper investigation | An exported bundle committed at each milestone. |
| Manuscript, reviewer requests and responses | OpenPaper Write | Exported Markdown at each milestone, which the submission build tools (`md2apart.py`, `md2tex.py`) take as input. |
| Hypothesis with prediction and falsifier | Research repository registry | The project's experiment and update fields name the hypothesis id. |
| Preregistration, protocol, cases, scorer, run outputs, analysis | Research repository (`projects/<deliverable>/`, `lab/`) | A result report, imported into the project as a source so findings can anchor to it. |
| Glossary, foundations, study plan, landscape database | Research repository | Nothing. |
| Research decisions and session log | Research repository (`DECISIONS.md`, `STATUS.md`) | Nothing. |
| Application code, releases, product decisions | `openpaper` repository | Nothing. |

A hypothesis and a claim stay separate on purpose. A hypothesis is a commitment made before data and is frozen with the preregistration. A claim is what the evidence supports afterwards.

## Layout

```text
ps/
  openpaper/                             the instrument; no research content
    scripts/research/                    integration tools: workspace, corpus, operator pilot
  ai-safety/                             program: oversight, evidence, collusion
    literature/  hypotheses/  lab/  foundations/  study/
    projects/
      README.md                          portfolio: status and OpenPaper project of each
      2026-10-apart-collusion-sprint/    openpaper-project.json -> a5cf0e26   submitted
        followup-2026-11-04/             work after the submission
      2026-11-tara-project/              no binding until the idea is final
      2026-10-ai-safety-landscape/       openpaper-project.json -> 297d4b9c
      2026-12-provenance-pilot/          openpaper-project.json -> e6391ec7
  critical-infrastructure-research/
    hackathon/                           openpaper-project.json -> d09022ca   submitted
```

Several projects share one repository and its literature. A new program gets a new repository. A new deliverable in an existing program gets a new folder. The repositories stay separate from `openpaper`, which is a fork of a public application with its own release line and review rules.

## Changes, in order

Housekeeping that needs no product change. Items 1 to 3 edit the sibling repository and need the owner's go under its own rules.

1. **Commit the `ai-safety` working tree.**
2. **Bind the projects in use** with the existing `workspace.py bind`. A local-only binding needs no session.
3. **Move research content out of `openpaper`** before the first model call of the provenance pilot. Copy the protocol and generator byte for byte, record the source commit `8e70bd81` and a hash beside them so the freeze survives the move, and leave a pointer here. Move `collusion_cases.py` and its test the same way.
4. **Make the hub durable.** Confirm the scheduled backup still runs, restore one backup into a disposable database once, and commit an exported bundle to the bound folder at each milestone. The bundle route exists ([export](../../server/app/api/projects/project_investigation_api.py#L101)). The snapshots also keep the research repository usable if the service is down or abandoned.

Product work after the capstone, each with its own intent, ordered by what the hub lacks.

| Order | Change | Why it comes here |
| --- | --- | --- |
| A | **Your own results as citable sources.** A project can hold a result report with its repository, commit, path and content hash, and a finding can anchor to its lines as it does to a paper. | Closes the gap named above. Until then, build the report to PDF and import it as a paper. The Apart submission already works this way. |
| B | **Agents work through the connector in both directions.** Finish the investigation read (in the working tree under `server/app/mcp/`). Then let a connected agent propose findings and claims, marked as written by an outside assistant, for the owner to accept. Connect Claude Code and Codex to the same endpoint as ChatGPT. | Repository sessions and ChatGPT then read one state. Routine owner-session minting ends; one run on 2026-11-19 minted 19. |
| C | **One resume packet.** `workspace.py brief` adds the saved question, claims and reviewer requests to the local records it already bundles. | Depends on B's read. |
| D | **Settle the research core.** Finish the cutover to versioned entities or shelve it. | Two storage generations is a standing cost ([audit](AUDIT-openpaper-research-workflow.md)). It can wait while there is one author. |

Deferred: notebooks or experiment execution inside OpenPaper, automatic two-way synchronization, a program-level registry in OpenPaper, vector search, and merging the repositories.

## Alternatives

- **Everything inside OpenPaper.** One interface. It needs code versioning, execution and frozen protocols rebuilt in the product. Reconsider if change A proves awkward after one real experiment.
- **Merge `ai-safety` into the `openpaper` repository.** One checkout. It ties unpublished research to a public fork's history and release line and mixes two rule sets.
- **One repository per OpenPaper project.** Clean isolation. It copies the shared glossary and literature into every project.
- **Leave it as it is.** No work now. The duplicates grow with every session, and research content keeps landing in whichever repository the session happens to be in.

## Material unknowns

- Which OpenPaper project is the capstone. The topic is the owner's to choose (D-026 in `ai-safety/DECISIONS.md`).
- Resolved the same day: the scheduled backup runs. The first check was refused because the WSL `personal` gcloud configuration is on the work account again; the second used the personal account for that process only.
- Whether extracted text for two-column papers has improved since 2026-11-19, when one paper had 523 run-together tokens per 1,000. That text is the unit of evidence.
- The current list and contents of live projects, beyond what the records say.
- Who is working on the uncommitted connector change in `server/app/mcp/`. It was left untouched.

## What would change this

- A collaborator joins. Private reading records and single-account bindings would need a second look.
- The owner stops working in repository sessions and works only in the browser and ChatGPT. The repositories could then shrink to code and frozen protocols.
- OpenPaper does not reach the usability the owner wants. The milestone snapshots keep the research repository complete enough to continue without it.

## Owner decisions

| Decision | Outcome on 2026-12-04 |
| --- | --- |
| Hub and bench as described, or everything inside OpenPaper | Hub and bench. |
| Which OpenPaper project is the TARA capstone | Open. The owner has not finalized the idea, so the capstone folder is not bound. |
| For new papers, the reading record takes the place of the dossier | Adopted with the general approval. The owner did not discuss it separately. |
| Move the provenance pilot protocol and generator to `ai-safety` | Done. |
| Turn backups back on | Already on. One restore was tested; see "Carried out". |

## Carried out on 2026-12-04

In `ai-safety` (two local commits; the record there is decision D-027 and the status entry of the same date):

- The existing working tree was committed as it stood: 111 files. Its hygiene check and 139 `lab/` tests passed first.
- `projects/README.md` is the portfolio. It lists the two submitted Apart entries, the open capstone, the landscape walk and the provenance pilot, each with its folder, submission repository and OpenPaper project.
- The provenance pilot protocol and generator are in `projects/2026-12-provenance-pilot/design/`, copied byte for byte from `8e70bd81`. The copy prints the same scoring key and the same packets for trials 1, 24, 25 and 72.
- The collusion evidence packet and its harness are in `projects/2026-10-apart-collusion-sprint/followup-2026-11-04/`. Its verifier passes there against the seven source snapshots, now in `sources/collusion-r1-2026-11-04/`, and its six tests pass.
- Three folders are bound: the collusion sprint, the landscape walk and the provenance pilot.

In `critical-infrastructure-research` (one local commit): `hackathon/` is bound to The One-Step Horizon and its README states that the entry is submitted.

In this repository: the moved files are removed, with pointers at [PROTOCOL-provenance-pilot.md](PROTOCOL-provenance-pilot.md) and [docs/research/README.md](../research/README.md). The 33 remaining research-script tests pass.

Backups needed no change. The nightly job `openpaper-backup-nightly` is enabled and last succeeded on 2026-12-03 at 18:30 UTC, with 14 dumps kept. The newest dump (17.9 MB) was restored into a disposable local PostgreSQL 18 cluster with zero errors, 152 seconds including the download. It held 66 tables at migration head `project_reading_02`: 85 papers, 50,391 passages, 126 project-paper links, 2 saved investigations, 0 reading records and 1 user. The dump and the cluster were removed afterwards. The drill covered the database only. Paper files were not tested, and the dumps still sit in the same bucket as those files.

Closed later the same day, on the owner's instruction "move ai safety to private then resolve loose ends":

- **`ai-safety` is private on GitHub.** It was public with no forks or stars. A request without a login now returns 404. Its three commits of the day are pushed, and so is the one in `critical-infrastructure-research`.
- **The TARA application notes are in the capstone folder**, at `projects/2026-11-tara-project/history/`, body unchanged. `ps/other/tara/` no longer exists.
- **`ai-safety/ROADMAP.md` carries a dated status section** that says which phases of the October plan changed.
- **A stale link in `critical-infrastructure-research`** left over from its promotion to a top-level repository is fixed.

- **All four bindings are checked against the live account**, and each bound folder holds a dated copy of its project under `openpaper-snapshots/2026-12-04/`: the brief and the list of papers. The owner approved a temporary owner session for this. It took two, because the first request of the first one failed while the service started. The tool reported each session deleted; no separate query confirmed it.
- **Only one project has a saved investigation**: the shared-brief capstone candidate, at revision 7 with 5 claims and 16 findings. A copy is in the capstone folder. The other four keep their question and review lists in the project brief.

## What was inspected

`.meos/lifecycle.md`, `docs/work/current.json`, the strategy, audit, protocol and verification records linked above, [REPORT-tara-e2e.md](REPORT-tara-e2e.md), `scripts/research/` and its `WORKSPACES.md`, the investigation service and export route, and the working-tree diff. In `ai-safety`: `AGENTS.md`, `INDEX.md`, `ROADMAP.md`, `DECISIONS.md` D-026, the newest `STATUS.md` entries, the TARA project README, `.gitignore` and git status. Also `ps/other/tara/TARA-THESIS-AND-APPLICATION.md`, `ps/ASSESSMENT.md` and `ps/estate.json`. No test, build, model call or live request ran, apart from the refused backup check.
