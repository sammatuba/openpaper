# Carry evidence changes through a research manuscript

## Decision

Use the shared investigation to track the chain from a paragraph through its cited claims to the findings behind them. The author controls which papers the paragraph cites directly. A source can affect the validity of an argument without appearing as a direct citation in that paragraph. This distinction matters equally for supporting, challenging and qualifying evidence.

Build this first because the [audit](AUDIT-openpaper-research-workflow.md) reproduced a false “current” result after a finding's observation was reversed. The existing saved-document, explicit review and export paths already consume the same block status. One change there reaches all three.

## First implementation and intent

A block depends on its direct selections and on the active findings linked to its cited claims. Editing an observation, losing access to its paper, changing the source text, archiving a finding or removing its relation must prompt review. Changes to an unrelated finding or paragraph must leave that block alone. A label change alone keeps its existing meaning.

The server folds an indirect finding's content hash into its existing relation pin. This fits the existing schema and pin-count limit. The direct citation list stays author-controlled. Markdown footnotes continue to reflect that list. Manuscript text is preserved throughout.

An ordinary save retains the last reviewed pins. An older paragraph with untracked indirect evidence asks for review once. Explicit review checks that all active dependencies are current and accessible. A researcher can still save a new claim-based draft with unresolved indirect evidence and see the review warning. Archiving a linked finding prompts one review of its withdrawal. Once acknowledged, further edits to that archived finding do not affect the paragraph. Reactivating it changes the pin again.

## Following work

| Order | Decision | Check before proceeding |
| --- | --- | --- |
| 2. Reading capture | Let the researcher select a primary passage and explicitly choose additional passages from their private record to share with each field. | Round-trip a result with two passages and a limitation with its own source through save, access removal and export. Decide the durable representation after checking existing consumers of a finding's single anchor. |
| 3. Connector resume | Include the current investigation question and a bounded summary of claims and findings with the saved revision. Use the same access-checked representation as the browser. | Verify agreement after an edited question, a competing claim and removal of a paper. Keep private reading records scoped to their author. |
| 4. Coaching usage | Use a persistent reservation at dispatch across workers. Confirm the product allowance and charging unit before changing usage accounting. | Exercise concurrent admission, restart, ambiguous completion and manual fallback. Advance this work if observed spend or a hard budget makes accounting more urgent. |

A future move to versioned research entities changes where dependency versions should be stored. Reconsider this implementation when a routed editor can round-trip existing manuscripts against that storage generation.

## Verification

Server unit discovery ran 738 tests with 153 skipped. The isolated PostgreSQL harness ran 231 tests. The HTTP regression saves direct, indirect and unrelated paragraphs, checks a legacy manuscript through ordinary save and explicit review, reverses a finding, replaces one source, removes access to another, and checks Markdown and bundle export. Unit coverage checks withdrawal, relation removal and the historical record of an archived finding.

This change was self-reviewed. The independent MEOS runner uses the external destination previously rejected by automatic approval review for private repository contents. The implementation and test evidence are local.
