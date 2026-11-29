// A reader's record of a paper: validation, what backs "read", the reading line, and the finding it makes.
const ts = require('typescript');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
require.extensions['.ts'] = (m, filename) => m._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, filename);
const reading = require(path.resolve(__dirname, '../src/lib/reading.ts'));
const { emptyRecord, normaliseRecord, recordProblem, backing, statusLabel, readingLine, readCount, findingFromRecord, canCapture, QUESTION_KEYS } = reading;

// Six fixed questions, in order; an empty record is valid and backs nothing.
{
    assert.deepEqual([...QUESTION_KEYS], ['asks', 'did', 'observed', 'concludes', 'leaves_open', 'bears']);
    const record = emptyRecord();
    assert.equal(recordProblem(record), null);
    assert.deepEqual(backing(record), { answered: 0, passages: 0 });
    assert.equal(canCapture(record), false);
}

// A stored record missing answers is filled in to six.
{
    const record = normaliseRecord({ answers: { asks: { text: 'Whether X.', passages: [{ quote: 'q', page: 2 }] } } });
    assert.equal(record.answers.asks.text, 'Whether X.');
    assert.deepEqual(record.answers.bears, { text: '', passages: [] });
    assert.deepEqual(normaliseRecord(null), emptyRecord());
}

// Bounds are refused with a reason that names the question; nothing is trimmed.
{
    const long = emptyRecord();
    long.answers.did.text = 'x'.repeat(4001);
    assert.match(recordProblem(long), /What did they do\?.*4,000 characters/);
    const many = emptyRecord();
    many.answers.observed.passages = Array.from({ length: 7 }, () => ({ quote: 'q' }));
    assert.match(recordProblem(many), /at most 6 passages/);
    const quote = emptyRecord();
    quote.answers.asks.passages = [{ quote: 'q'.repeat(2001) }];
    assert.match(recordProblem(quote), /2,000 characters/);
    const heavy = emptyRecord();
    for (const key of QUESTION_KEYS) heavy.answers[key] = { text: 'é'.repeat(4000), passages: [{ quote: 'é'.repeat(2000) }, { quote: 'é'.repeat(2000) }] };
    assert.match(recordProblem(heavy), /64 KB/);
    assert.equal(long.answers.did.text.length, 4001, 'never repaired');
}

// What backs a declaration: answers with text, every passage.
{
    const record = emptyRecord();
    record.answers.asks.text = 'Whether scale helps.';
    record.answers.did.text = '   ';
    record.answers.did.passages = [{ quote: 'We trained', page: 3 }];
    record.answers.observed.text = 'Accuracy rose to 91%.';
    assert.deepEqual(backing(record), { answered: 2, passages: 1 });
    assert.equal(canCapture(record), false, 'question 3 needs its passage');
    record.answers.observed.passages = [{ quote: 'reaching 91%', page: 4 }];
    assert.equal(canCapture(record), true);
}

// The list and the line say "read" only for what the reader marked read, of papers now in the project.
{
    assert.equal(statusLabel(undefined), 'Not started');
    assert.equal(statusLabel({ status: 'reading', answered: 2 }), 'Reading · 2 of 6 answered');
    assert.equal(statusLabel({ status: 'read', answered: 1 }), 'Read · 1 of 6 answered');
    const readings = [{ paper_id: 'p1', status: 'read' }, { paper_id: 'p2', status: 'reading' }, { paper_id: 'gone', status: 'read' }];
    assert.equal(readingLine(readings, ['p1', 'p2', 'p3']), 'Read 1 of 3 papers');
    assert.equal(readingLine([], ['p1']), 'Read 0 of 1 paper');
    assert.equal(readingLine(readings, []), 'No papers in this project yet');
    assert.equal(readCount(readings, ['p1', 'p2']), 1);
}

