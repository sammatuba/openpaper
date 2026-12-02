# Arrange evidence and question a connection

Editors can arrange cards on the project canvas with a mouse, touch or Shift and the arrow keys. Dropping a finding on a claim opens the same editor as choosing the two endpoints. The project Save action persists layout and authored links. Restoring the automatic layout clears saved positions. Imported investigations remap positions for imported entities.

When creating a connection on Canvas, in Evidence or while comparing two papers, the researcher chooses a relationship, explains the observation and refines that explanation. Each relationship has a different follow-up. The optional model call receives the claim, finding label, observation, relationship and first answer. The model returns one question. The two human-authored answers make up the saved rationale. Model availability does not prevent manual refinement.

## Local verification

The production build and client unit scripts passed. The Canvas, Evidence and reading-record journeys passed at desktop and phone widths using intercepted account and provider data. Additional browser checks used real mouse and touch events, reopened saved card positions, cancelled a dropped connection, nudged a card from the keyboard and restored the automatic layout. Server discovery passed 737 tests with 153 skipped, including authorization, model-output failure and position remapping tests. Changes were self-reviewed. The external MEOS review was unavailable under the workspace source-export policy.
