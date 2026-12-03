import { z } from 'zod';
import type { Finding, Source } from './investigation';

// A reader's record of one paper in a project: six fixed questions, each answered
// in their own words with the passages the answer rests on. Mirrors
// server/app/schemas/reading.py; out-of-bounds input is refused, never repaired.

export const QUESTION_KEYS = ['asks', 'did', 'observed', 'concludes', 'leaves_open', 'bears'] as const;
export type QuestionKey = typeof QUESTION_KEYS[number];

export const QUESTIONS: Record<QuestionKey, { question: string; hint: string }> = {
    asks: { question: 'What question is this paper answering?', hint: 'Theirs, not ours. Look at the abstract and the end of the introduction.' },
    did: { question: 'What did they do?', hint: 'Model, task, data, comparison.' },
    observed: { question: 'What did they observe, in their own terms?', hint: 'The number, table or figure.' },
    concludes: { question: 'What do the authors conclude, and does the result carry it?', hint: 'Their claim, then whether the observation is enough for it.' },
    leaves_open: { question: 'What does it leave open?', hint: 'Limits they state, and ones they do not.' },
    bears: { question: 'What does it mean for our question?', hint: '“Nothing” is a valid answer.' },
};

export const TEXT_MAX = 4000;
export const QUOTE_MAX = 2000;
export const PASSAGES_MAX = 6;
export const RECORD_BYTES = 64000;

const passageSchema = z.strictObject({
    quote: z.string().min(1).max(QUOTE_MAX),
    page: z.number().int().min(1).max(100000).nullable().optional(),
    start_line: z.number().int().positive().nullable().optional(),
    end_line: z.number().int().positive().nullable().optional(),
    exact: z.boolean().nullable().optional(),
    occurrences: z.number().int().min(1).max(100000).nullable().optional(),
});
const answerSchema = z.strictObject({ text: z.string().max(TEXT_MAX), passages: z.array(passageSchema).max(PASSAGES_MAX) });
const recordSchema = z.strictObject({
    format: z.literal('openpaper/reading'),
    version: z.literal(1),
    answers: z.strictObject(Object.fromEntries(QUESTION_KEYS.map(key => [key, answerSchema])) as Record<QuestionKey, typeof answerSchema>),
});

/** `exact` false: the lines were found only with spacing ignored. `occurrences`: matches in the text; the first is used. */
export type Passage = { quote: string; page?: number | null; start_line?: number | null; end_line?: number | null; exact?: boolean | null; occurrences?: number | null };
export type Answer = { text: string; passages: Passage[] };
export type ReadingRecord = { format: 'openpaper/reading'; version: 1; answers: Record<QuestionKey, Answer> };
export type ReadingStatus = 'not_started' | 'reading' | 'read';
export type ReadingSummary = { paper_id: string; status: ReadingStatus; revision: number; answered: number; passages: number; updated_at: string | null };
export type Reading = ReadingSummary & { record: ReadingRecord };

export function emptyRecord(): ReadingRecord {
    return {
        format: 'openpaper/reading',
        version: 1,
        answers: Object.fromEntries(QUESTION_KEYS.map(key => [key, { text: '', passages: [] }])) as unknown as Record<QuestionKey, Answer>,
    };
}

/** Fills in answers a stored record leaves out, so the page can always show six. */
export function normaliseRecord(value: unknown): ReadingRecord {
    const record = emptyRecord();
    const answers = (value as { answers?: Record<string, Partial<Answer>> } | null)?.answers ?? {};
    for (const key of QUESTION_KEYS) {
        const answer = answers[key];
        if (answer) record.answers[key] = { text: answer.text ?? '', passages: Array.isArray(answer.passages) ? answer.passages : [] };
    }
    return record;
}

