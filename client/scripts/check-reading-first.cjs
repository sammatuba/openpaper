// Reading before position, on the production build with every API call intercepted:
// what Overview and Discuss ask for, and say, by how much has been captured from the project's papers.
const { chromium } = require(process.env.OPENPAPER_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.OPENPAPER_BROWSER_BASE || 'http://127.0.0.1:3011';

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = 'reading-demo', P1 = uuid(1), P2 = uuid(2), C1 = uuid(11), C2 = uuid(12), C3 = uuid(13), F1 = uuid(21), F2 = uuid(22), F4 = uuid(24);
const project = { id: ID, title: 'Strategic evidence laundering', description: null, research_brief: null, num_papers: 2, num_conversations: 0 };
const papers = [
    { id: P1, title: 'Source dependence study', authors: ['A. Author'], status: 'read', created_at: '2026-11-08' },
    { id: P2, title: 'Incentive study', authors: [], status: 'read', created_at: '2026-11-07' },
];
const emptyCase = { question: '', why_it_matters: '', landscape: '', coverage_limits: '', provisional_answer: '', unresolved_tension: '', reconciliation: '', discriminating_experiment: '', update_criteria: '' };
const investigation = (changes = {}) => ({ format: 'openpaper/investigation', version: 1, claims: [], findings: [], relations: [], manuscript: { title: '', sections: [] }, ...changes, case: { ...emptyCase, question: 'Do reciprocal incentives amplify source-dependent evidence?', ...changes.case } });
const anchored = paper => ({ kind: 'anchored', paper_id: paper, start_line: 1, end_line: 2, quote: 'Synthetic fixture', source_sha256: 'a'.repeat(64), quote_sha256: 'b'.repeat(64) });
const finding = (id, label, source, archived = false) => ({ id, label, observed_result: `${label} was observed.`, author_interpretation: '', our_interpretation: '', setup: { model: '', task: '', training: '', intervention: '', evaluation: '', other: '' }, limitations: '', source, archived });
const claim = (id, statement) => ({ id, statement, reasoning: '', caveats: '', archived: false });
const relation = (n, claim_id, finding_id, kind) => ({ id: uuid(50 + n), claim_id, finding_id, relation: kind, rationale: '' });
// Findings from both papers; an archived one that must not count; a claim resting on two papers, one on one, one on nothing.
const captured = investigation({
    case: { provisional_answer: 'Probably, in repeated settings.' },
    claims: [claim(C1, 'Reciprocity amplifies dependent evidence'), claim(C2, 'The effect vanishes with disclosure'), claim(C3, 'A claim with nothing behind it')],
    findings: [finding(F1, 'Amplification in repeated games', anchored(P1)), finding(F2, 'Disclosure removes the effect', anchored(P2)), finding(F4, 'An archived finding', anchored(P1), true)],
    relations: [relation(1, C1, F1, 'supports'), relation(2, C1, F2, 'challenges'), relation(3, C2, F2, 'supports')],
});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function fixturePdf() {
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    const content = 'BT /F1 14 Tf 30 740 Td (Synthetic fixture PDF for the reading check.) Tj ET';
    objects.push('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
    let pdf = '%PDF-1.4\n';
    const offsets = [0];
    for (let i = 0; i < objects.length; i++) { offsets.push(Buffer.byteLength(pdf)); pdf += (i + 1) + ' 0 obj\n' + objects[i] + '\nendobj\n'; }
    const offset = Buffer.byteLength(pdf);
    pdf += 'xref\n0 6\n0000000000 65535 f \n' + offsets.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + offset + '\n%%EOF';
    return Buffer.from(pdf);
}

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: process.env.OPENPAPER_CHROMIUM || undefined, args: ['--no-sandbox'] });
    const shots = path.resolve(__dirname, '../../.meos/artifacts/reading-first');
    fs.mkdirSync(shots, { recursive: true });
    try {
        for (const width of [1440, 390]) {
            const page = await browser.newPage({ viewport: { width, height: 1000 } });
            const errors = [], writes = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.addInitScript(() => { localStorage.setItem('project-artifacts-collapsed', 'true'); localStorage.setItem('project-rail-collapsed', 'true'); });
            const control = { investigation: investigation(), investigationStatus: 200, papers, papersDelay: 0, role: 'admin' };
            await page.route(`${base}/synthetic-fixture.pdf`, route => route.fulfill({ status: 200, contentType: 'application/pdf', body: fixturePdf() }));
            await page.route('**/api/**', async route => {
                const request = route.request(), url = new URL(request.url()).pathname;
                const headers = { 'access-control-allow-origin': base, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,if-match', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,OPTIONS', 'access-control-expose-headers': 'ETag' };
                if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
                if (request.method() !== 'GET') writes.push(`${request.method()} ${url}`);
                let body = [], status = 200;
                if (url === '/api/auth/me') body = { success: true, user: { id: 'u', name: 'Researcher', email: 'local@example.org', is_active: true, is_blocked: false } };
                else if (url === '/api/subscription/usage') body = { limits: { knowledge_base_size: 100, paper_uploads: 100, chat_credits_weekly: 100, projects: 10 }, usage: { knowledge_base_size: 0, paper_uploads: 0, chat_credits_used: 0, projects: 1 } };
                else if (url === `/api/projects/${ID}`) body = { ...project, role: control.role };
                else if (url === `/api/projects/papers/${ID}`) { if (control.papersDelay) await pause(control.papersDelay); body = { papers: control.papers }; }
                else if (url.endsWith('/file-url')) body = { file_url: `${base}/synthetic-fixture.pdf` };
                else if (url === `/api/projects/${ID}/investigation`) {
                    status = control.investigationStatus;
                    body = status === 200 ? { document: control.investigation, validation: { findings: {}, blocks: {} } } : { detail: 'Synthetic failure' };
                    headers.ETag = `"investigation:${ID}:1"`;
                }
                else if (url === `/api/projects/artifacts/${ID}`) body = { artifacts: [] };
                else if (url === `/api/projects/tables/jobs/${ID}` || url === `/api/projects/charts/jobs/${ID}` || url === `/api/projects/papers/${ID}/pending-jobs`) body = { jobs: [] };
                else if (url === `/api/projects/invitations/${ID}/`) body = { invitations: [] };
                return route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => undefined);
            });

            const home = `${base}/projects/${ID}`;
            const workspace = page.getByRole('region', { name: 'Investigation workspace' });
            const main = page.getByRole('main').last();
            const guide = workspace.getByRole('region', { name: /^Next: / });
            const step = label => guide.locator('li', { hasText: label });
            const reading = workspace.locator('section[aria-labelledby="reading-heading"]');
            const position = workspace.locator('section[aria-labelledby="position-heading"]');
            const note = workspace.locator('[data-position-note]');
            const answer = workspace.getByLabel('Provisional answer', { exact: true });
            const closeReader = page.getByRole('button', { name: 'Close reader', exact: true });
            const discussReading = main.locator('section[aria-labelledby="reading-first-heading"]');
            const noOverflow = async label => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label}: no horizontal page overflow at ${width}`);
            const focused = async locator => {
                for (let i = 0; i < 20; i++) { if (await locator.evaluate(element => element === document.activeElement)) return true; await pause(50); }
                return false;
            };
            // Overview with the investigation in hand: the fieldset is disabled until then.
            const overview = async () => { await page.goto(`${home}/overview`); await workspace.locator('fieldset:not([disabled])').waitFor(); };
            const discuss = async () => { await page.goto(`${home}/discuss`); await main.getByRole('heading', { name: project.title, exact: true }).waitFor(); };

            // 1. Papers, a question, nothing captured: read first. The position is not asked for, and is one step away.
            await overview();
            await note.waitFor();
            assert.match(await guide.getByRole('heading').innerText(), /^Next: read a paper$/i);
            assert.ok(!(await step('Read a paper').textContent()).includes('(done)'));
            assert.equal(await reading.locator('[data-grounding]').getAttribute('data-grounding'), '0/2');
            assert.equal(await reading.locator('[data-papers-to-read="uncaptured"]').getByRole('button').count(), 2);
            assert.match(await note.innerText(), /A position comes after reading\. No findings captured from the 2 papers yet\./);
            assert.equal(await answer.count(), 0, 'no belief is asked for with nothing read');
            await noOverflow('Unread overview');
            await page.screenshot({ path: path.join(shots, `overview-unread-${width}.png`) });

            // The guide's button opens a paper. An open reader is not reading done: the step and its button stay,
            // the way on to Evidence is offered beside it, and focus comes back to the button when the reader closes.
            const fromGuide = guide.getByRole('button', { name: 'Open a paper', exact: true });
            await fromGuide.click();
            await closeReader.waitFor();
            assert.match(await guide.getByRole('heading').innerText(), /^Next: read a paper$/i);
            assert.equal(await guide.getByRole('link', { name: 'Capture a finding', exact: true }).getAttribute('href'), `/projects/${ID}/evidence`);
            await closeReader.click();
            assert.ok(await focused(fromGuide), 'closing the reader returns focus to the button that opened it');
            assert.equal(await guide.getByRole('link', { name: 'Capture a finding', exact: true }).count(), 0);

            // The note's own button stays where it is, so focus returns to it.
            const fromNote = note.getByRole('button', { name: 'Open a paper', exact: true });
            await fromNote.click();
            await closeReader.waitFor();
            await closeReader.click();
            assert.ok(await focused(fromNote), 'closing the reader returns focus to the button in the note');

            // The fields on request: focus lands in the first, and a field that has been shown stays when it is emptied again.
            await note.getByRole('button', { name: 'Write a position now', exact: true }).click();
            assert.ok(await focused(answer));
            await answer.fill('Probably.');
            await answer.fill('');
            assert.equal(await answer.count(), 1, 'the field does not leave the page with its last character');
            assert.equal(await note.count(), 0);
            assert.equal(await position.locator('[data-grounding]').getAttribute('data-grounding'), '0/2', 'the fields carry what they rest on');
            assert.deepEqual(writes, [], 'reading, opening and showing fields write nothing and call no model');

            // Discuss: the papers come first, and the tasks say whose reading an answer would rest on. Nothing is locked.
            await discuss();
            assert.equal(await discussReading.locator('[data-grounding]').getAttribute('data-grounding'), '0/2');
            assert.equal(await discussReading.locator('[data-papers-to-read="uncaptured"]').getByRole('button').count(), 2);
            assert.ok((await discussReading.boundingBox()).y < (await main.locator('#research-session').boundingBox()).y, 'reading sits above the tasks');
            assert.equal((await main.locator('[data-task-grounding]').textContent()).trim(), 'No findings captured from the 2 papers yet. An answer here rests on the model\'s reading, not yours.');
            assert.equal(await main.getByRole('button', { name: 'Start evidence comparison', exact: true }).isEnabled(), true, 'the tasks are not locked');
            await noOverflow('Unread discuss');
            await page.screenshot({ path: path.join(shots, `discuss-unread-${width}.png`) });

            // 2. A position already written, nothing captured: the fields stay, and say there is nothing behind them.
            control.investigation = investigation({ case: { provisional_answer: 'Probably.' } });
            await overview();
            await position.locator('[data-grounding="0/2"]').waitFor();
            assert.equal(await answer.inputValue(), 'Probably.');
            assert.equal(await note.count(), 0);
            assert.equal((await position.locator('[data-grounding]').textContent()).trim(), 'No findings captured from the 2 papers yet.');

            // 3. Findings from both papers: counts everywhere, per claim, and nothing left to list.
            control.investigation = captured;
            await overview();
            await reading.locator('[data-grounding="2/2"]').waitFor();
            assert.equal((await reading.locator('[data-grounding]').textContent()).trim(), 'Findings captured from 2 of 2 papers.');
            assert.equal(await reading.locator('[data-papers-to-read]').count(), 0);
            assert.equal(await workspace.locator(`#claim-${C1} [data-claim-sources]`).innerText(), 'from 2 of 2 papers');
            assert.equal(await workspace.locator(`#claim-${C2} [data-claim-sources]`).innerText(), 'from 1 of 2 papers');
            assert.equal(await workspace.locator(`#claim-${C3} [data-claim-sources]`).count(), 0);
            assert.ok((await workspace.locator(`#claim-${C3}`).innerText()).includes('No evidence linked yet'));
            assert.equal(await position.locator('[data-grounding]').getAttribute('data-grounding'), '2/2');
            assert.ok((await step('Read a paper').textContent()).includes('(done)'));
            {
                const top = async name => (await workspace.getByRole('heading', { name, exact: true }).boundingBox()).y;
                assert.ok(await top('Reading') < await top('Claims') && await top('Claims') < await top('Where it stands'), 'reading, then claims, then position');
            }
            await noOverflow('Captured overview');
            await page.screenshot({ path: path.join(shots, `overview-captured-${width}.png`) });
            await discuss();
            await discussReading.locator('[data-grounding="2/2"]').waitFor();
            assert.equal(await main.locator('[data-task-grounding]').count(), 0, 'no caveat when every paper has been captured from');
            assert.equal(await discussReading.locator('[data-papers-to-read]').count(), 0);

            // One paper of two: the other is the one listed, and the caveat is about it. A finding whose only copy is archived does not count.
            control.investigation = { ...captured, findings: captured.findings.filter(item => item.id !== F2), relations: captured.relations.filter(item => item.finding_id !== F2) };
            await discuss();
            await discussReading.locator('[data-grounding="1/2"]').waitFor();
            assert.deepEqual(await discussReading.locator('[data-papers-to-read="uncaptured"]').getByRole('button').evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label'))), ['Read Incentive study']);
            assert.equal((await main.locator('[data-task-grounding]').textContent()).trim(), 'Findings captured from 1 of 2 papers. For the other one, an answer rests on the model\'s reading, not yours.');
            control.investigation = { ...captured, findings: captured.findings.filter(item => item.id === F4), relations: [] };
            await discuss();
            await discussReading.locator('[data-grounding="0/2"]').waitFor();

            // 4. No papers: nothing to read, so no reading section; the guide asks for papers and has not ticked reading.
            control.investigation = investigation();
            control.papers = [];
            await overview();
            await note.waitFor();
            assert.equal(await reading.count(), 0);
            assert.match(await guide.getByRole('heading').innerText(), /^Next: add a paper$/i);
            assert.ok(!(await step('Read a paper').textContent()).includes('(done)'), 'a project with no papers has read nothing');
            assert.match(await note.innerText(), /No papers in this project yet\./);
            assert.equal(await note.getByRole('button', { name: 'Open a paper', exact: true }).count(), 0);
            await note.getByRole('button', { name: 'Add papers', exact: true }).waitFor();
            await discuss();
            await main.getByRole('heading', { name: 'Start by adding your evidence' }).waitFor();
            assert.equal(await discussReading.count(), 0);
            control.papers = papers;

            // 5. A viewer reads too: the papers are offered, the position is shown as it is, and nothing offers to write.
            control.role = 'viewer';
            await page.goto(`${home}/overview`);
            await reading.locator('[data-grounding="0/2"]').waitFor();
            assert.equal(await note.count(), 0);
            assert.equal(await workspace.getByRole('button', { name: 'Write a position now', exact: true }).count(), 0);
            assert.equal(await answer.getAttribute('readonly'), '');
            assert.equal(await guide.count(), 0);
            await reading.getByRole('button', { name: 'Read Source dependence study', exact: true }).click();
            await closeReader.waitFor();
            await closeReader.click();
            await discuss();
            assert.equal(await discussReading.locator('[data-papers-to-read="uncaptured"]').getByRole('button').count(), 2);
            control.role = 'admin';

            // 6. The investigation cannot be loaded: no count is guessed anywhere. Discuss still lists the papers.
            control.investigationStatus = 500;
            await page.goto(`${home}/overview`);
            await workspace.getByRole('alert').filter({ hasText: 'Could not load investigation' }).first().waitFor();
            assert.equal(await page.locator('[data-grounding]').count(), 0);
            assert.equal(await reading.count(), 0);
            assert.equal(await note.count(), 0);
            await discuss();
            assert.equal(await discussReading.locator('[data-papers-to-read="all"]').getByRole('button').count(), 2);
            assert.equal(await page.locator('[data-grounding]').count(), 0);
            assert.equal(await main.locator('[data-task-grounding]').count(), 0);
            control.investigationStatus = 200;

            // 7. The paper list arrives after the investigation: neither the note nor empty fields are shown until it is known which applies.
            control.papersDelay = 1500;
            await overview();
            assert.equal(await note.count(), 0, 'nothing is said about reading before the papers are known');
            assert.equal(await answer.count(), 0, 'and no field is shown that would then be taken away');
            await note.waitFor();
            assert.equal(await answer.count(), 0);
            control.papersDelay = 0;

            assert.deepEqual(writes, []);
            assert.deepEqual(errors, []);
            console.log(`${width}px: unread, position on request, focus across the reader, written position, per-claim sources, partial and archived, no papers, viewer, failed load, late papers passed`);
            await page.close();
        }
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
