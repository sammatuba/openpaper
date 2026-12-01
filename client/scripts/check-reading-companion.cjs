// The reading companion on a paper's Read page, on the production build with every API call intercepted.
// The guide and the check are fakes standing in for the model; the readings API keeps revisions as the server does.
const { chromium } = require(process.env.OPENPAPER_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.OPENPAPER_BROWSER_BASE || 'http://127.0.0.1:3011';

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ID = 'reading-companion', P1 = uuid(1);
const project = { id: ID, title: 'Scale and held-out accuracy', description: null, research_brief: null, num_papers: 1, num_conversations: 0 };
const papers = [{ id: P1, title: 'Scaling study', authors: ['A. Author'], abstract: 'We ask whether accuracy rises with scale.', status: 'read', created_at: '2026-11-08' }];
const LINE = 'Synthetic fixture PDF for the companion check.';
const emptyCase = { question: '', why_it_matters: '', landscape: '', coverage_limits: '', provisional_answer: '', unresolved_tension: '', reconciliation: '', discriminating_experiment: '', update_criteria: '' };
const investigation = () => ({ format: 'openpaper/investigation', version: 1, claims: [], findings: [], relations: [], manuscript: { title: '', sections: [] }, case: { ...emptyCase, question: 'Does held-out accuracy rise with scale?' } });
const KEYS = ['asks', 'did', 'observed', 'concludes', 'leaves_open', 'bears'];
const emptyRecord = () => ({ format: 'openpaper/reading', version: 1, answers: Object.fromEntries(KEYS.map(key => [key, { text: '', passages: [] }])) });
const backing = record => ({ answered: KEYS.filter(key => record.answers[key].text.trim()).length, passages: KEYS.reduce((sum, key) => sum + record.answers[key].passages.length, 0) });
const GUIDE = {
    format: 'openpaper/reading-guide', version: 1,
    questions: {
        asks: { prompt: 'Which accuracy question does the introduction set up?', where: 'Abstract and the last paragraph of Section 1, page 1' },
        // An empty question: the fixed one stands alone, with no pointer.
        did: { prompt: '', where: '' },
        observed: { prompt: 'What held-out accuracy do they report at the largest size, and where?', where: 'Table 2, page 6' },
        concludes: { prompt: 'Which claim in Section 6 rests on Table 2?', where: 'Section 6, page 8' },
        leaves_open: { prompt: 'Which tasks do they leave untested?', where: 'Limitations, page 9' },
        bears: { prompt: 'Does this bear on held-out accuracy in your question, or only on task T?', where: 'Section 6, page 8' },
    },
};
const WORDING = 'On task T, held-out accuracy rises from 62% to 91% across five sizes (Table 2); no significance test is reported.';
const CHECK = {
    quotes: [
        { quote: LINE, note: 'This is the line that reports the result.', located: { start_line: 1, end_line: 1, occurrences: 1, exact: true } },
        { quote: 'Accuracy doubles at every size.', note: 'The model offered this; it is not in the text.', located: null },
    ],
    not_settled: 'The passage gives the gain on one task only and does not say whether it is significant.',
    wording: WORDING,
    follow_up: 'Which row of Table 2 is the largest model?',
    extracted_text: true,
};
function fixturePdf() {
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    const content = `BT /F1 14 Tf 30 740 Td (${LINE}) Tj ET`;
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
    const shots = path.resolve(__dirname, '../../.meos/artifacts/reading-companion');
    fs.mkdirSync(shots, { recursive: true });
    try {
        for (const width of [1440, 390]) {
            const page = await browser.newPage({ viewport: { width, height: 1000 } });
            const errors = [], calls = [], checksSent = [];
            page.on('pageerror', error => errors.push(error.message));
            await page.addInitScript(() => { localStorage.setItem('project-artifacts-collapsed', 'true'); localStorage.setItem('project-rail-collapsed', 'true'); });
            const store = new Map();
            const control = { guide: null, guideFail: false, checkFail: false, stale: false, wording: '' };
            const summary = (paper, row) => ({ paper_id: paper, status: row ? row.status : 'not_started', revision: row ? row.revision : 0, ...(row ? backing(row.record) : { answered: 0, passages: 0 }), updated_at: null });
            await page.route(`${base}/synthetic-fixture.pdf`, route => route.fulfill({ status: 200, contentType: 'application/pdf', body: fixturePdf() }));
            await page.route('**/api/**', async route => {
                const request = route.request(), url = new URL(request.url()).pathname, method = request.method();
                const headers = { 'access-control-allow-origin': base, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': 'content-type,if-match', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,OPTIONS', 'access-control-expose-headers': 'ETag' };
                if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
                calls.push(`${method} ${url}`);
                let body = [], status = 200;
                if (url === '/api/auth/me') body = { success: true, user: { id: 'u', name: 'Researcher', email: 'local@example.org', is_active: true, is_blocked: false } };
                else if (url === '/api/subscription/usage') body = { limits: { knowledge_base_size: 100, paper_uploads: 100, chat_credits_weekly: 100, projects: 10 }, usage: { knowledge_base_size: 0, paper_uploads: 0, chat_credits_used: 0, projects: 1 } };
                else if (url === `/api/projects/${ID}`) body = { ...project, role: 'admin' };
                else if (url === `/api/projects/papers/${ID}`) body = { papers };
                else if (url.endsWith('/file-url')) body = { file_url: `${base}/synthetic-fixture.pdf` };
                else if (url === `/api/projects/${ID}/investigation`) { body = { document: investigation(), validation: { findings: {}, blocks: {} } }; headers.ETag = `"investigation:${ID}:1"`; }
                else if (url === `/api/projects/${ID}/readings`) body = { readings: [...store.entries()].map(([paper, row]) => summary(paper, row)) };
                else if (url === `/api/projects/${ID}/readings/${P1}/guide`) {
                    if (method === 'GET') {
                        if (control.guide) body = { guide: control.guide, stale: control.stale, model: 'fake', updated_at: null };
                        else { status = 404; body = { detail: 'No guide for this paper yet' }; }
                    } else if (control.guideFail) { status = 502; body = { detail: 'The guide could not be written just now. The six questions are unchanged; try again in a moment.' }; }
                    else { control.guide = GUIDE; body = { guide: GUIDE, stale: false, model: 'fake', updated_at: null }; }
                }
                else if (url === `/api/projects/${ID}/readings/${P1}/check`) {
                    checksSent.push(JSON.parse(request.postData()));
                    if (control.checkFail) { status = 502; body = { detail: 'The check could not be made just now. Your answer is unchanged; try again in a moment.' }; }
                    else body = { ...CHECK, wording: control.wording || CHECK.wording };
                }
                else if (url === `/api/projects/${ID}/readings/${P1}`) {
                    const row = store.get(P1);
                    if (method === 'GET') { body = { ...summary(P1, row), record: row ? row.record : emptyRecord() }; headers.ETag = `"reading:${ID}:${P1}:${row ? row.revision : 0}"`; }
                    else {
                        const current = `"reading:${ID}:${P1}:${row ? row.revision : 0}"`;
                        if (request.headers()['if-match'] !== current) { status = 412; body = { detail: 'Reading record changed' }; headers.ETag = current; }
                        else {
                            const sent = JSON.parse(request.postData());
                            const next = { status: sent.status, record: sent.record, revision: (row ? row.revision : 0) + 1 };
                            store.set(P1, next);
                            body = { ...summary(P1, next), record: next.record };
                            headers.ETag = `"reading:${ID}:${P1}:${next.revision}"`;
                        }
                    }
                }
                else if (url.endsWith('/locate')) body = { paper_id: P1, start_line: 1, end_line: 1, occurrences: 1, exact: true };
                else if (url === `/api/projects/artifacts/${ID}`) body = { artifacts: [] };
                else if (url === `/api/projects/tables/jobs/${ID}` || url === `/api/projects/charts/jobs/${ID}` || url === `/api/projects/papers/${ID}/pending-jobs`) body = { jobs: [] };
                else if (url === `/api/projects/invitations/${ID}/`) body = { invitations: [] };
                return route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => undefined);
            });

            const main = page.getByRole('main').last();
            const guide = main.locator(`[data-read-guide="${P1}"]`);
            const question = key => guide.locator(`[data-question="${key}"]`);
            const answer = key => question(key).locator('textarea').first();
            const bar = guide.locator('[data-guide-bar]');
            const saved = async () => { await guide.locator('[data-save-state="saved"]').waitFor({ timeout: 8000 }); };
            const companionCalls = () => calls.filter(call => /\/(guide|check)$/.test(call) && !call.startsWith('GET'));
            const noOverflow = async label => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${label}: no horizontal page overflow at ${width}`);

            // 1. Without a guide the page is slice 1's: six fixed questions, and nothing asks the model on load.
            await page.goto(`${base}/projects/${ID}/read/${P1}`);
            await bar.waitFor();
            assert.equal(await bar.getAttribute('data-guide-bar'), 'none');
            assert.equal(await guide.locator('[data-question]').count(), 6);
            assert.equal(await guide.locator('[data-guided-prompt]').count(), 0);
            assert.match(await question('observed').locator('label').innerText(), /What did they observe, in their own terms\?/);
            assert.deepEqual(companionCalls(), [], 'opening the page never asks the model');
            assert.equal(await guide.locator('[data-check]').count(), 0, 'no check offered under an answer not yet written');

            // 2. A guide that fails leaves the questions as they were and says so.
            control.guideFail = true;
            await bar.locator('[data-guide-write]').click();
            await bar.locator('[data-guide-error]').waitFor();
            assert.match(await bar.locator('[data-guide-error]').innerText(), /could not be written just now/);
            assert.equal(await guide.locator('[data-guided-prompt]').count(), 0);

            // 3. The guide asks each question of this paper and says where to read; an empty one falls back.
            control.guideFail = false;
            await bar.locator('[data-guide-write]').click();
            await guide.locator('[data-guided-prompt]').first().waitFor();
            assert.equal(await bar.getAttribute('data-guide-bar'), 'ready');
            assert.equal(await guide.locator('[data-guided-prompt]').count(), 5);
            const observedLabel = await question('observed').locator('label').innerText();
            assert.match(observedLabel, /3\. What held-out accuracy do they report at the largest size, and where\?/);
            assert.match(observedLabel, /What did they observe, in their own terms\?/, 'the fixed question stays under the guide\'s');
            assert.match(await question('observed').locator('[data-guide-where]').innerText(), /Where to read: Table 2, page 6/);
            assert.match(await question('did').locator('label').innerText(), /2\. What did they do\?/);
            assert.equal(await question('did').locator('[data-guide-where]').count(), 0);
            assert.equal(store.size, 0, 'a guide writes nothing into the reading record');

            // 4. A check of an answer: verified lines, a flagged quotation, what is not settled, a wording, a follow-up.
            const mine = 'Accuracy goes up a lot with scale.';
            await answer('observed').fill(mine);
            await saved();
            await question('observed').locator('[data-check]').click();
            const result = question('observed').locator('[data-check-result]');
            await result.waitFor();
            assert.equal(await result.getAttribute('data-check-result'), 'current');
            assert.deepEqual(checksSent.at(-1), { question: 'observed', text: mine, passages: [] });
            assert.match(await result.locator('[data-check-quote="located"]').innerText(), /Lines 1–1 of the extracted text/);
            assert.match(await result.locator('[data-check-quote="not-located"]').innerText(), /Not found in the extracted text; check it in the paper/);
            assert.equal(await result.locator('[data-check-quote="not-located"] [data-attach-quote]').count(), 0, 'an unverified quotation cannot be attached');
            assert.match(await result.locator('[data-not-settled]').innerText(), /does not say whether it is significant/);
            assert.equal((await result.locator('[data-follow-up]').innerText()).trim(), 'Which row of Table 2 is the largest model?');
            assert.equal(await answer('observed').inputValue(), mine, 'a check never changes the answer by itself');
            assert.doesNotMatch(await result.innerText(), /\b(score|grade|level|correct|well done)\b/i);
            await noOverflow('Check');
            await result.scrollIntoViewIfNeeded();
            await page.screenshot({ path: path.join(shots, `check-${width}.png`) });

            // 5. A located quotation attaches as a passage with its lines; the check then reads as about an earlier answer.
            await result.locator('[data-check-quote="located"] [data-attach-quote]').click();
            await question('observed').locator('[data-passage] [data-located="yes"]').waitFor();
            await saved();
            assert.deepEqual(store.get(P1).record.answers.observed.passages, [{ quote: LINE, page: null, start_line: 1, end_line: 1, exact: true, occurrences: 1 }]);
            assert.equal(await result.getAttribute('data-check-result'), 'earlier');
            assert.equal(await result.locator('[data-attach-quote]').count(), 0, 'attached once');

            // 6. The wording enters the answer only on a press, and Undo puts the reader's text back.
            await result.locator('[data-use-wording]').click();
            assert.equal(await answer('observed').inputValue(), WORDING);
            await saved();
            assert.equal(store.get(P1).record.answers.observed.text, WORDING);
            await question('observed').locator('[data-undo-wording]').click();
            assert.equal(await answer('observed').inputValue(), mine);
            await saved();
            assert.equal(store.get(P1).record.answers.observed.text, mine);
            // A second wording over the first: Undo still goes back to what the reader wrote.
            await result.locator('[data-use-wording]').click();
            control.wording = 'A second wording.';
            await question('observed').locator('[data-check]').click();
            await result.locator('[data-wording]').filter({ hasText: 'A second wording.' }).waitFor();
            await result.locator('[data-use-wording]').click();
            assert.equal(await answer('observed').inputValue(), 'A second wording.');
            await question('observed').locator('[data-undo-wording]').click();
            assert.equal(await answer('observed').inputValue(), mine, 'undo returns the reader\'s own text, not the first wording');
            control.wording = '';
            await question('observed').locator('[data-check]').click();
            await result.locator('[data-wording]').filter({ hasText: WORDING }).waitFor();
            // Edited after using it: Undo is gone, so it cannot discard the edit.
            await result.locator('[data-use-wording]').click();
            await answer('observed').fill(WORDING + ' Only task T.');
            assert.equal(await question('observed').locator('[data-undo-wording]').count(), 0);
            await saved();

            // A double click sends one check, not two.
            const before = checksSent.length;
            await question('observed').locator('[data-check]').dblclick();
            await result.waitFor();
            await question('observed').locator('[data-check]').filter({ hasText: 'Check again' }).waitFor();
            assert.equal(checksSent.length - before, 1, 'one check for a double click');

            // 7. A check that fails says so and leaves the last one and the answer in place.
            control.checkFail = true;
            await question('observed').locator('[data-check]').click();
            await question('observed').locator('[data-check-error]').waitFor();
            assert.match(await question('observed').locator('[data-check-error]').innerText(), /could not be made just now/);
            assert.equal(await result.count(), 1);
            assert.equal(await answer('observed').inputValue(), WORDING + ' Only task T.');
            control.checkFail = false;

            // 8. Come back after the research question changed: the guide is kept, and says it was written for the earlier one.
            control.stale = true;
            await page.reload();
            await guide.locator('[data-guide-stale]').waitFor();
            assert.equal(await bar.getAttribute('data-guide-bar'), 'stale');
            assert.equal(await guide.locator('[data-guided-prompt]').count(), 5);
            assert.equal(await question('observed').locator('[data-check-result]').count(), 0, 'a check is not stored');
            assert.equal(await answer('observed').inputValue(), WORDING + ' Only task T.');
            assert.match(await bar.locator('[data-guide-write]').innerText(), /Rewrite the guide/);
            await noOverflow('Stale guide');
            await page.screenshot({ path: path.join(shots, `guide-${width}.png`) });

            assert.deepEqual(errors, [], `no page errors at ${width}`);
            await page.close();
            console.log(`reading companion browser check: ${width} ok`);
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exit(1); });
