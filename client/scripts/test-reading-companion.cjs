// The reading companion's rules on the client: when a check is about an earlier answer, and how
// a wording or a quotation enters the record (only through these, on the reader's press).
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
require.extensions['.ts'] = (m, filename) => m._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
const { emptyRecord, PASSAGES_MAX } = require(path.resolve(__dirname, '../src/lib/reading.ts'));
const { answerFingerprint, checkIsCurrent, guidePrompt, applyWording, attachQuote, isServedGuide, isCheck } = require(path.resolve(__dirname, '../src/lib/reading-companion.ts'));

const check = { quotes: [], not_settled: '', wording: '', follow_up: null, extracted_text: true };

// A check stays current through spacing changes, and not through a changed word or passage.
{
    const answer = { text: 'Scale  helps.', passages: [{ quote: 'We observe', page: 1 }] };
    const shown = { check, madeFor: answerFingerprint(answer) };
    assert.equal(checkIsCurrent(shown, { ...answer, text: ' Scale helps. ' }), true);
    assert.equal(checkIsCurrent(shown, { ...answer, text: 'Scale hurts.' }), false);
    assert.equal(checkIsCurrent(shown, { ...answer, passages: [] }), false);
    assert.equal(checkIsCurrent(shown, { ...answer, passages: [...answer.passages, { quote: 'More' }] }), false);
}

// The guide's version of a question, or none when it is empty or missing.
{
    const guide = { format: 'openpaper/reading-guide', version: 1, questions: { asks: { prompt: 'Which benchmark?', where: 'p. 1' }, did: { prompt: ' ', where: 'x' } } };
    assert.deepEqual(guidePrompt(guide, 'asks'), { prompt: 'Which benchmark?', where: 'p. 1' });
    assert.equal(guidePrompt(guide, 'did'), null);
    assert.equal(guidePrompt(guide, 'bears'), null);
    assert.equal(guidePrompt(null, 'asks'), null);
}

// Using a wording replaces that answer's text and nothing else.
{
    const record = emptyRecord();
    record.answers.observed = { text: 'Mine.', passages: [{ quote: 'q' }] };
    record.answers.asks.text = 'Other.';
    const next = applyWording(record, 'observed', 'Their wording.');
    assert.equal(next.answers.observed.text, 'Their wording.');
    assert.deepEqual(next.answers.observed.passages, [{ quote: 'q' }]);
    assert.equal(next.answers.asks.text, 'Other.');
    assert.equal(record.answers.observed.text, 'Mine.', 'the record it was given is not changed');
}

// A located quotation attaches with its lines; an unlocated, repeated or surplus one does not.
{
    const record = emptyRecord();
    const located = { quote: 'a large effect of scale', note: '', located: { start_line: 2, end_line: 3, occurrences: 1, exact: true } };
    const next = attachQuote(record, 'observed', located);
    assert.deepEqual(next.answers.observed.passages, [{ quote: 'a large effect of scale', page: null, start_line: 2, end_line: 3, exact: true, occurrences: 1 }]);
    assert.equal(attachQuote(next, 'observed', { ...located, quote: 'a  large effect of scale ' }), null, 'already attached');
    assert.equal(attachQuote(record, 'observed', { ...located, located: null }), null, 'never attached with lines it does not have');
    const full = emptyRecord();
    full.answers.observed.passages = Array.from({ length: PASSAGES_MAX }, (_, n) => ({ quote: `q${n}` }));
    assert.equal(attachQuote(full, 'observed', located), null);
}

// A body that is not a guide or a check is not taken for one (a proxy page, an old server).
{
    const guide = { format: 'openpaper/reading-guide', version: 1, questions: {} };
    assert.equal(isServedGuide({ guide, stale: false, model: null, updated_at: null }), true);
    for (const bad of [null, [], {}, { guide: { ...guide, format: 'other' } }, { guide: { ...guide, version: 2 } }]) assert.equal(isServedGuide(bad), false);
    // A question that is not a prompt and a pointer would break the page; the whole guide is refused.
    assert.equal(isServedGuide({ guide: { ...guide, questions: { asks: { prompt: 3, where: '' } } } }), false);
    assert.equal(isServedGuide({ guide: { ...guide, questions: { asks: null } } }), false);
    assert.equal(guidePrompt({ ...guide, questions: { asks: { prompt: 7 } } }, 'asks'), null);
    assert.equal(isCheck(check), true);
    for (const bad of [null, [], { quotes: 'x', not_settled: '', wording: '' }, { quotes: [] }]) assert.equal(isCheck(bad), false);
}

console.log('reading companion: ok');
