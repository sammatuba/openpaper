import { InvestigationHttpError, investigationRequest } from './investigation';
import { investigationSession, subscribeInvestigationSession } from './investigation-snapshot';
import { recordProblem } from './reading';
import type { Reading, ReadingRecord, ReadingStatus } from './reading';

// A reader's answers to one paper, as typed, until the server has acknowledged the latest edit.
//
// Kept in memory, outside any component, so leaving the guide never discards an answer: a save
// still on its way finishes, one that failed or met a newer copy is shown again when the paper is
// reopened, and closing the tab with unacknowledged answers asks first. Research text is never
// written to browser storage.
//
// Drafts belong to the signed-in reader. Sign-out or a change of account (a new investigation
// session) drops every draft, cancels queued saves and ignores answers still on their way, so one
// reader's answers are never shown to, or saved as, another.

export type DraftState =
    | { kind: 'idle' }
    | { kind: 'unsaved' }
    | { kind: 'saving' }
    | { kind: 'saved' }
    | { kind: 'failed'; message: string }
    | { kind: 'conflict' }
    | { kind: 'gone' }
    | { kind: 'invalid'; message: string };

export type Draft = {
    record: ReadingRecord;
    status: ReadingStatus;
    state: DraftState;
    /** Edits made, and the last of them the server acknowledged. */
    edits: number;
    acked: number;
    /** The server revision this draft was loaded at or last saved as. */
    revision: number;
    version: number;
};

export type Loaded = { record: ReadingRecord; status: ReadingStatus; tag: string | null; revision: number };

type Entry = Draft & {
    url: string;
    session: number;
    dead: boolean;
    tag: string | null;
    inFlight: Promise<void> | null;
    again: boolean;
    timer: ReturnType<typeof setTimeout> | null;
    listeners: Set<() => void>;
    onSaved: ((reading: Reading) => void) | null;
};

const entries = new Map<string, Entry>();

export const draftKey = (projectId: string, paperId: string) => `${projectId}:${paperId}`;

function notify(entry: Entry) {
    entry.version++;
    for (const listener of [...entry.listeners]) listener();
}

function drop(entry: Entry) {
    entry.dead = true;
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = null;
}

export function unsaved(draft: Pick<Draft, 'edits' | 'acked'> | undefined): boolean {
    return !!draft && draft.edits > draft.acked;
}

export function anyUnsaved(): boolean {
    for (const entry of entries.values()) if (unsaved(entry)) return true;
    return false;
}

if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', event => {
        if (anyUnsaved()) { event.preventDefault(); event.returnValue = ''; }
    });
    subscribeInvestigationSession(() => {
        const dropped = [...entries.values()];
        entries.clear();
        for (const entry of dropped) { drop(entry); notify(entry); }
    });
}

/** The draft of the current session, if any. */
function live(key: string): Entry | undefined {
    const entry = entries.get(key);
    if (entry && entry.session !== investigationSession()) {
        drop(entry);
        entries.delete(key);
        return undefined;
    }
    return entry;
}

export function readDraft(key: string): Draft | undefined {
    return live(key);
}

export function subscribeDraft(key: string, listener: () => void): () => void {
    const entry = live(key);
    if (!entry) return () => undefined;
    entry.listeners.add(listener);
    return () => entry.listeners.delete(listener);
}

/**
 * The draft for a paper after its record was read from the server.
 *
 * Answers not yet acknowledged stay as typed, whatever the server holds. A read older than what this
 * tab has already saved is ignored, so a late answer cannot roll the editor back. A draft refused
 * because the paper had left the project is saved again if the record is as it was, or offered as a
 * conflict if it changed meanwhile. `replace` takes the server's copy whatever the draft holds
 * ("Load the newer copy"), and only once that copy is in hand.
 */
