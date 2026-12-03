// The Read destination and the reading record, on the production build with every API call intercepted.
// The readings API is an in-memory fake that keeps revisions and refuses stale writes, as the server does.
const { chromium } = require(process.env.OPENPAPER_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.OPENPAPER_BROWSER_BASE || 'http://127.0.0.1:3011';

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = 'reading-record', P1 = uuid(1), P2 = uuid(2);
const project = { id: ID, title: 'Scale and held-out accuracy', description: null, research_brief: null, num_papers: 2, num_conversations: 0 };
const papers = [
    { id: P1, is_owner: true, title: 'Scaling study', authors: ['A. Author', 'B. Author'], abstract: 'We ask whether accuracy rises with scale.', status: 'read', created_at: '2026-11-08' },
    { id: P2, is_owner: false, title: 'Replication study', authors: [], status: 'read', created_at: '2026-11-07' },
];
const LINE = 'Synthetic fixture PDF for the reading check.';
const emptyCase = { question: '', why_it_matters: '', landscape: '', coverage_limits: '', provisional_answer: '', unresolved_tension: '', reconciliation: '', discriminating_experiment: '', update_criteria: '' };
const investigation = () => ({ format: 'openpaper/investigation', version: 1, claims: [], findings: [], relations: [], manuscript: { title: '', sections: [] }, case: { ...emptyCase, question: 'Does held-out accuracy rise with scale?' } });
const KEYS = ['asks', 'did', 'observed', 'concludes', 'leaves_open', 'bears'];
const emptyRecord = () => ({ format: 'openpaper/reading', version: 1, answers: Object.fromEntries(KEYS.map(key => [key, { text: '', passages: [] }])) });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
// Enough lines that selecting all of them is longer than a passage may be (2,000 characters).
const FILLER = Array.from({ length: 44 }, (_, n) => `Filler sentence number ${String(n + 1).padStart(2, '0')} for the oversized selection check.`);
function fixturePdf() {
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    const content = `BT /F1 14 Tf 30 740 Td (${LINE}) Tj /F1 10 Tf 0 -24 Td ${FILLER.map((line, n) => `${n ? '0 -14 Td ' : ''}(${line}) Tj`).join(' ')} ET`;
    objects.push('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 0; i < objects.length; i++) { offsets.push(Buffer.byteLength(pdf)); pdf += (i + 1) + ' 0 obj\n' + objects[i] + '\nendobj\n'; }
    const offset = Buffer.byteLength(pdf);
    pdf += 'xref\n0 6\n0000000000 65535 f \n' + offsets.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + offset + '\n%%EOF';
    return Buffer.from(pdf);
}
const backing = record => ({ answered: KEYS.filter(key => record.answers[key].text.trim()).length, passages: KEYS.reduce((sum, key) => sum + record.answers[key].passages.length, 0) });

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.OPENPAPER_CHROMIUM || undefined, args: ['--no-sandbox'] });
    const shots = path.resolve(__dirname, '../../.meos/artifacts/reading-record');
    fs.mkdirSync(shots, { recursive: true });
    try {
        for (const width of [1440, 390]) {
            const narrow = width < 768;
            const page = await browser.newPage({ viewport: { width, height: 1000 } });
            const errors = [], writes = [], privateReads = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.addInitScript(() => { localStorage.setItem('project-artifacts-collapsed', 'true'); localStorage.setItem('project-rail-collapsed', 'true'); });
            const store = new Map();
            let libraryNote = 'Private library note';
            let chatLookups = 0;
            const testFindings = [];
            const control = { papers, role: 'admin', listStatus: 200, putStatus: 200, putDelay: 0, getStatus: 200 };
            const summary = (paper, row) => ({ paper_id: paper, status: row ? row.status : 'not_started', revision: row ? row.revision : 0, ...(row ? backing(row.record) : { answered: 0, passages: 0 }), updated_at: null });
            await page.route(`${base}/synthetic-fixture.pdf`, route => route.fulfill({ status: 200, contentType: 'application/pdf', body: fixturePdf() }));
            await page.route('**/api/**', async route => {
                const request = route.request(), url = new URL(request.url()).pathname, method = request.method();
                const headers = { 'access-control-allow-origin': base, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,if-match', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,OPTIONS', 'access-control-expose-headers': 'ETag' };
                if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
                if (method !== 'GET') writes.push(`${method} ${url}`);
                let body = [], status = 200;
                const one = url.match(new RegExp(`^/api/projects/${ID}/readings/([^/]+)$`));
                if (url === '/api/auth/me') body = { success: true, user: { id: 'u', name: 'Researcher', email: 'local@example.org', is_active: true, is_blocked: false } };
                else if (url === '/api/paper/all') body = { papers: [papers[0]] };
                else if (url === '/api/paper') {
                    const id = new URL(request.url()).searchParams.get('id');
                    privateReads.push(id);
                    body = { ...papers[0], file_url: `${base}/synthetic-fixture.pdf`, keywords: [], institutions: [], tags: [], summary_citations: [] };
                    status = id === P1 ? 200 : 403;
                }
                else if (url === '/api/paper/conversation') { chatLookups++; body = { id: 'paper-conversation' }; }
                else if (url === '/api/conversation/paper-conversation') body = { messages: [] };
                else if (url === '/api/message/models') body = { models: {}, default: '' };
                else if (url === '/api/paper/note') {
                    if (method === 'PUT') {
                        assert.equal(request.headers()['if-match'], '"note:1"');
                        libraryNote = request.postDataJSON().content;
                    }
                    body = { content: libraryNote };
                    headers.ETag = '"note:1"';
                }
                else if (url === '/api/subscription/usage') body = { limits: { knowledge_base_size: 100, paper_uploads: 100, chat_credits_weekly: 100, projects: 10 }, usage: { knowledge_base_size: 0, paper_uploads: 0, chat_credits_used: 0, projects: 1 } };
                else if (url === `/api/projects/${ID}`) body = { ...project, role: control.role };
                else if (url === `/api/projects/papers/${ID}`) body = { papers: control.papers };
                else if (url.endsWith('/file-url')) body = { file_url: `${base}/synthetic-fixture.pdf` };
                else if (url === `/api/projects/${ID}/investigation`) { body = { document: { ...investigation(), findings: testFindings }, validation: { findings: {}, blocks: {} } }; headers.ETag = `"investigation:${ID}:1"`; }
                else if (url === `/api/projects/${ID}/readings`) {
                    status = control.listStatus;
                    body = status === 200 ? { readings: [...store.entries()].filter(([paper]) => control.papers.some(item => item.id === paper)).map(([paper, row]) => summary(paper, row)) } : { detail: 'Synthetic failure' };
                }
                else if (one) {
                    const paper = one[1], row = store.get(paper);
                    if (!control.papers.some(item => item.id === paper)) { status = 404; body = { detail: 'Paper not found in this project' }; }
                    else if (method === 'GET' && control.getStatus !== 200) { status = control.getStatus; body = { detail: 'Synthetic failure' }; }
                    else if (method === 'GET') { body = { ...summary(paper, row), record: row ? row.record : emptyRecord() }; headers.ETag = `"reading:${ID}:${paper}:${row ? row.revision : 0}"`; }
                    else if (control.putDelay && await pause(control.putDelay)) { /* never */ }
                    else if (control.putStatus !== 200) { status = control.putStatus; body = { detail: 'Synthetic failure' }; }
                    else {
                        const current = `"reading:${ID}:${paper}:${row ? row.revision : 0}"`;
                        if (request.headers()['if-match'] !== current) { status = 412; body = { detail: 'Reading record changed' }; headers.ETag = current; }
                        else {
                            const sent = JSON.parse(request.postData());
                            const next = { status: sent.status, record: sent.record, revision: (row ? row.revision : 0) + 1 };
                            store.set(paper, next);
                            body = { ...summary(paper, next), record: next.record };
                            headers.ETag = `"reading:${ID}:${paper}:${next.revision}"`;
                        }
                    }
                }
                else if (url === `/api/projects/${ID}/investigation/sources/${P1}/locate`) {
                    const quote = JSON.parse(request.postData()).quote;
                    if (quote.startsWith('Filler sentence number')) body = { paper_id: P1, start_line: 3, end_line: 3, occurrences: 2, exact: false };
                    else if (LINE.toLowerCase().includes(quote.trim().toLowerCase().slice(0, 30))) body = { paper_id: P1, start_line: 1, end_line: 1, occurrences: 1, exact: true };
                    else { status = 404; body = { detail: 'Quotation not found in the extracted text' }; }
                }
                else if (url.endsWith('/locate')) { status = 404; body = { detail: 'Extracted text unavailable' }; }
                else if (url === `/api/projects/${ID}/investigation/sources/${P1}`) body = { paper_id: P1, title: 'Scaling study', start_line: 1, end_line: 1, text: LINE, source_sha256: 'a'.repeat(64), quote_sha256: 'b'.repeat(64), total_lines: 1 };
                else if (url === `/api/projects/${ID}/investigation/sources/${P2}`) body = { paper_id: P2, title: 'Replication study', start_line: 1, end_line: 1, text: 'No gain was seen beyond 7B parameters.', source_sha256: 'c'.repeat(64), quote_sha256: 'd'.repeat(64), total_lines: 1 };
                else if (url === `/api/projects/artifacts/${ID}`) body = { artifacts: [] };
                else if (url === `/api/projects/tables/jobs/${ID}` || url === `/api/projects/charts/jobs/${ID}` || url === `/api/projects/papers/${ID}/pending-jobs`) body = { jobs: [] };
                else if (url === `/api/projects/invitations/${ID}/`) body = { invitations: [] };
                return route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => undefined);
            });

            const home = `${base}/projects/${ID}`;
            const main = page.getByRole('main').last();
            const list = main.locator('[data-read-list]');
            const guide = main.locator(`[data-read-guide="${P1}"]`);
            const question = key => guide.locator(`[data-question="${key}"]`);
            const answer = key => question(key).locator('textarea').first();
            const closeReader = page.getByRole('button', { name: 'Close reader', exact: true });
            const saved = async () => { await guide.locator('[data-save-state="saved"]').waitFor({ timeout: 8000 }); };
            const noOverflow = async label => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label}: no horizontal page overflow at ${width}`);

            // 1. The list: every paper not started, under the question; Read sits in the bar after Overview.
            await page.goto(`${home}/read`);
            await list.locator(`[data-read-paper="${P1}"][data-status="not_started"]`).waitFor();
            assert.match(await main.locator('[data-read-question]').innerText(), /Does held-out accuracy rise with scale\?/);
            assert.equal((await main.locator('[data-reading-line]').textContent()).trim(), 'Read 0 of 2 papers.');
            assert.match(await list.locator(`[data-read-paper="${P2}"]`).innerText(), /Not started/);
            const bar = await page.getByRole('link', { name: /^(Overview|Read|Evidence)$/ }).evaluateAll(links => links.map(link => link.textContent.trim()));
            assert.deepEqual(bar.slice(0, 3), ['Overview', 'Read', 'Evidence']);
            await noOverflow('Read list');
            await page.screenshot({ path: path.join(shots, `list-${width}.png`) });

            // 2. One paper: the guide is the page and the paper is beside it, wider than elsewhere; on a phone, one at a time.
            await list.locator(`[data-read-paper="${P1}"]`).click();
            await page.waitForURL(`**/projects/${ID}/read/${P1}`);
            await guide.waitFor();
            assert.match(await guide.locator('[data-guide-question]').innerText(), /Does held-out accuracy rise with scale\?/);
            assert.equal(await guide.locator('details').filter({ hasText: 'We ask whether accuracy rises with scale.' }).count(), 1, 'the authors\' abstract comes first');
            assert.equal(await guide.locator('[data-question]').count(), 6);
            if (narrow) {
                assert.equal(await closeReader.count(), 0, 'on a phone the paper does not cover the questions on arrival');
                await guide.locator('[data-show-paper]').click();
                await closeReader.waitFor();
                await closeReader.click();
            } else {
                await closeReader.waitFor();
                await page.locator('[data-reader-wide]').waitFor();
                const reader = await page.locator('[data-reader-wide]').boundingBox();
                assert.ok(reader.width > width * 0.5, 'the paper gets the wider side on this route');
            }
            assert.deepEqual(writes, [], 'opening a paper creates no record');

            // 3. An answer saves on its own, and the record begins as "reading".
            await answer('asks').fill('Whether held-out accuracy rises with model scale.');
            await saved();
            assert.equal(store.get(P1).status, 'reading');
            assert.equal(store.get(P1).record.answers.asks.text, 'Whether held-out accuracy rises with model scale.');
            assert.equal(await guide.locator('[data-backing]').getAttribute('data-backing'), '1/0');

            // 4. A selection made in the paper is attached under a question and located in the extracted text.
            if (!narrow) {
                const span = page.locator('.textLayer span', { hasText: 'Synthetic fixture' }).first();
                await span.waitFor({ timeout: 15000 });
                const box = await span.boundingBox();
                await page.mouse.move(box.x + 1, box.y + box.height / 2);
                await page.mouse.down();
                await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 8 });
                await page.mouse.up();
                await guide.locator('[data-pending-selection]').waitFor({ timeout: 8000 });
                await guide.locator('[data-attach="observed"]').click();
                await question('observed').locator('[data-passage] [data-located="yes"]').waitFor();
                assert.match(await question('observed').locator('[data-passage]').innerText(), /Synthetic fixture[\s\S]*Page 1 · lines 1–1 of the extracted text/);
                assert.equal(await guide.locator('[data-pending-selection]').count(), 0, 'a selection is attached once');
            } else {
                // A passage typed in, as for a PDF with no text layer.
                await question('observed').locator('[data-type-passage="observed"]').click();
                await question('observed').locator('[data-manual-passage] textarea').fill('Synthetic fixture PDF for the reading check.');
                await question('observed').getByLabel('Page').fill('1');
                await question('observed').getByRole('button', { name: 'Add passage', exact: true }).click();
                await question('observed').locator('[data-passage] [data-located="yes"]').waitFor();
            }
            // A passage that is not in the extracted text is kept as written, with its page.
            await question('did').locator('[data-type-passage="did"]').click();
            await question('did').locator('[data-manual-passage] textarea').fill('A sentence the extraction lost.');
            await question('did').getByLabel('Page').fill('3');
            await question('did').getByRole('button', { name: 'Add passage', exact: true }).click();
            await question('did').locator('[data-passage] [data-located="no"]').waitFor();
            assert.match(await question('did').locator('[data-passage]').innerText(), /Page 3 · not located in the extracted text/);
            await answer('did').fill('Trained five model sizes on task T.');
            await answer('observed').fill('Held-out accuracy rose from 62% to 91% across sizes.');
            await answer('concludes').fill('Scale drives the gain; the result carries it for T only.');
            await answer('leaves_open').fill('One task family.');
            await answer('bears').fill('Supports a scale effect, narrowly.');
            await saved();
            const kept = store.get(P1).record.answers;
            assert.deepEqual(kept.observed.passages.map(item => [item.page, item.start_line, item.end_line]), [[1, 1, 1]]);
            assert.deepEqual(kept.did.passages, [{ quote: 'A sentence the extraction lost.', page: 3 }]);
            await noOverflow('Guide');
            await page.screenshot({ path: path.join(shots, `guide-${width}.png`), fullPage: false });

            // 5. Mark read, then come back: the record is restored from the server, and the state shows everywhere.
            await guide.locator('[data-mark-read]').click();
            await guide.locator('[data-mark-unread]').waitFor();
            await saved();
            assert.equal(store.get(P1).status, 'read');
            // Unmarking is kept too, and the count follows.
            await guide.locator('[data-mark-unread]').click();
            await guide.locator('[data-mark-read]').waitFor();
            await saved();
            assert.equal(store.get(P1).status, 'reading');
            await guide.getByRole('link', { name: 'All papers', exact: true }).click();
            await list.locator(`[data-read-paper="${P1}"][data-status="reading"]`).waitFor();
            assert.equal((await main.locator('[data-reading-line]').textContent()).trim(), 'Read 0 of 2 papers.');
            await list.locator(`[data-read-paper="${P1}"]`).click();
            await guide.locator('[data-mark-read]').click();
            await guide.locator('[data-mark-unread]').waitFor();
            await saved();
            assert.equal(store.get(P1).status, 'read');

            // Leaving by a link while a save is on its way, or before it is made, loses nothing.
            control.putDelay = 1500;
            await answer('leaves_open').fill('One task family; left while saving.');
            await guide.locator('[data-save-state="saving"]').waitFor({ timeout: 8000 });
            await guide.getByRole('link', { name: 'All papers', exact: true }).click();
            await list.waitFor();
            await page.waitForFunction(() => true);
            for (let i = 0; i < 40 && store.get(P1).record.answers.leaves_open.text !== 'One task family; left while saving.'; i++) await pause(100);
            assert.equal(store.get(P1).record.answers.leaves_open.text, 'One task family; left while saving.', 'a save on its way when the guide was left still lands');
            control.putDelay = 0;
            await list.locator(`[data-read-paper="${P1}"]`).click();
            await guide.waitFor();
            control.putStatus = 500;
            await answer('leaves_open').fill('One task family; left after a failure.');
            await guide.getByRole('link', { name: 'All papers', exact: true }).click();
            await list.waitFor();
            await pause(1800);
            assert.notEqual(store.get(P1).record.answers.leaves_open.text, 'One task family; left after a failure.');
            control.putStatus = 200;
            await list.locator(`[data-read-paper="${P1}"]`).click();
            await guide.waitFor();
            await page.waitForFunction(() => document.querySelector('[data-question="leaves_open"] textarea')?.value === 'One task family; left after a failure.');
            await saved();
            assert.equal(store.get(P1).record.answers.leaves_open.text, 'One task family; left after a failure.', 'a failed save is shown again and made when the paper is reopened');
            {
                const row = store.get(P1);
                store.set(P1, { ...row, revision: row.revision + 1 });
            }
            await answer('leaves_open').fill('One task family; left after a conflict.');
            await guide.locator('[data-save-state="conflict"]').waitFor({ timeout: 8000 });
            await guide.getByRole('link', { name: 'All papers', exact: true }).click();
            await list.locator(`[data-read-paper="${P1}"]`).click();
            await guide.locator('[data-save-state="conflict"]').waitFor();
            assert.equal(await answer('leaves_open').inputValue(), 'One task family; left after a conflict.', 'a conflict left behind is still there on return, with the text typed');
            // The newer copy cannot be loaded: the typed answer and the offer stay.
            control.getStatus = 500;
            await guide.getByRole('button', { name: 'Load the newer copy', exact: true }).click();
            await guide.locator('[data-newer-error]').waitFor();
            assert.equal(await answer('leaves_open').inputValue(), 'One task family; left after a conflict.');
            await guide.locator('[data-save-state="conflict"]').waitFor();
            control.getStatus = 200;
            await guide.getByRole('button', { name: 'Load the newer copy', exact: true }).click();
            await page.waitForFunction(() => document.querySelector('[data-question="leaves_open"] textarea')?.value === 'One task family; left after a failure.');
            await answer('leaves_open').fill('One task family.');
            await saved();

            // A passage found only approximately, or more than once, says so again after a reload.
            await question('concludes').locator('[data-type-passage="concludes"]').click();
            await question('concludes').locator('[data-manual-passage] textarea').fill('Filler sentence number 02 for the oversized selection check.');
            await question('concludes').getByRole('button', { name: 'Add passage', exact: true }).click();
            await question('concludes').locator('[data-passage] [data-located="yes"]').waitFor();
            await saved();
            await page.reload();
            await guide.locator('[data-question="concludes"] [data-passage] [data-located="yes"]').waitFor();
            assert.match(await question('concludes').locator('[data-passage]').innerText(), /lines 3–3 of the extracted text \(first of 2 matches\) \(spacing differs there; check it\)/);
            await question('concludes').getByRole('button', { name: 'Remove passage 1 from question 4', exact: true }).click();
            await saved();
            await page.goto(`${home}/read`);
            await list.locator(`[data-read-paper="${P1}"][data-status="read"]`).waitFor();
            assert.match(await list.locator(`[data-read-paper="${P1}"]`).innerText(), /Read · 6 of 6 answered · 2 passages/);
            assert.equal((await main.locator('[data-reading-line]').textContent()).trim(), 'Read 1 of 2 papers.');
            await page.goto(`${home}/read/${P1}`);
            await guide.waitFor();
            await page.waitForFunction(() => document.querySelector('[data-question="asks"] textarea')?.value.length > 0);
            assert.equal(await answer('bears').inputValue(), 'Supports a scale effect, narrowly.');

            await page.goto(`${home}/overview`);
            const reading = main.locator('section[aria-labelledby="reading-heading"]');
            await reading.locator('[data-reading="1/2"]').waitFor();
            assert.equal((await reading.locator('[data-reading]').textContent()).trim(), 'Read 1 of 2 papers.');
            assert.deepEqual(await reading.locator('[data-papers-to-read="unread"]').getByRole('link').evaluateAll(links => links.map(link => link.getAttribute('href'))), [`/projects/${ID}/read/${P2}`]);
            const guideStep = main.getByRole('region', { name: /^Next: / });
            assert.ok((await guideStep.locator('li', { hasText: 'Read a paper' }).textContent()).includes('(done)'), 'one paper marked read is reading done');
            await page.goto(`${home}/discuss`);
            await main.locator('section[aria-labelledby="reading-first-heading"] [data-reading="1/2"]').waitFor();
            assert.equal((await main.locator('[data-task-grounding]').textContent()).trim(), 'Read 1 of 2 papers. For the other one, an answer rests on the model\'s reading, not yours.');
            await page.goto(home);
            await main.locator('[data-canvas-reading="1/2"]').waitFor();
            assert.equal(await main.locator(`[data-map-node="paper"][data-reading="read"]`).count(), 1);
            assert.equal(await main.locator(`[data-map-node="paper"][data-reading="not_started"]`).count(), 1);
            await main.locator('[data-map-node="question"]').click();
            assert.equal((await main.locator('[data-canvas-detail-grounding]').textContent()).trim(), 'Read 1 of 2 papers. No findings captured from the 2 papers yet.');

            // Counts that loaded once and then fail to refresh are not shown as current.
            control.listStatus = 500;
            await page.getByRole('link', { name: 'Read', exact: true }).click();
            await main.locator('[data-read-list]').waitFor();
            await list.locator(`[data-read-paper="${P1}"][data-status="unknown"]`).waitFor();
            const staleRow = await list.locator(`[data-read-paper="${P1}"]`).innerText();
            assert.match(staleRow, /Reading state unavailable/);
            assert.doesNotMatch(staleRow, /passage|Read ·/, 'nothing of the old summary is shown as current');
            await page.getByRole('link', { name: 'Overview', exact: true }).click();
            await main.locator('section[aria-labelledby="reading-heading"] [data-grounding]').waitFor();
            assert.equal(await main.locator('[data-reading]').count(), 0, 'a failed refresh falls back to the findings line');
            control.listStatus = 200;

            // 6. Capture as a finding: question 3 and its passage become one finding in Evidence, unsaved there.
            const before = writes.length;
            await page.goto(`${home}/read/${P1}`);
            await guide.waitFor();
            await question('observed').locator('[data-capture-button]:not([disabled])').waitFor();
            // The reader chooses which passage the finding carries: the first under question 3, and is told
            // before capturing whether it anchors the finding and what stays in their own record.
            const observed = question('observed');
            assert.equal(await observed.locator('[data-capture-plan]').getAttribute('data-capture-plan'), 'anchored');
            assert.match(await observed.locator('[data-capture-plan]').innerText(), /stays? in your reading record, which only you see/);
            assert.equal(await observed.locator('[data-use-for-finding]').count(), 0, 'one passage: nothing to choose');
            await observed.locator('[data-type-passage="observed"]').click();
            await observed.locator('[data-manual-passage] textarea').fill('A sentence about scale the extraction lost.');
            await observed.getByRole('button', { name: 'Add passage', exact: true }).click();
            await observed.locator('[data-passage] [data-located="no"]').waitFor();
            await observed.locator('[data-passage]').nth(0).locator('[data-finding-passage]').waitFor();
            await observed.locator('[data-passage]').nth(1).locator('[data-use-for-finding]').click();
            await observed.locator('[data-capture-plan="unlocated"]').waitFor();
            assert.match(await observed.locator('[data-passage]').nth(0).innerText(), /extraction lost[\s\S]*Goes with the finding/);
            assert.match(await observed.locator('[data-capture-plan]').innerText(), /quotation only: it was not located[\s\S]*Passage 2 was located and could anchor it/);
            await observed.locator('[data-capture]').scrollIntoViewIfNeeded();
            await page.screenshot({ path: path.join(shots, `capture-choice-${width}.png`), fullPage: false });
            await observed.getByRole('button', { name: 'Use for the finding: passage 2', exact: true }).click();
            await observed.locator('[data-capture-plan="anchored"]').waitFor();
            assert.match(await observed.locator('[data-passage]').nth(0).innerText(), /lines 1–1 of the extracted text[\s\S]*Goes with the finding/);
            await observed.getByRole('button', { name: 'Remove passage 2 from question 3', exact: true }).click();
            await observed.locator('[data-finding-passage]').waitFor({ state: 'detached' });
            assert.equal(await observed.locator('[data-passage]').count(), 1);
            await observed.locator('[data-capture-button]:not([disabled])').waitFor();
            await question('observed').locator('[data-capture-button]').click();
            await page.waitForURL(/\/evidence\?finding=/);
            const findingId = new URL(page.url()).searchParams.get('finding');
            const card = main.locator(`#finding-${findingId}`);
            await card.waitFor();
            const fields = await card.locator('textarea, input').evaluateAll(items => items.map(item => item.value).join('\n'));
            for (const text of ['Held-out accuracy rose from 62% to 91% across sizes.', 'Trained five model sizes on task T.', 'Scale drives the gain; the result carries it for T only.', 'One task family.', 'Supports a scale effect, narrowly.']) {
                assert.ok(fields.includes(text), `the finding carries “${text}”`);
            }
            assert.match(await card.innerText(), /Extracted lines 1–1[\s\S]*Synthetic fixture PDF for the reading check\./, 'anchored to the located lines');
            assert.equal(writes.slice(before).filter(item => item.includes('/investigation') && !item.includes('/sources/')).length, 0, 'nothing is saved to the investigation until the researcher saves');
            await page.getByRole('status').filter({ hasText: 'Unsaved changes' }).first().waitFor();

            // A result whose passage is not in the extracted text becomes an unbound finding that still shows
            // the quotation, its page and the paper, ready to bind in Evidence.
            await page.getByRole('link', { name: 'Read', exact: true }).click();
            await list.locator(`[data-read-paper="${P2}"]`).click();
            const second = main.locator(`[data-read-guide="${P2}"]`);
            await second.locator('[data-question="observed"] textarea').waitFor();
            await second.locator('[data-question="observed"] textarea').fill('The effect did not replicate at the largest size.');
            await second.locator('[data-type-passage="observed"]').click();
            await second.locator('[data-manual-passage] textarea').fill('No gain was seen beyond 7B parameters.');
            await second.getByLabel('Page').fill('7');
            await second.getByRole('button', { name: 'Add passage', exact: true }).click();
            await second.locator('[data-question="observed"] [data-passage] [data-located="no"]').waitFor();
            await second.locator('[data-capture-button]:not([disabled])').click();
            await page.waitForURL(/\/evidence\?finding=/);
            const unboundCard = main.locator(`#finding-${new URL(page.url()).searchParams.get('finding')}`);
            await unboundCard.locator('[data-unbound-source]').waitFor();
            assert.match(await unboundCard.locator('[data-unbound-source]').innerText(), /from Replication study[\s\S]*page 7[\s\S]*No gain was seen beyond 7B parameters\./);
            // And it is bound in Evidence: inspect the lines that hold the quotation, rebind, and the card shows the passage.
            const addFinding = main.getByRole('button', { name: 'Add finding', exact: true });
            if (await addFinding.getAttribute('aria-expanded') !== 'true') await addFinding.click();
            await main.getByLabel('Project source', { exact: true }).selectOption(P2);
            await main.getByLabel('Start line', { exact: true }).fill('1');
            await main.getByLabel('Line count', { exact: true }).fill('1');
            await main.getByRole('button', { name: 'Inspect source lines', exact: true }).click();
            await unboundCard.getByRole('button', { name: 'Rebind to inspected quotation', exact: true }).click();
            await unboundCard.getByRole('button', { name: 'Open paper passage', exact: true }).waitFor();
            assert.equal(await unboundCard.locator('[data-unbound-source]').count(), 0, 'bound: the card now offers the passage itself');

            // A quotation is never shortened: a selection longer than a passage may be is refused and kept.
            if (!narrow) {
                await page.getByRole('link', { name: 'Read', exact: true }).click();
                await list.locator(`[data-read-paper="${P2}"]`).click();
                await second.waitFor();
                if (!(await page.locator('[data-reader-wide]').count())) await second.locator('[data-show-paper]').click();
                const first = page.locator('.textLayer span', { hasText: 'number 01' }).first();
                const last = page.locator('.textLayer span', { hasText: 'number 44' }).first();
                await last.waitFor({ timeout: 15000 });
                // From the first filler line to the last, which is below the fold: the selection a long drag
                // makes, then the pointer-up the viewer reads it on.
                await first.evaluate(start => {
                    const spans = [...document.querySelectorAll('.textLayer span')];
                    const end = spans.filter(span => span.textContent.includes('number 44')).pop();
                    const range = document.createRange();
                    range.setStart(start.firstChild, 0);
                    range.setEnd(end.firstChild, end.firstChild.textContent.length);
                    const selection = window.getSelection();
                    selection.removeAllRanges();
                    selection.addRange(range);
                    end.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
                });
                await second.locator('[data-pending-selection]').waitFor({ timeout: 8000 });
                const passages = await second.locator('[data-question="asks"] [data-passage]').count();
                await second.locator('[data-attach="asks"]').click();
                await second.locator('[data-selection-error]').waitFor();
                assert.match(await second.locator('[data-selection-error]').innerText(), /at most 2,000/);
                assert.equal(await second.locator('[data-question="asks"] [data-passage]').count(), passages, 'no passage is made from an oversized selection');
                assert.equal(await second.locator('[data-pending-selection]').count(), 1, 'the selection is kept');
            }

            // 7. A copy saved elsewhere: the stale save keeps what was typed and offers the newer copy.
            await page.goto(`${home}/read/${P1}`);
            await guide.waitFor();
            await page.waitForFunction(() => document.querySelector('[data-question="asks"] textarea')?.value.length > 0);
            const row = store.get(P1);
            store.set(P1, { ...row, revision: row.revision + 1, record: { ...row.record, answers: { ...row.record.answers, asks: { text: 'Written in another tab.', passages: [] } } } });
            await answer('leaves_open').fill('One task family, one data set.');
            await guide.locator('[data-save-state="conflict"]').waitFor({ timeout: 8000 });
            assert.equal(await answer('leaves_open').inputValue(), 'One task family, one data set.', 'nothing typed is lost');
            await guide.getByRole('button', { name: 'Load the newer copy', exact: true }).click();
            await page.waitForFunction(() => document.querySelector('[data-question="asks"] textarea')?.value === 'Written in another tab.');

            // 8. A failed save says so and is tried again.
            control.putStatus = 500;
            await answer('leaves_open').fill('Retried text.');
            await guide.locator('[data-save-state="failed"]').waitFor({ timeout: 8000 });
            control.putStatus = 200;
            await guide.getByRole('button', { name: 'Retry', exact: true }).click();
            await saved();
            assert.equal(store.get(P1).record.answers.leaves_open.text, 'Retried text.');

            // 9. A viewer keeps a record too, and is not offered a finding.
            control.role = 'viewer';
            await page.goto(`${home}/read/${P2}`);
            await main.locator(`[data-read-guide="${P2}"] [data-question]`).first().waitFor();
            const viewerGuide = main.locator(`[data-read-guide="${P2}"]`);
            assert.equal(await viewerGuide.locator('[data-capture]').count(), 0);
            await viewerGuide.locator('[data-question="asks"] textarea').fill('Whether the effect replicates.');
            await viewerGuide.locator('[data-save-state="saved"]').waitFor({ timeout: 8000 });
            assert.equal(store.get(P2).status, 'reading');
            control.role = 'admin';

            // Compare two saved records and carry a statement into an unsaved claim.
            for (const [i, paper] of [P1, P2].entries()) {
                testFindings.push({
                    id: uuid(51 + i), label: 'Accuracy result', observed_result: 'An observed difference.',
                    author_interpretation: '', our_interpretation: '', limitations: '', archived: false,
                    setup: { model: '', task: '', training: '', intervention: '', evaluation: '', other: '' },
                    source: { kind: 'unbound', origin_locator: paper, notes: '' },
                });
            }
            for (const paper of [P1, P2]) store.get(paper).status = 'read';
            store.get(P1).record.answers.did.passages = [{ quote: LINE, start_line: 1, end_line: 1 }];
            await page.goto(`${home}/read/${P2}`);
            await main.locator('[data-mark-unread]').waitFor();
            assert.equal(await main.getByRole('button', { name: 'Test my understanding' }).count(), 0);
            await page.goto(`${home}/read/${P1}`);
            const tutorEntry = guide.getByRole('button', { name: 'Test my understanding' });
            await tutorEntry.waitFor();
            await tutorEntry.click();
            const readerPane = page.getByRole('region', { name: 'Project paper reader' });
            await readerPane.getByRole('region', { name: 'Tutoring session' }).waitFor();
            assert.equal(page.url(), `${home}/read/${P1}`, 'tutor keeps the project route');
            assert.ok(!writes.some(path => path.includes('/message/chat/')), 'opening the tutor sends no turn');
            await readerPane.getByRole('button', { name: 'Dock', exact: true }).click();
            const pdfPage = readerPane.locator('.page[data-page-number="1"]').first();
            await pdfPage.waitFor();
            const originalPage = await pdfPage.elementHandle();
            await readerPane.getByRole('button', { name: 'Notes', exact: true }).click();
            const note = readerPane.getByRole('region', { name: 'Paper notes' });
            await note.getByText('Private library note').waitFor();
            await note.getByRole('button', { name: 'Edit' }).click();
            await note.getByLabel('Markdown note').fill('A personal note in progress');
            await readerPane.getByRole('button', { name: 'Dock', exact: true }).click();
            await readerPane.getByRole('button', { name: 'Notes', exact: true }).click();
            assert.equal(await note.getByLabel('Markdown note').inputValue(), 'A personal note in progress');
            await readerPane.getByRole('button', { name: 'Dock', exact: true }).click();
            assert.ok(await originalPage.evaluate(el => el.isConnected), 'one PDF instance survives tool changes');
            await closeReader.click();
            assert.ok(!privateReads.includes(P2), 'collaborator paper never requested through private paper API');
            await guide.getByRole('link', { name: 'All papers' }).click();
            const compare = main.getByRole('region', { name: 'Compare reading records' });
            await compare.getByLabel('Second paper').selectOption(P1);
            assert.equal(await compare.getByRole('button', { name: 'Compare records' }).isDisabled(), true);
            await compare.getByLabel('Second paper').selectOption(P2);
            control.getStatus = 500;
            await compare.getByRole('button', { name: 'Compare records' }).click();
            await compare.getByRole('alert').waitFor();
            control.getStatus = 200;
            await compare.getByRole('button', { name: 'Retry' }).click();
            await compare.getByRole('article').last().waitFor();
            assert.equal(await compare.getByRole('article').count(), 2);
            assert.ok(await compare.getByRole('blockquote').count() > 0);
            assert.ok(await compare.getByText(/Lines 1-1/i).count() > 0);
            await compare.getByLabel(/Scaling study.*Accuracy result/).selectOption('supports');
            await compare.getByLabel(/Replication study.*Accuracy result/).selectOption('challenges');
            await compare.getByRole('textbox').first().fill('The effect differs across the two evaluations.');
            for (const box of await compare.getByLabel('Reasoning',{exact:true}).all()) await box.fill('The outcome differs by task.');
            for (const box of await compare.getByLabel('Refine your reasoning').all()) await box.fill('A matched evaluation would distinguish the causes.');
            await compare.getByRole('button', { name: 'Review claim in Overview' }).click();
            await page.waitForURL(/overview\?claim=/);
            await main.locator('[id^="claim-"]').first().waitFor();
            assert.ok(await main.locator('textarea, input').evaluateAll(inputs => inputs.some(input => input.value === 'The effect differs across the two evaluations.')));
            const evidenceLink = main.getByRole('link', { name: /View the evidence for this claim/ });
            assert.match(await evidenceLink.innerText(), /support/i);
            assert.match(await evidenceLink.innerText(), /challenge/i);
            // Return to the note after its PDF was closed. Cmd/Ctrl+S belongs to the note
            // while the shared investigation still has its unsaved competing claim.
            const savesBefore = writes.length;
            const lookupsBefore = chatLookups;
            await page.getByRole('navigation', { name: 'Project destinations' }).getByRole('link', { name: 'Read', exact: true }).click();
            await list.locator(`[data-read-paper="${P1}"]`).click();
            if (narrow) await guide.locator('[data-show-paper]').click();
            await readerPane.getByRole('button', { name: 'Notes', exact: true }).click();
            assert.equal(await note.getByLabel('Markdown note').inputValue(), 'A personal note in progress');
            await note.getByLabel('Markdown note').press('Control+s');
            await note.getByText('A personal note in progress', { exact: true }).waitFor();
            assert.deepEqual(writes.slice(savesBefore), ['PUT /api/paper/note']);
            assert.equal(chatLookups, lookupsBefore, 'opening the PDF and Notes leaves conversations alone');
            await closeReader.click();
            await page.getByRole('button', { name: 'Save investigation' }).waitFor();
            assert.equal(await page.getByRole('button', { name: 'Save investigation' }).isDisabled(), false);
            page.once('dialog', dialog => dialog.accept());

            // 10. A paper no longer in the project: said so, nothing lost.
            await page.goto(`${home}/read/${uuid(99)}`);
            await main.locator('[data-read-gone]').waitFor();

            // 11. Readings that cannot be loaded: no reading count is guessed; slice 0's line stands.
            control.listStatus = 500;
            await page.goto(`${home}/overview`);
            await reading.locator('[data-grounding]').waitFor();
            assert.equal(await page.locator('[data-reading]').count(), 0);
            control.listStatus = 200;

            // 12. No papers: nothing to read, and the way to add them.
            control.papers = [];
            await page.goto(`${home}/read`);
            await main.locator('[data-read-empty]').waitFor();
            await main.getByRole('button', { name: 'Add papers', exact: true }).waitFor();
            control.papers = papers;

            await page.goto(`${base}/papers`);
            const filter = page.getByPlaceholder('Filter papers by title, authors, organizations, or tags...');
            await filter.fill('Scaling');
            await page.getByRole('button', { name: 'Scaling study', exact: true }).click();
            const openFromLibrary = page.getByRole('button', { name: 'Read paper', exact: true });
            await openFromLibrary.click();
            const libraryReader = page.getByRole('dialog', { name: 'Scaling study', exact: true });
            await libraryReader.locator('.page[data-page-number="1"] canvas').first().waitFor();
            assert.equal(page.url(), `${base}/papers`);
            await libraryReader.getByRole('button', { name: 'Back to library' }).click();
            await openFromLibrary.waitFor();
            assert.equal(await filter.inputValue(), 'Scaling', 'the library keeps its filter and selected preview');
            assert.ok(writes.every(item => item.startsWith('PUT /api/projects/' + ID + '/readings/') || item === 'PUT /api/paper/note' || item.endsWith('/locate')), `only reading saves and locates are written: ${writes.join(', ')}`);
            assert.deepEqual(errors, []);
            console.log(`${width}px: list, guide and docked paper, autosave, ${narrow ? 'typed' : 'selected'} and unlocated passages, mark read, return visit, reading line on Overview/Discuss/canvas, capture to Evidence, conflict, failed save, viewer, removed paper, failed list, no papers passed`);
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
