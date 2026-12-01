# Compare paper readings

For the batched local walkthrough, open the existing paper tutor from a paper marked read. The entry opens its question composer on desktop and mobile. Starting a model turn requires a separate reader action.

From Read, choose two different papers marked read. Load the reader's saved method, observation, limits and attached passages for both. Show empty answers and failures explicitly. A reader can compare privately. An editor can carry their own statement and chosen finding relationships into an unsaved claim in Overview for review and saving. Keep private passages out of the shared investigation unless separately captured as findings.

Verify the handoff on desktop and phone with local fixtures, including the distinction between opening the tutor and submitting a turn, and between drafting and saving a claim.

## Local verification, 2026-12-01

The production client built successfully. Client unit scripts passed. The reading-record, reading-companion and paper-tutor browser journeys passed with intercepted APIs at 1440 and 390 pixels. Checks covered same-paper selection, record load failure and retry, quotation locations, and supports/challenges relationships for findings with identical labels in different papers. Both relationships appeared in Overview with the typed claim before any investigation write. The tutor link appeared only for a marked-read paper owned by the reader; opening it at either width sent no model turn.

An independent agent accepted the fixes for tutor ownership, ambiguous finding labels and location punctuation. The MEOS review CLI was unable to write its report through the WSL reparse point. The signed-in walkthrough and real-model evaluation remain pending.

Independent release review accepted the combined companion and comparison changes for signed-in deployment testing. The reviewer reran 28 companion and reading tests. Hosted OAuth and real-model behavior need a signed-in walkthrough.