export function openDraft(key: string, url: string, loaded: Loaded, onSaved: (reading: Reading) => void, replace = false): Draft {
    const existing = live(key);
    if (existing && !replace) {
        existing.onSaved = onSaved;
        if (existing.state.kind === 'gone') {
            existing.state = loaded.revision === existing.revision ? { kind: 'unsaved' } : { kind: 'conflict' };
            if (loaded.revision === existing.revision) { existing.tag = loaded.tag; schedule(existing, 0); }
            notify(existing);
            return existing;
        }
        if (unsaved(existing) || existing.inFlight || existing.state.kind === 'conflict') {
            if (existing.state.kind === 'failed' || existing.state.kind === 'unsaved') schedule(existing, 0);
            return existing;
        }
        if (loaded.revision < existing.revision) return existing;
        Object.assign(existing, { record: loaded.record, status: loaded.status, tag: loaded.tag, revision: loaded.revision, state: { kind: 'idle' } });
        notify(existing);
        return existing;
    }
    if (existing) {
        // Replaced on request: the queued and in-flight work of the old draft no longer counts.
        drop(existing);
        entries.delete(key);
    }
    const entry: Entry = {
        record: loaded.record, status: loaded.status, state: { kind: 'idle' }, edits: 0, acked: 0, revision: loaded.revision, version: 0,
        url, session: investigationSession(), dead: false, tag: loaded.tag, inFlight: null, again: false, timer: null,
        listeners: existing ? existing.listeners : new Set(), onSaved,
    };
    entries.set(key, entry);
    if (existing) notify(entry);
    return entry;
}

export function editDraft(key: string, change: { record?: (record: ReadingRecord) => ReadingRecord; status?: ReadingStatus }, delay = 1000) {
    const entry = live(key);
    if (!entry) return;
    if (change.record) entry.record = change.record(entry.record);
    if (change.status) entry.status = change.status;
    entry.edits++;
    if (entry.state.kind !== 'conflict' && entry.state.kind !== 'gone' && entry.state.kind !== 'saving') entry.state = { kind: 'unsaved' };
    notify(entry);
    schedule(entry, delay);
}

export function saveDraftNow(key: string) {
    const entry = live(key);
    if (entry && unsaved(entry)) schedule(entry, 0);
}

/** Retry after a failure, on request. */
export function retryDraft(key: string) {
    const entry = live(key);
    if (!entry || !unsaved(entry)) return;
    entry.state = { kind: 'unsaved' };
    schedule(entry, 0);
}

function schedule(entry: Entry, delay: number) {
    if (entry.dead) return;
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = setTimeout(() => { entry.timer = null; void run(entry); }, delay);
}

async function run(entry: Entry): Promise<void> {
    if (entry.dead) return;
    if (entry.inFlight) { entry.again = true; return entry.inFlight; }
    if (entry.state.kind === 'conflict' || entry.state.kind === 'gone' || !unsaved(entry)) return;
    const problem = recordProblem(entry.record);
    if (problem) { entry.state = { kind: 'invalid', message: problem }; notify(entry); return; }
    const sent = entry.edits;
    entry.state = { kind: 'saving' };
    notify(entry);
    const body = JSON.stringify({ status: entry.status === 'not_started' ? 'reading' : entry.status, record: entry.record });
    entry.inFlight = (async () => {
        try {
            const { body: saved, etag } = await investigationRequest(entry.url, { method: 'PUT', body, headers: { 'If-Match': entry.tag ?? '' } });
            if (entry.dead) return;
            const reading = saved as Reading;
            entry.tag = etag;
            entry.revision = reading.revision;
            entry.acked = Math.max(entry.acked, sent);
            if (entry.status === 'not_started') entry.status = reading.status;
            entry.onSaved?.(reading);
            entry.state = unsaved(entry) ? { kind: 'unsaved' } : { kind: 'saved' };
        } catch (error) {
            if (entry.dead) return;
            const status = error instanceof InvestigationHttpError ? error.status : 0;
            entry.state = status === 412 ? { kind: 'conflict' }
                : status === 404 ? { kind: 'gone' }
                    : status === 422 ? { kind: 'invalid', message: 'The server refused this record as it stands; shorten an answer or a passage.' }
                        : { kind: 'failed', message: 'Your text is kept here and is saved again on your next change.' };
            entry.again = false;
        }
    })();
    await entry.inFlight;
    entry.inFlight = null;
    if (entry.dead) return;
    notify(entry);
    if (entry.again) {
        entry.again = false;
        await run(entry);
    }
}