/** Why a record cannot be saved as it stands, or null. */
export function recordProblem(record: ReadingRecord): string | null {
    const parsed = recordSchema.safeParse(record);
    if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const key = issue.path[1] as QuestionKey | undefined;
        const where = key && QUESTIONS[key] ? `“${QUESTIONS[key].question}”` : 'This record';
        if (issue.path.includes('text')) return `${where}: an answer is at most ${TEXT_MAX.toLocaleString()} characters.`;
        if (issue.path.includes('quote')) return `${where}: a passage is at most ${QUOTE_MAX.toLocaleString()} characters.`;
        if (issue.path[2] === 'passages') return `${where}: at most ${PASSAGES_MAX} passages an answer.`;
        return `${where} cannot be saved: ${issue.message}`;
    }
    if (new TextEncoder().encode(JSON.stringify(record)).length > RECORD_BYTES) return 'This record is over 64 KB; shorten an answer or a passage.';
    return null;
}

export function backing(record: ReadingRecord): { answered: number; passages: number } {
    let answered = 0, passages = 0;
    for (const key of QUESTION_KEYS) {
        if (record.answers[key].text.trim()) answered++;
        passages += record.answers[key].passages.length;
    }
    return { answered, passages };
}

export function statusLabel(summary: Pick<ReadingSummary, 'status' | 'answered'> | undefined): string {
    if (!summary || summary.status === 'not_started') return 'Not started';
    const answered = `${summary.answered} of 6 answered`;
    return summary.status === 'read' ? `Read · ${answered}` : `Reading · ${answered}`;
}

/** "Read 2 of 9 papers": only papers now in the project count. */
export function readingLine(readings: readonly Pick<ReadingSummary, 'paper_id' | 'status'>[], paperIds: readonly string[]): string {
    if (!paperIds.length) return 'No papers in this project yet';
    const ids = new Set(paperIds);
    const read = readings.filter(reading => reading.status === 'read' && ids.has(reading.paper_id)).length;
    return `Read ${read} of ${paperIds.length} ${paperIds.length === 1 ? 'paper' : 'papers'}`;
}

export function readCount(readings: readonly Pick<ReadingSummary, 'paper_id' | 'status'>[], paperIds: readonly string[]): number {
    const ids = new Set(paperIds);
    return readings.filter(reading => reading.status === 'read' && ids.has(reading.paper_id)).length;
}

const TYPOGRAPHY: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '−': '-', '­': '' };

/** Text folded as the server's locator folds it, keeping word boundaries. */
export function foldForMatch(text: string): string {
    return text
        .normalize('NFKC')
        .replace(/[‘’“”–—−­]/g, char => TYPOGRAPHY[char])
        .replace(/([A-Za-z])-[ \t]*\n\s*([a-z])/g, '$1$2')
        .replace(/([A-Za-z])-\s+([a-z])/g, '$1$2')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

// A hyphen joins two parts of one word: "significant" is not a word of "non-significant".
const WORD = /[\p{L}\p{N}-]/u;

/**
 * Whether the whole quotation the reader attached occurs in source text as words: a match may not
 * start or end inside a word ("significant change" is not in "an insignificant change").
 */
export function quoteInSource(quote: string, source: string): boolean {
    const needle = foldForMatch(quote);
    if (!needle) return false;
    const text = foldForMatch(source);
    for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) {
        const startsInWord = WORD.test(needle[0]) && at > 0 && WORD.test(text[at - 1]);
        const end = at + needle.length;
        const endsInWord = WORD.test(needle[needle.length - 1]) && end < text.length && WORD.test(text[end]);
        if (!startsInWord && !endsInWord) return true;
    }
    return false;
}

export type LocatedSource ={ start_line: number; end_line: number; text: string; source_sha256: string; quote_sha256: string };

/**
 * The finding question 3 makes. With the passage's lines known and their text
 * fetched from the source endpoint, it is anchored exactly as Evidence anchors
 * one; otherwise it is unbound and carries the quotation for binding in Evidence.
 */