// Question 3 makes one finding; questions 2, 4, 5 and 6 fill its other fields; question 1 is not carried.
{
    const record = emptyRecord();
    record.answers.asks.text = 'Their question';
    record.answers.did.text = ' Fine-tuned a 7B model on task T. ';
    record.answers.observed.text = 'Accuracy rose from 62% to 91% with scale on the held-out set, across three seeds and two tasks.';
    record.answers.observed.passages = [{ quote: 'reaching 91%', page: 4, start_line: 10, end_line: 11 }];
    record.answers.concludes.text = 'Scale causes it; the result carries it only for T.';
    record.answers.leaves_open.text = 'One task family.';
    record.answers.bears.text = 'Nothing yet.';
    const located = { start_line: 10, end_line: 11, text: 'reaching 91% on\nthe held-out set', source_sha256: 'a'.repeat(64), quote_sha256: 'b'.repeat(64) };
    const anchored = findingFromRecord(record, 'p1', 'Paper One', 'f1', located);
    assert.deepEqual(anchored.source, { kind: 'anchored', paper_id: 'p1', start_line: 10, end_line: 11, quote: located.text, source_sha256: located.source_sha256, quote_sha256: located.quote_sha256 });
    assert.equal(anchored.setup.other, 'Fine-tuned a 7B model on task T.');
    assert.equal(anchored.observed_result, record.answers.observed.text);
    assert.equal(anchored.author_interpretation, 'Scale causes it; the result carries it only for T.');
    assert.equal(anchored.limitations, 'One task family.');
    assert.equal(anchored.our_interpretation, 'Nothing yet.');
    assert.equal(anchored.label.split(' ').length, 12);
    assert.ok(!JSON.stringify(anchored).includes('Their question'));
    assert.equal(anchored.archived, false);

    const unbound = findingFromRecord(record, 'p1', 'Paper One', 'f2', null);
    assert.equal(unbound.source.kind, 'unbound');
    assert.equal(unbound.source.origin_locator, 'p1');
    assert.match(unbound.source.notes, /Paper One.*page 4.*not located.*reaching 91%/);

    // The finding passes the investigation's own validation.
    const { validateInvestigation, emptyInvestigation } = require(path.resolve(__dirname, '../src/lib/investigation.ts'));
    const doc = emptyInvestigation();
    doc.findings = [{ ...anchored, id: '7d0c3e4a-1b2c-4d5e-8f90-123456789abc' }, { ...unbound, id: '7d0c3e4a-1b2c-4d5e-8f90-123456789abd' }];
    doc.findings[0].source.paper_id = '7d0c3e4a-1b2c-4d5e-8f90-123456789abe';
    validateInvestigation(doc);
}

// Capture anchors only when the lines read now hold the whole quotation, word boundaries kept.
{
    const { quoteInSource } = reading;
    const source = 'We find that accuracy rises with scale,\nreaching 91% on the held-out set.\nThe model was trained on a large experi-\nmental corpus with the ﬁne-tuning recipe.';
    assert.equal(quoteInSource('accuracy rises with scale, reaching 91%', source), true, 'across a line break');
    assert.equal(quoteInSource('a large experimental corpus', source), true, 'a word hyphenated across lines');
    assert.equal(quoteInSource('a large experi- mental corpus', source), true, 'as a PDF viewer copies it');
    assert.equal(quoteInSource('the fine-tuning recipe', source), true, 'a ligature');
    assert.equal(quoteInSource('Accuracy improved.', 'The control group received no treatment.'), false, 'other text at the stored lines');
    assert.equal(quoteInSource('no table', 'The result was notable.'), false, 'erased word boundaries do not match');
    assert.equal(quoteInSource('reaching 91% on the held-out set. And more after it', source), false, 'the whole quotation, not a prefix');
    assert.equal(quoteInSource('   ', source), false);
    assert.equal(quoteInSource('significant change', 'There was an insignificant change in the score.'), false, 'not from inside a word');
    assert.equal(quoteInSource('an insignificant chan', 'There was an insignificant change in the score.'), false, 'nor ending inside one');
    assert.equal(quoteInSource('significant change', 'An insignificant change. Then a significant change.'), true, 'a later whole-word occurrence counts');
    assert.equal(quoteInSource('significant change', 'There was a non-significant change.'), false, 'a hyphen joins one word');
    assert.equal(quoteInSource('significant change', 'There was an in-\nsignificant change in the score.'), false, 'nor across a line break');
    assert.equal(quoteInSource('significant change', 'A significant change-\nable result.'), false, 'nor ending in one broken across lines');
}

console.log('reading: ok');
