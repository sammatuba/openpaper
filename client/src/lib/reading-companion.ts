import type { Answer, Passage, QuestionKey, ReadingRecord } from './reading';
import { PASSAGES_MAX } from './reading';

// The reading companion (docs/work/INTENT-reading-companion.md). Mirrors
// server/app/schemas/reading_companion.py. Model-written text reaches the
// reader's record only through applyWording and attachQuote, each on a press.

export type GuideItem = { prompt: string; where: string };
export type Guide = { format: 'openpaper/reading-guide'; version: 1; questions: Record<QuestionKey, GuideItem> };
export type ServedGuide = { guide: Guide; stale: boolean; model: string | null; updated_at: string | null };

export type Located = { start_line: number; end_line: number; occurrences: number; exact: boolean };
export type CheckQuote = { quote: string; note: string; located: Located | null };
export type Check = { quotes: CheckQuote[]; not_settled: string; wording: string; follow_up: string | null; extracted_text: boolean };

/** A check shown under an answer, with the version of the answer it was made for. */
export type ShownCheck = { check: Check; madeFor: string };

/** What a check is about: the answer's text and its passages. Spacing does not count. */
export function answerFingerprint(answer: Answer): string {
    const fold = (text: string) => text.replace(/\s+/g, ' ').trim();
    return JSON.stringify([fold(answer.text), answer.passages.map(passage => fold(passage.quote))]);
}

/** Whether a check was made for the answer as it now stands. */
export function checkIsCurrent(shown: ShownCheck, answer: Answer): boolean {
    return shown.madeFor === answerFingerprint(answer);
}

/** The guide's version of a question, or null when it has none and the fixed question stands alone. */
export function guidePrompt(guide: Guide | null | undefined, key: QuestionKey): GuideItem | null {
    const item = guide?.questions?.[key];
    return item && typeof item.prompt === 'string' && item.prompt.trim() ? { prompt: item.prompt, where: typeof item.where === 'string' ? item.where : '' } : null;
}

/** The record with one answer's text replaced by the wording the reader chose. */
export function applyWording(record: ReadingRecord, key: QuestionKey, wording: string): ReadingRecord {
    return { ...record, answers: { ...record.answers, [key]: { ...record.answers[key], text: wording } } };
}

/**
 * The record with a located quotation from a check attached to an answer as a passage, or null when
 * it cannot be: not located, already attached, or the answer holds the most passages it may.
 */
export function attachQuote(record: ReadingRecord, key: QuestionKey, quote: CheckQuote): ReadingRecord | null {
    if (!quote.located) return null;
    const answer = record.answers[key];
    if (answer.passages.length >= PASSAGES_MAX) return null;
    const fold = (text: string) => text.replace(/\s+/g, ' ').trim();
    if (answer.passages.some(passage => fold(passage.quote) === fold(quote.quote))) return null;
    const passage: Passage = {
        quote: quote.quote, page: null,
        start_line: quote.located.start_line, end_line: quote.located.end_line,
        exact: quote.located.exact, occurrences: quote.located.occurrences,
    };
    return { ...record, answers: { ...record.answers, [key]: { ...answer, passages: [...answer.passages, passage] } } };
}

/** Whether a response body is a served guide this page can read. */
export function isServedGuide(value: unknown): value is ServedGuide {
    const served = value as ServedGuide | null;
    if (!(served && typeof served === 'object' && served.guide?.format === 'openpaper/reading-guide'
        && served.guide.version === 1 && served.guide.questions && typeof served.guide.questions === 'object')) return false;
    // Every question it holds is a prompt and a pointer, both text; one that is not would break the page.
    return Object.values(served.guide.questions as Record<string, unknown>).every(item => {
        const question = item as GuideItem | null;
        return Boolean(question && typeof question === 'object' && typeof question.prompt === 'string' && typeof question.where === 'string');
    });
}

/** Whether a response body is a check this page can read. */
export function isCheck(value: unknown): value is Check {
    const check = value as Check | null;
    return Boolean(check && typeof check === 'object' && Array.isArray(check.quotes)
        && typeof check.not_settled === 'string' && typeof check.wording === 'string');
}

/** The server's plain reason for a failed companion call, or a fallback. */
export async function companionError(response: Response, fallback: string): Promise<string> {
    try {
        const body = await response.json();
        if (typeof body?.detail === 'string' && body.detail.trim()) return body.detail;
    } catch { /* not JSON */ }
    return fallback;
}
