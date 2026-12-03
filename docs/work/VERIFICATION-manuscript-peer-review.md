# Manuscript review and Plato’s Key work packet

The first session ended on 2026-12-03 (Asia/Manila) with the tracker tested locally. The entries under “Live research records” describe that checkpoint. See the release record below for subsequent work.

## Live research records

- [Plato’s Key and AI safety](https://papers.sammatuba.workers.dev/projects/e6391ec7-a501-570a-9188-ddbffe62eba4) has a provenance experiment, a rule-reversal experiment, falsifiers, source links and connections to the Apart submissions. The Stanford article is linked in the brief. Three arXiv imports finished processing. The existing approval-monitor paper was linked. Project listing verified all four.
- [The One-Step Horizon](https://papers.sammatuba.workers.dev/projects/d09022ca-d560-4236-9757-32fd763b6d67) retains the original abstract, Reviewer 1 text, six pending actions and a manuscript check. The local 22-page PDF is identified. Upload remains pending. The connector supports public PDF URLs. The interactive browser could not start. The alternative temporary owner session needs explicit operator approval.
- [Did They Collude or Just Agree?](https://papers.sammatuba.workers.dev/projects/a5cf0e26-f8dd-424c-a452-dbcf6ebba946) contains Reviewer 1 text and five pending actions. The existing submitted paper links back to the review through its note. Its text confirms the section 2 omission. The extracted page map puts Figure 1 and Table 3 on page 17 and Table 5 on page 18. Two local working copies contain a candidate four-question table.

Read-back verified both reviewer texts and all eleven pending items. No experimental run, revised paper submission or production rollout took place in this session.

## Local implementation and executed checks

The Write page stores peer review independently of manuscript paragraphs. An editor can enter a review manually or start from a review checklist in the project brief. Each item retains its status, author response and manuscript location. Saved reviews survive legacy edits, and the Markdown manuscript export excludes feedback. The recovery bundle includes the register.

The full disposable PostgreSQL suite passed after the legacy-client change, including a real HTTP round trip through both wire formats and a viewer write refusal. The focused Chromium journey passed at 1440 and 390 pixels after the status field received an accessible name. It exercised intake, response, save, reload, appended requests, reopening and viewer access. Earlier in the session the client production build, TypeScript, Textfold suite and changed-component lint passed. The browser check ran the final interface against a local development build with simulated API responses.

The MEOS review command failed on the Windows-to-WSL path. An independent read-only reviewer found two issues, legacy clients receiving an unfamiliar field and imported reviews hiding later requests. Both were fixed and have regression coverage. The independent follow-up could not run because the reviewer workspace reported exhausted credits. A final independent acceptance verdict is pending.

## Handoff from the first session

On release approval, review the final working tree, commit through the existing master release line, build and stage the matched client/server, and verify the two Apart Write pages before moving production traffic. The review lists in the live project briefs already work on the current release. Use an authorized normal upload or an explicitly approved temporary owner session to attach the local Swarm PDF. For research, freeze the provenance decision rule and prepare matched valid, invalid and insufficient-evidence cases before collecting responses.

## Release verification on 2026-12-03

Tracker commit `0326491f` adds peer review on Write and preserves existing reviews when an older client saves. The import preview now returns a compatible shape to an older client, requests a refresh when a legacy client tries to import a review-bearing bundle, and remaps imported review and request IDs. The independent reviewer exercised all four combinations of client and bundle format with synthetic data and accepted the fixes.

The isolated PostgreSQL harness ran 232 tests with zero skips. Client TypeScript, changed-component lint, Textfold tests and the 39 existing research-script tests passed. Cloud Build `eb93f0e4-0104-472b-8d2d-9a3142edea23` built both images from the tracker commit. Cloud Run staged them together at zero traffic on `openpaper-00052-rob`. Staging health and both actual Apart Write routes returned 200. Anonymous investigation reads for both projects returned 401. The staged Chromium test passed at widths of 1440 and 390 pixels, exercising intake, response, save, appended requests, reopening and viewer permissions with simulated API responses.

The [provenance pilot protocol](PROTOCOL-provenance-pilot.md) and its case generator (`scripts/research/provenance_pilot.py` at `8e70bd81`) are frozen before data collection. Both moved to the `ai-safety` repository on 2026-12-04; the protocol page gives the new location. The 72 packets comprise 24 calibration and 48 held-out trials. Independent review accepted the revised scoring at `8e70bd81`. The primary measure counts warranted definitive decisions among the eight resolvable held-out cases per condition. A reviewer can correctly abstain on every summary-only packet.

## Traffic, checked on 2026-12-04

Cloud Run reported `openpaper-00052-rob` serving 100% of public traffic under the tag `peer-review` when the service was read on 2026-12-04, so the tracker was live from the 2026-12-03 release. This record and `current.json` still said “verified locally” and were uncommitted. The same day `openpaper-00054-sos` took the traffic ([audit follow-up](AUDIT-openpaper-research-workflow.md#follow-up-4-december-2026)); `openpaper-00052-rob` keeps its tag at zero traffic as the rollback. Attaching the local Swarm PDF to The One-Step Horizon is still pending.
