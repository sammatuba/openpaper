# One release line

Owner instruction, 2026-11-29: "we should have only one release line for cost-efficiency. cut anything else".

## Outcome

Production is built from one commit of one branch, `master`: server and client images from the same source, migrations in one history. No release or hotfix branch exists beside it. A fix is a commit on that line.

## Where things stand

Read from git on 2026-11-29, not from the running service.

| Line | Branch | What it is |
| --- | --- | --- |
| Live server | `feat/tutor-mode-server` | The hotfix base (`fix/investigation-dated-papers`) plus the paper tutor, ported commit by commit. Migrations end at `project_investigation_01`. Head `6b7416c8` is one commit past the live image `d6b10239`. |
| Live client | `release/finding-passage-client` | The live client base plus the paper tutor, finding passages and the Textfold reading space, ported. Also `feat/tutor-mode-client`, an earlier step of the same line. |
| Development | `feat/spatial-workspace` | Everything, in one history. `master` is 101 commits behind it and none ahead, so it fast-forwards. `master` is origin's default branch. |

The development branch holds the substance of every commit on the release branches: `git cherry` lists their commits as absent only because each was adapted when ported. Compared by tree under `server/app`, the live server branch has nothing the development branch lacks; the three differing lines in `services/investigation.py` are the development branch's later versions.

## What the first release from the one line carries

Everything on the development branch that is not live:

- **Server:** the research core (migration `research_core_01`, 17 tables, six service modules, no new endpoint) and the project tutor.
- **Client:** the canvas as the project home, the flow changes (cached reads, panels loaded on demand), the project tutor and its study session card, and reading-first slice 0.

None of this has run in production. The research core migration was held back on purpose ("no production migration" in its work record), the canvas has never drawn a real project there, and the project tutor has never met a real model.

## Steps, each on the owner's go

1. Commit reading-first slice 0 on the development branch.
2. Fast-forward `master` to it and push. Close pull requests 4 and 2, whose branches are already contained in it.
3. Verify at that commit: server suite, isolated PostgreSQL suites, client build, every browser check, and the migration run from `project_investigation_01` to head on an isolated cluster.
4. Release from `master`: all images from the one commit; backup; migrate; a revision with no traffic; smoke; the owner's signed-in check; then traffic. Roll back to `openpaper-00039-dey`; the migration only adds tables, so the old server runs against the new schema.
5. Cut, once the owner says the release is good:
   - branches, local and on origin: `feat/tutor-mode-server`, `feat/tutor-mode-client`, `release/finding-passage-client`, `fix/investigation-dated-papers`, and the feature branches already contained in `master` (`feat/spatial-workspace`, `feat/native-fold-reader`, `feat/native-investigation-workspace`, `feat/ai-native-research-core`, `feat/guided-shell`, `feat/cloud-run-personal`, `feat/mcp-project-management`, `feat/mcp-url-import`);
   - images that were built and never deployed, and revisions older than the rollback one. The list is taken from the registry at the time and shown before anything is deleted.

One branch needs a look first: `origin/feat/native-investigation-workspace` is one commit ahead of the development branch, the merge commit of pull request 3, whose content the development branch has by its own merge.

Nothing in step 5 happens before step 4 is confirmed: until then the release branches are the only record of what is live and the only source for a rollback build.

## Constraints

- No deletion, push to `master` or deployment without the owner's explicit go for that step.
- From now on no branch is created to release from, and no change is designed around two histories. [INTENT-reading-record.md](INTENT-reading-record.md) already follows this.
- Work that must not ship yet stays off `master` or behind a switch. It does not get a line of its own.

## What would change it

- The owner does not want the research core tables in production yet. Then the research core comes off the line (reverted, kept on a branch that is not released from) before step 2, and returns as one piece later.
- Step 3 or the signed-in check finds the canvas or the project tutor unfit. Then that part is fixed or switched off on `master`; the line is not forked.

## Checks

- After step 2: `master`, the development branch and origin agree on one commit.
- After step 4: the running server and client report images built from that commit; `alembic current` is the head; the smoke list of the earlier releases passes on both public hosts.
- After step 5: `git branch -a` shows `master` and work in progress only; the registry holds the live images and one rollback set.

## Not in this record

Doing any of the steps.
