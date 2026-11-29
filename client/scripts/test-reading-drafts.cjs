// The draft store that keeps a reader's answers until the server has them: accounts, late reads,
// a paper that left and came back, exercised on the real TS modules with a scripted fetch.
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
require.extensions['.ts'] = (m, filename) => m._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
// The store registers its page-wide guards only in a browser.
global.window = { addEventListener() {} };

const calls = [];
let respond = null;
global.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method || 'GET', body: options.body, ifMatch: options.headers?.['If-Match'] });
    return respond(url, options);
};
const ok = (body, tag) => ({ ok: true, status: 200, json: async () => body, headers: { get: () => tag } });
const fail = status => ({ ok: false, status, json: async () => ({}), headers: { get: () => null } });
const later = () => { let release; const gate = new Promise(resolve => { release = resolve; }); return { gate, release }; };
const tick = () => new Promise(resolve => setTimeout(resolve, 5));

const drafts = require(path.resolve(__dirname, '../src/lib/reading-drafts.ts'));
const { forgetInvestigations } = require(path.resolve(__dirname, '../src/lib/investigation-snapshot.ts'));
const { emptyRecord } = require(path.resolve(__dirname, '../src/lib/reading.ts'));
const withAsks = text => { const record = emptyRecord(); record.answers.asks.text = text; return record; };
const reading = (revision, text = '') => ({ paper_id: 'p', status: 'reading', revision, answered: text ? 1 : 0, passages: 0, updated_at: null, record: withAsks(text) });
const tag = revision => `"reading:proj:p:${revision}"`;
const loaded = (revision, text = '') => ({ record: withAsks(text), status: 'reading', tag: tag(revision), revision });
const edit = (key, text) => drafts.editDraft(key, { record: () => withAsks(text) }, 0);

(async () => {
    // 1. Another account on this tab: reader A's unsaved answer is never shown to or saved as reader B.
    {
        const key = drafts.draftKey('proj', 'p1');
        respond = () => fail(500);
        drafts.openDraft(key, '/api/projects/proj/readings/p1', loaded(1), () => undefined);
        edit(key, 'A private answer');
        await tick(); await tick();
        assert.equal(drafts.readDraft(key).state.kind, 'failed');
        forgetInvestigations();
        assert.equal(drafts.readDraft(key), undefined, 'the draft goes with the session');
        assert.equal(drafts.anyUnsaved(), false);
        calls.length = 0;
        respond = () => ok(reading(2, 'B'), tag(2));
        const b = drafts.openDraft(key, '/api/projects/proj/readings/p1', loaded(1), () => undefined);
        assert.equal(b.record.answers.asks.text, '', 'reader B sees their own record');
        await tick();
        assert.ok(!calls.some(call => call.body && call.body.includes('A private answer')), 'nothing of A is sent under B');
    }

    // 2. A save in flight when the account changes: its answer lands nowhere.
    {
        const key = drafts.draftKey('proj', 'p2');
        const { gate, release } = later();
        let saved = 0;
        respond = async () => { await gate; return ok(reading(2, 'A'), tag(2)); };
        drafts.openDraft(key, '/api/projects/proj/readings/p2', loaded(1), () => { saved++; });
        edit(key, 'A');
        await tick();
        forgetInvestigations();
        release();
        await tick(); await tick();
        assert.equal(saved, 0, 'a late answer is not remembered for the next reader');
        assert.equal(drafts.readDraft(key), undefined);
    }

    // 3. A read that arrives after a save has been acknowledged does not roll the draft back.
    {
        const key = drafts.draftKey('proj', 'p3');
        respond = () => ok(reading(2, 'Saved answer'), tag(2));
        drafts.openDraft(key, '/api/projects/proj/readings/p3', loaded(1), () => undefined);
        edit(key, 'Saved answer');
        await tick(); await tick();
        assert.equal(drafts.readDraft(key).state.kind, 'saved');
        const after = drafts.openDraft(key, '/api/projects/proj/readings/p3', loaded(1, ''), () => undefined);
        assert.equal(after.record.answers.asks.text, 'Saved answer');
        assert.equal(after.revision, 2);
        calls.length = 0;
        edit(key, 'Next answer');
        await tick(); await tick();
        assert.equal(calls[0].ifMatch, tag(2), 'the next save carries the tag of the acknowledged save');
    }

    // 4. A paper that left the project and came back: an unchanged record is saved again; a changed one is a conflict.
    {
        const key = drafts.draftKey('proj', 'p4');
        respond = () => fail(404);
        drafts.openDraft(key, '/api/projects/proj/readings/p4', loaded(3), () => undefined);
        edit(key, 'Typed while it was removed');
        await tick(); await tick();
        assert.equal(drafts.readDraft(key).state.kind, 'gone');
        respond = () => ok(reading(4, 'Typed while it was removed'), tag(4));
        const back = drafts.openDraft(key, '/api/projects/proj/readings/p4', loaded(3), () => undefined);
        assert.equal(back.record.answers.asks.text, 'Typed while it was removed');
        await tick(); await tick();
        assert.equal(drafts.readDraft(key).state.kind, 'saved');
        assert.equal(drafts.unsaved(drafts.readDraft(key)), false);

        const changed = drafts.draftKey('proj', 'p5');
        respond = () => fail(404);
        drafts.openDraft(changed, '/api/projects/proj/readings/p5', loaded(3), () => undefined);
        edit(changed, 'Mine');
        await tick(); await tick();
        const conflict = drafts.openDraft(changed, '/api/projects/proj/readings/p5', loaded(5, 'Theirs'), () => undefined);
        assert.equal(conflict.state.kind, 'conflict');
        assert.equal(conflict.record.answers.asks.text, 'Mine', 'the typed answer is kept for the reader to decide');
    }

    // 5. "Load the newer copy" replaces the draft only with a copy in hand.
    {
        const key = drafts.draftKey('proj', 'p6');
        respond = () => fail(412);
        drafts.openDraft(key, '/api/projects/proj/readings/p6', loaded(1), () => undefined);
        edit(key, 'Typed');
        await tick(); await tick();
        assert.equal(drafts.readDraft(key).state.kind, 'conflict');
        const replaced = drafts.openDraft(key, '/api/projects/proj/readings/p6', loaded(2, 'Newer'), () => undefined, true);
        assert.equal(replaced.record.answers.asks.text, 'Newer');
        assert.equal(replaced.state.kind, 'idle');
        assert.equal(drafts.unsaved(replaced), false);
    }

    console.log('reading drafts: account switch, late save, late read, removed and re-added paper, newer copy passed');
})().catch(error => { console.error(error); process.exit(1); });
