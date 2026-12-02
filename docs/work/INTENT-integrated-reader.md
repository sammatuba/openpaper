# Read a paper in the current workspace

Use the library paper reader inside projects. A project reader can expand, open private paper notes or start a tutor session while keeping the current project route and investigation mounted. Returning to the dock keeps the paper and the active investigation. A collaborator's original PDF can expand under project access. Private paper tools belong to the owner's library item. An existing personal fork remains identifiable as a separate copy.

Verify the PDF, focus, notes, tutor, return to the reading guide and shared-paper access at desktop and phone widths. Existing direct paper URLs and their tools continue to work. No model call is needed to enter the tutor.

## Library and project entry points

The library preview opens the same reader in a dialog. Back to library returns to the filtered list and selected preview. Direct paper URLs still work. The project shell owns its paper tabs, source search and focus mode. The reader owns the PDF and its tools. Its containing surface determines the available space.

Private note drafts keep their base ETag in memory within the library or authenticated project session. Switching papers or closing a project reader keeps the draft. A private note handles its own save shortcut. The chat looks up a conversation when its panel is visible. Its opt-in empty-history response distinguishes an accessible paper with no conversation from an unavailable paper. Existing API clients keep their response contract.

## Local verification

The production client build and client unit scripts passed. Canvas, reading record, standalone tutor, investigation and project workflow journeys passed at 1440 and 390 pixels with intercepted APIs. The tests opened a library paper and returned to its filter, kept the project PDF mounted through Notes and tutoring, recovered a private note after closing the reader, and saved it while an investigation claim remained unsaved. Server unit discovery ran 734 tests with 153 skipped, including four conversation lookup checks.

Independent review accepted the project implementation after changes to project citation selection, private note storage, keyboard save ownership and conversation initialization. A follow-up review accepted the library adapter. The router and API changes are verified locally. Hosted release and a signed-in walkthrough are pending.

## Hosted verification

Cloud Build `0ffd5c93-e86f-4501-887c-58e722aa3efd` built the client and server from `e3ca3d57`. Cloud Run revision `openpaper-00046-nov` received 100% of traffic on December 2, 2026 after staged verification.

Browser checks on both the staged revision and the public hostname exercised the project PDF, Focus, Dock, private note draft retention, Library return with the active filter, and a bundle import into the canvas at 1440 and 390 pixels. These checks used intercepted account and paper data. On the public hostname, health returned 200, the Google login endpoint issued the expected HTTPS callback and an anonymous paper conversation lookup returned 401. An account-owner walkthrough remains open.
