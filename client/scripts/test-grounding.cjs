// What the project's findings say about how much has been read, exercised on the real TS module.
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
require.extensions['.ts'] = (m, filename) => m._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
const { grounding, uncaptured, claimPapers, groundingLine, claimLine } = require(path.resolve(__dirname, '../src/lib/grounding.ts'));

const empty = () => ({ format: 'openpaper/investigation', version: 1, case: { question: '', why_it_matters: '', landscape: '', coverage_limits: '', provisional_answer: '', unresolved_tension: '', reconciliation: '', discriminating_experiment: '', update_criteria: '' }, claims: [], findings: [], relations: [], manuscript: { title: '', sections: [] } });
const finding = (id, source, archived = false) => ({ id, label: id, observed_result: '', author_interpretation: '', our_interpretation: '', setup: { model: '', task: '', training: '', intervention: '', evaluation: '', other: '' }, limitations: '', source, archived });
const anchored = paper => ({ kind: 'anchored', paper_id: paper, start_line: 1, end_line: 2, quote: 'q', source_sha256: 'a'.repeat(64), quote_sha256: 'b'.repeat(64) });
const relation = (id, claim_id, finding_id, kind = 'supports') => ({ id, claim_id, finding_id, relation: kind, rationale: '' });
const papers = ['p1', 'p2', 'p3'].map(id => ({ id, title: id.toUpperCase() }));

// No papers, and papers with nothing captured.
{
    const none = grounding(empty(), []);
    assert.deepEqual([none.papers, none.drawn, none.perPaper.size], [0, 0, 0]);
    assert.equal(groundingLine(none), 'No papers in this project yet');
    const untouched = grounding(empty(), papers);
    assert.deepEqual([untouched.papers, untouched.drawn], [3, 0]);
    assert.equal(groundingLine(untouched), 'No findings captured from the 3 papers yet');
    assert.equal(groundingLine(grounding(empty(), papers.slice(0, 1))), 'No findings captured from the paper yet');
    assert.deepEqual(uncaptured(untouched, papers).map(paper => paper.id), ['p1', 'p2', 'p3']);
}

const doc = empty();
doc.claims = [
    { id: 'c1', statement: 'One', reasoning: '', caveats: '', archived: false },
    { id: 'c2', statement: 'Two', reasoning: '', caveats: '', archived: false },
    { id: 'c3', statement: 'Three', reasoning: '', caveats: '', archived: false },
];
doc.findings = [
    finding('f1', anchored('p1')),
    finding('f2', anchored('p1')),
    finding('f3', anchored('p3'), true),                            // archived: not shown, so it does not count
    finding('f4', { kind: 'unbound', notes: 'pending' }),           // no passage
    finding('f5', { kind: 'redacted', paper_id: 'p2' }),            // names a paper, gives no passage
    finding('f6', anchored('gone')),                                // a paper no longer in the project
    finding('f7', anchored('p2')),
];
doc.relations = [
    relation('r1', 'c1', 'f1'), relation('r2', 'c1', 'f2', 'qualifies'), relation('r3', 'c1', 'f7', 'challenges'),
    relation('r4', 'c2', 'f3'), relation('r5', 'c2', 'f4'), relation('r6', 'c2', 'f5'), relation('r7', 'c2', 'f6'),
];

{
    const ground = grounding(doc, papers);
    assert.deepEqual([ground.papers, ground.drawn], [3, 2]);
    assert.deepEqual([...ground.perPaper].sort(), [['p1', 2], ['p2', 1]]);
    assert.equal(groundingLine(ground), 'Findings captured from 2 of 3 papers');
    assert.deepEqual(uncaptured(ground, papers).map(paper => paper.id), ['p3'], 'an archived finding does not make its paper captured');
    assert.equal(uncaptured(ground, papers)[0], papers[2], 'the project\'s own paper objects come back, in its order');

    // Per claim: distinct papers behind its linked findings.
    assert.equal(claimPapers(doc, 'c1', papers), 2, 'two findings from one paper and one from another');
    assert.equal(claimPapers(doc, 'c2', papers), 0, 'archived, unbound, redacted and removed sources give a claim no paper');
    assert.equal(claimPapers(doc, 'c3', papers), 0, 'a claim with nothing linked');
    assert.equal(claimPapers(doc, 'missing', papers), 0);
    assert.equal(claimLine(2, ground), 'from 2 of 3 papers');
    assert.equal(claimLine(0, ground), 'from no paper in this project');
}

// Every paper captured from; one paper; a paper listed twice is one paper.
{
    const all = structuredClone(doc);
    all.findings.push(finding('f8', anchored('p3')));
    const ground = grounding(all, papers);
    assert.deepEqual([ground.papers, ground.drawn], [3, 3]);
    assert.equal(groundingLine(ground), 'Findings captured from 3 of 3 papers');
    assert.deepEqual(uncaptured(ground, papers), []);
    const one = grounding(all, [papers[0]]);
    assert.equal(groundingLine(one), 'Findings captured from 1 of 1 paper');
    assert.equal(claimLine(1, one), 'from 1 of 1 paper');
    assert.equal(grounding(all, [papers[0], papers[0]]).papers, 1);
}

// Removing the paper a finding came from takes it out of the count.
{
    const ground = grounding(doc, papers.filter(paper => paper.id !== 'p1'));
    assert.deepEqual([ground.papers, ground.drawn], [2, 1]);
    assert.equal(claimPapers(doc, 'c1', papers.filter(paper => paper.id !== 'p1')), 1);
}

console.log('grounding: counts, per-claim sources and wording passed');