export function findingFromRecord(
    record: ReadingRecord,
    paperId: string,
    paperTitle: string,
    id: string,
    located: LocatedSource | null,
): Finding {
    const { answers } = record;
    const passage = answers.observed.passages[0];
    const label = answers.observed.text.trim().split(/\s+/).slice(0, 12).join(' ');
    let source: Source;
    if (located) {
        source = {
            kind: 'anchored', paper_id: paperId, start_line: located.start_line, end_line: located.end_line,
            quote: located.text, source_sha256: located.source_sha256, quote_sha256: located.quote_sha256,
        };
    } else {
        const where = passage?.page ? ` (page ${passage.page})` : '';
        // The note says what is known: lines that were found are kept, with why the finding is not anchored to them.
        const bar = passage ? anchorBar(passage) : null;
        const standing = !passage || bar === 'unlocated' ? 'not located in the extracted text'
            : `found at lines ${passage.start_line}–${passage.end_line} of the extracted text but not anchored there (${bar ? NOT_ANCHORED[bar] : 'those lines no longer hold it'})`;
        source = {
            kind: 'unbound',
            origin_locator: paperId,
            notes: passage
                ? `From reading “${paperTitle}”${where}, ${standing}: “${passage.quote}”`.slice(0, 20000)
                : `From reading “${paperTitle}”.`.slice(0, 20000),
        };
    }
    return {
        id,
        label: (label.length > 480 ? label.slice(0, 480) : label) || 'Finding from reading',
        observed_result: answers.observed.text.trim(),
        author_interpretation: answers.concludes.text.trim(),
        our_interpretation: answers.bears.text.trim(),
        setup: { model: '', task: '', training: '', intervention: '', evaluation: '', other: answers.did.text.trim() },
        limitations: answers.leaves_open.text.trim(),
        source,
        archived: false,
    };
}

export function canCapture(record: ReadingRecord): boolean {
    return Boolean(record.answers.observed.text.trim() && record.answers.observed.passages.length);
}

// The source endpoint serves at most this many lines; a longer passage cannot be anchored in one read.
export const SOURCE_LINES_MAX = 200;

export type AnchorBar = 'unlocated' | 'inexact' | 'repeated' | 'long';

/**
 * Why a passage cannot anchor a finding as it stands, or null when its lines can be read back and
 * checked. A quotation found more than once, or only with spacing ignored, is left for the reader to bind.
 */
export function anchorBar(passage: Passage): AnchorBar | null {
    if (!passage.start_line || !passage.end_line || passage.end_line < passage.start_line) return 'unlocated';
    if (passage.exact === false) return 'inexact';
    if ((passage.occurrences ?? 1) !== 1) return 'repeated';
    // One more line is read on each side, to see a word broken across a line edge.
    if (passage.end_line - passage.start_line + 1 + 2 > SOURCE_LINES_MAX) return 'long';
    return null;
}

/** Why, in the reader's terms; the capture box and the finding's own note say the same thing. */
export const NOT_ANCHORED: Record<AnchorBar, string> = {
    unlocated: 'it was not located in the extracted text',
    inexact: 'it matches the paper only with spacing ignored',
    repeated: 'it occurs more than once in the paper',
    long: 'it runs over too many lines to anchor in one read',
};

export type CapturePlan = { anchor: AnchorBar | null; better: number | null; kept: number };

/**
 * What capturing does with the reader's passages: the first one under question 3 goes with the finding;
 * every other passage stays in the reading record. `better` is a later passage that could anchor the
 * finding when the first cannot.
 */
export function capturePlan(record: ReadingRecord): CapturePlan | null {
    const passages = record.answers.observed.passages;
    if (!passages.length) return null;
    const anchor = anchorBar(passages[0]);
    const better = anchor ? passages.findIndex((passage, index) => index > 0 && !anchorBar(passage)) : -1;
    return { anchor, better: better > 0 ? better : null, kept: backing(record).passages - 1 };
}

/** The record with one passage moved to the front of its answer: the order is the reader's choice of which comes first. */
export function promotePassage(record: ReadingRecord, question: QuestionKey, index: number): ReadingRecord {
    const answer = record.answers[question];
    if (index <= 0 || index >= answer.passages.length) return record;
    const passages = [answer.passages[index], ...answer.passages.filter((_, at) => at !== index)];
    return { ...record, answers: { ...record.answers, [question]: { ...answer, passages } } };
}
