# Connect evidence on the project canvas

An editor can write a working claim on the board, select a claim and a finding in either order, inspect the finding's source, and decide how it bears on that claim. Record an optional rationale and show the resulting link and tally immediately. Preserve competing interpretations and the existing explicit project Save boundary.

Use the current investigation model, access rules and pan/zoom controls. Support keyboard and touch selection, cancellation, duplicate links, missing sources and the limits on claims and relations. Only offer authoring on a loaded, editable investigation. Verify the local production client with the canvas browser journey at desktop and phone widths, including a saved round trip.

## Review

An independent reviewer accepted the implementation after the new-claim dialog was made scrollable for long questions and its focus return was corrected. The reviewer independently reran canvas geometry and investigation validation checks. The browser regression exercises claim authoring, passage inspection, explicit saving, reopening from the other endpoint, duplicate prevention, cancellation and viewer permissions.

## Hosted verification, 2026-12-02

Feature commit `559161b0` is on master. The production build, client unit scripts, touch pan/pinch check, and full canvas and reading-record browser journeys passed locally. Both journeys ran at 1440 and 390 pixels. The long-question fixture exercises focus on the newly created claim.

Cloud Build `02801c7e-8f37-4c91-bd00-e2da7c16fb49` built the client image from a clean archive. Web revision `openpaper-00044-vul` serves all traffic at https://papers.sammatuba.workers.dev. The staged revision and the public hostname both passed a browser check at both widths using synthetic data and intercepted API calls. The real public login page, projects route and health endpoint returned 200, and Google's authorization URL points back to the public callback. Personal sign-in and a walkthrough using an actual project remain for the owner. The previous web revision is `openpaper-00026-26j`.
