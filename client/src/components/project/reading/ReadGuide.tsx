"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, BookOpen, Check, CheckCircle2, Loader2, Paperclip, Plus, Quote, Scale, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { InvestigationHttpError, investigationRequest } from "@/lib/investigation";
import {
    anchorBar, backing, canCapture, capturePlan, emptyRecord, findingFromRecord, normaliseRecord, NOT_ANCHORED, PASSAGES_MAX, promotePassage,
    QUESTION_KEYS, QUESTIONS, foldForMatch, QUOTE_MAX, quoteInSource, TEXT_MAX,
} from "@/lib/reading";
import type { CapturePlan, LocatedSource, Passage, QuestionKey, Reading, ReadingRecord, ReadingStatus } from "@/lib/reading";
import {
    draftKey, editDraft, openDraft, readDraft, retryDraft, saveDraftNow, subscribeDraft, unsaved,
} from "@/lib/reading-drafts";
import { investigationSession, subscribeInvestigationSession } from "@/lib/investigation-snapshot";
import type { DraftState } from "@/lib/reading-drafts";
import { Button } from "@/components/ui/button";
import { useProjectWorkspace } from "@/components/project/ProjectWorkspaceProvider";
import { useInvestigation } from "@/components/project/InvestigationProvider";
import { newId, useCanEdit } from "@/components/project/investigation/shared";
import { useReadings } from "./ReadingsProvider";
import { CheckPanel, GuideBar, GuidePointer, requestCheck, useGuide } from "./Companion";
import { answerFingerprint, applyWording, attachQuote, guidePrompt } from "@/lib/reading-companion";
import type { CheckQuote, ShownCheck } from "@/lib/reading-companion";

const SAVE_AFTER_MS = 1000;
const EMPTY = emptyRecord();

type SaveState = DraftState | { kind: "loading" } | { kind: "load_failed"; message: string };

// Where each attached passage stands with the extracted text, for this visit only.
type Locating = Record<string, "locating" | { occurrences: number; exact: boolean } | "absent">;

// Keyed by the words, not the place in the list: a passage keeps its standing when it is moved or one before it is removed.
const passageKey = (key: QuestionKey, passage: Passage) => `${key}:${passage.quote}`;
// A locate that has not answered by now no longer holds up capturing; its lines are still taken if it answers later.
const LOCATE_WAIT_MS = 15000;

// Null until measured: a phone must not be taken for a wide screen for one render and get the paper over the questions.
function useIsNarrow() {
    const [narrow, setNarrow] = useState<boolean | null>(null);
    useEffect(() => {
        const query = window.matchMedia("(max-width: 767px)");
        const apply = () => setNarrow(query.matches);
        apply();
        query.addEventListener("change", apply);
        return () => query.removeEventListener("change", apply);
    }, []);
    return narrow;
}

/**
 * One paper, read against six questions with the research question above them. The paper is
 * the docked reader beside this page; selecting text there and pressing "Attach selection"
 * puts the passage under a question. Answers save on their own.
 */
export function ReadGuide({ paperId }: { paperId: string }) {
    const router = useRouter();
    const ids = useId();
    const {
        projectId, papers, isPapersLoading, openPaper, openPaperIds, activePaperId, rightPanel, readerSelection, reportSelection,
    } = useProjectWorkspace();
    const { document: doc, update, loaded: investigationLoaded } = useInvestigation();
    const { remember } = useReadings();
    const canEdit = useCanEdit();
    const narrow = useIsNarrow();
    const base = `/projects/${projectId}`;
    const paper = papers.find(item => item.id === paperId) ?? null;
    const paperGone = !paper && !isPapersLoading && papers.length > 0;

    const [loadState, setLoadState] = useState<"loading" | "ready" | "gone" | { failed: string }>("loading");
    const [locating, setLocating] = useState<Locating>({});
    const [manual, setManual] = useState<QuestionKey | null>(null);
    const [manualQuote, setManualQuote] = useState("");
    const [manualPage, setManualPage] = useState("");
    const [capturing, setCapturing] = useState(false);
    const [captureError, setCaptureError] = useState("");
    const [selectionError, setSelectionError] = useState("");
    const [newerError, setNewerError] = useState("");
    // The companion's checks, for this visit only: a check is about one version of one answer and is not stored.
    const [checks, setChecks] = useState<Partial<Record<QuestionKey, ShownCheck>>>({});
    const [checking, setChecking] = useState<QuestionKey | null>(null);
    const [checkErrors, setCheckErrors] = useState<Partial<Record<QuestionKey, string>>>({});
    // The reader's own text from before they used a wording, so "Undo" can put it back.
    const [beforeWording, setBeforeWording] = useState<Partial<Record<QuestionKey, { before: string; applied: string }>>>({});
    const guide = useGuide(projectId, paperId);

    // The answers live in the draft store, not here: leaving this page never drops one the
    // server has not acknowledged (see lib/reading-drafts).
    const key = draftKey(projectId, paperId);
    const url = `/api/projects/${projectId}/readings/${paperId}`;
    const [, setTick] = useState(0);
    useEffect(() => {
        if (loadState !== "ready") return;
        return subscribeDraft(key, () => setTick(tick => tick + 1));
    }, [key, loadState]);
    const draft = loadState === "ready" ? readDraft(key) : undefined;
    const record = draft?.record ?? EMPTY;
    const status: ReadingStatus = draft?.status ?? "not_started";
    const save: SaveState = loadState === "loading" ? { kind: "loading" }
        : loadState === "gone" ? { kind: "gone" }
            : typeof loadState === "object" ? { kind: "load_failed", message: loadState.failed }
                : draft ? draft.state : { kind: "loading" };

    // ---- loading ---------------------------------------------------------------------------
    const summarise = useCallback((reading: Reading) => {
        const { record: _record, ...summary } = reading;
        void _record;
        remember(summary);
    }, [remember]);

    const load = useCallback(async (replace = false) => {
        if (!replace) setLoadState("loading");
        setNewerError("");
        const session = investigationSession();
        try {
            const { body, etag } = await investigationRequest(url);
            // An answer for the reader who was signed in when it was asked for, and no one else.
            if (session !== investigationSession()) return;
            const reading = body as Reading;
            openDraft(key, url, { record: normaliseRecord(reading.record), status: reading.status, tag: etag, revision: reading.revision }, summarise, replace);
            if (replace) setLocating({});
            setLoadState("ready");
        } catch (error) {
            if (session !== investigationSession()) return;
            // "Load the newer copy" failed: the typed answers stay, and so does the offer.
            if (replace) { setNewerError("The newer copy could not be loaded. Your text is still here; try again."); return; }
            if (error instanceof InvestigationHttpError && error.status === 404) setLoadState("gone");
            // Answers typed earlier and not yet acknowledged are still shown, and saved when the server answers again.
            else if (unsaved(readDraft(key))) setLoadState("ready");
            else setLoadState({ failed: error instanceof Error ? error.message : String(error) });
        }
    }, [key, url, summarise]);

    useEffect(() => {
        void load();
    }, [load]);
    // Another account signed in on this tab: this reader's drafts are gone, and the record is read again as the new one.
    useEffect(() => subscribeInvestigationSession(() => { setLocating({}); setChecks({}); setCheckErrors({}); setBeforeWording({}); void load(); }), [load]);

    // The paper is what is read: on a wide screen it opens beside the questions.
    const opened = useRef<string | null>(null);
    useEffect(() => {
        if (!paper || narrow !== false || opened.current === paper.id) return;
        opened.current = paper.id;
        if (!(openPaperIds.includes(paper.id) && activePaperId === paper.id && rightPanel === "reader")) openPaper(paper);
    }, [paper, narrow, openPaper, openPaperIds, activePaperId, rightPanel]);

    // ---- editing ---------------------------------------------------------------------------
    const change = useCallback((next: (record: ReadingRecord) => ReadingRecord, delay = SAVE_AFTER_MS) => {
        editDraft(key, { record: next }, delay);
    }, [key]);
    const flush = useCallback(() => saveDraftNow(key), [key]);

    const setText = (question: QuestionKey, text: string) =>
        change(previous => ({ ...previous, answers: { ...previous.answers, [question]: { ...previous.answers[question], text } } }));

    const locate = useCallback(async (question: QuestionKey, passage: Passage) => {
        const id = passageKey(question, passage);
        setLocating(previous => ({ ...previous, [id]: "locating" }));
        const waited = window.setTimeout(() => setLocating(previous => previous[id] === "locating" ? { ...previous, [id]: "absent" } : previous), LOCATE_WAIT_MS);
        try {
            const { body } = await investigationRequest(`/api/projects/${projectId}/investigation/sources/${paperId}/locate`, {
                method: "POST", body: JSON.stringify({ quote: passage.quote }),
            });
            setLocating(previous => ({ ...previous, [id]: { occurrences: body.occurrences ?? 1, exact: body.exact !== false } }));
            // How the lines were found is kept with them, so a warning still shows on the next visit.
            // Matched by its words, not its place: the passage may have been moved, or one before it removed, meanwhile.
            change(previous => {
                const answer = previous.answers[question];
                const passages = answer.passages.map(item =>
                    item.quote === passage.quote && !item.start_line
                        ? { ...item, start_line: body.start_line, end_line: body.end_line, exact: body.exact !== false, occurrences: body.occurrences ?? 1 }
                        : item);
                return { ...previous, answers: { ...previous.answers, [question]: { ...answer, passages } } };
            }, 0);
        } catch {
            setLocating(previous => ({ ...previous, [id]: "absent" }));
        } finally {
            window.clearTimeout(waited);
        }
    }, [projectId, paperId, change]);

    const addPassage = (question: QuestionKey, passage: Passage) => {
        const index = record.answers[question].passages.length;
        if (index >= PASSAGES_MAX) return;
        change(previous => {
            const answer = previous.answers[question];
            return { ...previous, answers: { ...previous.answers, [question]: { ...answer, passages: [...answer.passages, passage] } } };
        }, 0);
        void locate(question, passage);
    };

    const attachSelection = (question: QuestionKey) => {
        if (!readerSelection || readerSelection.paperId !== paperId) return;
        const quote = readerSelection.text.replace(/\s+/g, " ").trim();
        if (!quote) return;
        // A quotation is never shortened behind the reader's back: a long one is refused and the selection kept.
        if (quote.length > QUOTE_MAX) {
            setSelectionError(`The selection is ${quote.length.toLocaleString()} characters; a passage is at most ${QUOTE_MAX.toLocaleString()}. Select less of it.`);
            return;
        }
        setSelectionError("");
        addPassage(question, { quote, page: readerSelection.page ?? null });
        reportSelection(null);
    };

    const addManual = (question: QuestionKey) => {
        const quote = manualQuote.trim();
        if (!quote || quote.length > QUOTE_MAX) return;
        const page = Number.parseInt(manualPage, 10);
        addPassage(question, { quote, page: Number.isFinite(page) && page > 0 ? page : null });
        setManual(null);
        setManualQuote("");
        setManualPage("");
    };

    const removePassage = (question: QuestionKey, index: number) =>
        change(previous => {
            const answer = previous.answers[question];
            return { ...previous, answers: { ...previous.answers, [question]: { ...answer, passages: answer.passages.filter((_, at) => at !== index) } } };
        }, 0);

    // The first passage under an answer is the one a finding is anchored to; the reader chooses which that is.
    const makeFirst = (question: QuestionKey, index: number) => change(previous => promotePassage(previous, question, index), 0);

    const markRead = (next: ReadingStatus) => editDraft(key, { status: next }, 0);

    // ---- the companion ---------------------------------------------------------------------
    // A ref, not the state: two clicks before the next render would both read the state as idle.
    const checkingNow = useRef(false);
    const runCheck = async (question: QuestionKey) => {
        if (checkingNow.current) return;
        const answer = record.answers[question];
        if (!answer.text.trim()) return;
        checkingNow.current = true;
        setChecking(question);
        setCheckErrors(previous => ({ ...previous, [question]: "" }));
        const session = investigationSession();
        const { check, error } = await requestCheck(projectId, paperId, question, answer);
        checkingNow.current = false;
        setChecking(null);
        // An answer for the reader who asked, and no one else.
        if (session !== investigationSession()) return;
        if (check) setChecks(previous => ({ ...previous, [question]: { check, madeFor: answerFingerprint(answer) } }));
        else setCheckErrors(previous => ({ ...previous, [question]: error ?? "" }));
    };

    const chooseWording = (question: QuestionKey, wording: string) => {
        // Undo goes back to what the reader wrote: a wording put over an earlier wording keeps the reader's text.
        const current = record.answers[question].text;
        setBeforeWording(previous => ({ ...previous, [question]: { before: previous[question]?.applied === current ? previous[question]!.before : current, applied: wording } }));
        change(previous => applyWording(previous, question, wording), 0);
    };

    // Only while the answer still reads as the wording put in: once the reader edits it, Undo would discard their edit.
    const canUndo = (question: QuestionKey) => beforeWording[question]?.applied === record.answers[question].text;

    const undoWording = (question: QuestionKey) => {
        const kept = beforeWording[question];
        if (!kept || !canUndo(question)) return;
        change(previous => applyWording(previous, question, kept.before), 0);
        setBeforeWording(previous => { const next = { ...previous }; delete next[question]; return next; });
    };

    const attachChecked = (question: QuestionKey, quote: CheckQuote) =>
        change(previous => attachQuote(previous, question, quote) ?? previous, 0);

    const loadNewer = () => load(true);

    // ---- capture as a finding --------------------------------------------------------------
    const capture = async () => {
        if (!paper) return;
        setCaptureError("");
        setCapturing(true);
        try {
            const passage = record.answers.observed.passages[0];
            let located: LocatedSource | null = null;
            // Anchored only when the lines read now still hold the whole quotation the reader attached:
            // stored line numbers alone could point at other text (the paper re-extracted, a stale record).
            // Otherwise the finding is unbound and carries the quotation and page for binding in Evidence.
            // A quotation found more than once, or only with spacing ignored, is left for the reader to bind.
            if (passage && !anchorBar(passage)) {
                const count = passage.end_line! - passage.start_line! + 1;
                try {
                    // The lines themselves, and one more on each side: a word broken across a line edge
                    // ("in-" / "significant") only shows as one word with its neighbour line.
                    const from = Math.max(1, passage.start_line! - 1);
                    const [{ body }, { body: context }] = await Promise.all([
                        investigationRequest(`/api/projects/${projectId}/investigation/sources/${paperId}?start_line=${passage.start_line}&line_count=${count}`),
                        investigationRequest(`/api/projects/${projectId}/investigation/sources/${paperId}?start_line=${from}&line_count=${passage.end_line! + 1 - from + 1}`),
                    ]);
                    if (body.end_line === passage.end_line && foldForMatch(body.text).includes(foldForMatch(passage.quote)) && quoteInSource(passage.quote, context.text)) {
                        located = { start_line: body.start_line, end_line: body.end_line, text: body.text, source_sha256: body.source_sha256, quote_sha256: body.quote_sha256 };
                    }
                } catch {
                    located = null;
                }
            }
            const id = newId();
            const finding = findingFromRecord(record, paperId, paper.title || "Untitled paper", id, located);
            update(draft => { draft.findings.push(finding); });
            flush();
            router.push(`${base}/evidence?finding=${id}`);
        } catch (error) {
            setCaptureError(error instanceof Error ? error.message : String(error));
        } finally {
            setCapturing(false);
        }
    };

    // ---- rendering -------------------------------------------------------------------------
    const counts = useMemo(() => backing(record), [record]);
    const selection = readerSelection && readerSelection.paperId === paperId ? readerSelection : null;
    const question = doc.case.question.trim();
    const ready = save.kind !== "loading" && save.kind !== "load_failed" && save.kind !== "gone";
    const captured = doc.findings.filter(finding => !finding.archived && finding.source.kind === "anchored" && finding.source.paper_id === paperId).length;

    if (paperGone || save.kind === "gone") {
        return (
            <div className="mx-auto w-full max-w-2xl space-y-3 px-4 py-6 sm:px-6" data-read-gone>
                <BackToList base={base} />
                <p role="alert" className="text-sm leading-6">This paper is no longer in the project. Your reading record of it is kept and comes back if the paper is added again.</p>
                <Button type="button" size="sm" variant="outline" onClick={() => void load()} data-check-again>Check again</Button>
            </div>
        );
    }

    return (
        <div className="mx-auto w-full max-w-2xl px-4 pb-10 sm:px-6" data-read-guide={paperId}>
            <div className="sticky top-0 z-10 -mx-4 space-y-2 border-b bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <BackToList base={base} />
                    <SaveLine save={save} newerError={newerError} onRetry={() => retryDraft(key)} onLoadNewer={() => void loadNewer()} onReload={() => void load()} />
                </div>
                <p className="text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]" data-guide-question>
                    <span className="font-medium text-foreground">Question: </span>
                    {question || "not stated yet. Read the paper on its own terms first."}
                </p>
            </div>

            <header className="space-y-3 pt-5">
                <h1 className="text-xl font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{paper?.title || (isPapersLoading ? "Loading…" : "Untitled paper")}</h1>
                {paper?.authors?.length ? <p className="text-sm text-muted-foreground">{paper.authors.slice(0, 6).join(", ")}{paper.authors.length > 6 ? ", et al." : ""}</p> : null}
                <div className="flex flex-wrap items-center gap-2">
                    {paper && (narrow !== false || !(openPaperIds.includes(paper.id) && activePaperId === paper.id && rightPanel === "reader")) && (
                        <Button type="button" variant="outline" size="sm" onClick={() => openPaper(paper)} data-show-paper>
                            <BookOpen aria-hidden className="h-4 w-4" />Show paper
                        </Button>
                    )}
                    <p className="text-sm text-muted-foreground" data-backing={`${counts.answered}/${counts.passages}`}>
                        {counts.answered} of 6 answered · {counts.passages} {counts.passages === 1 ? "passage" : "passages"}
                    </p>
                </div>
                {paper?.abstract?.trim() ? (
                    <details className="rounded-md border bg-muted/20 px-3 py-2" open={!counts.answered}>
                        <summary className="cursor-pointer text-sm font-medium">The authors&apos; abstract</summary>
                        <p className="mt-2 whitespace-pre-line text-sm leading-6 [overflow-wrap:anywhere]">{paper.abstract.trim()}</p>
                    </details>
                ) : null}
            </header>

            {save.kind === "load_failed" && (
                <div role="alert" className="mt-5 space-y-2 rounded-md border border-red-200 p-3 text-sm dark:border-red-900">
                    <p>Your reading record could not be loaded, so nothing can be written here yet.</p>
                    <Button type="button" size="sm" variant="outline" onClick={() => void load()}>Try again</Button>
                </div>
            )}

            {!selection && ready && (
                <p className="mt-5 text-xs leading-5 text-muted-foreground" data-selection-hint>
                    Answer each question in your words. To attach the passage an answer rests on, select it in the paper, then press “Attach selection” under that question; for a scanned PDF, type it in.
                </p>
            )}
            {selection && ready && (
                <p className="mt-5 rounded-md border border-blue-200 bg-blue-50/60 px-3 py-2 text-sm leading-6 dark:border-blue-900 dark:bg-blue-950/30" data-pending-selection>
                    <span className="font-medium">Selected in the paper{selection.page ? `, page ${selection.page}` : ""}: </span>
                    <span className="[overflow-wrap:anywhere]">“{selection.text.length > 220 ? selection.text.slice(0, 220) + "…" : selection.text}”</span>
                    <span className="block text-xs text-muted-foreground">Press “Attach selection” under the question it answers.</span>
                    {selectionError && <span role="alert" className="block text-xs text-destructive" data-selection-error>{selectionError}</span>}
                </p>
            )}

            {ready && <GuideBar guide={guide} disabled={!ready} />}

            <ol className="mt-6 space-y-8">
                {QUESTION_KEYS.map((key, number) => {
                    const answer = record.answers[key];
                    const field = `${ids}-${key}`;
                    const full = answer.passages.length >= PASSAGES_MAX;
                    const guided = guide.state.kind === "ready" ? guidePrompt(guide.state.served.guide, key) : null;
                    return (
                        <li key={key} className="space-y-2" data-question={key}>
                            <label htmlFor={field} className="block">
                                {guided ? (
                                    <>
                                        <span className="text-sm font-semibold [overflow-wrap:anywhere]" data-guided-prompt>{number + 1}. {guided.prompt}</span>
                                        <span className="block text-xs leading-5 text-muted-foreground">{QUESTIONS[key].question} {QUESTIONS[key].hint}</span>
                                    </>
                                ) : (
                                    <>
                                        <span className="text-sm font-semibold">{number + 1}. {QUESTIONS[key].question}</span>
                                        <span className="block text-xs leading-5 text-muted-foreground">{QUESTIONS[key].hint}</span>
                                    </>
                                )}
                            </label>
                            {guided && <GuidePointer where={guided.where} />}
                            <textarea
                                id={field}
                                value={answer.text}
                                disabled={!ready}
                                maxLength={TEXT_MAX}
                                rows={3}
                                onChange={event => setText(key, event.target.value)}
                                onBlur={flush}
                                placeholder="In your words, a sentence or two."
                                className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm leading-6 focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
                            />
                            {answer.passages.length > 0 && (
                                <ul className="space-y-1.5" aria-label={`Passages for question ${number + 1}`}>
                                    {answer.passages.map((passage, index) => {
                                        const where = locating[passageKey(key, passage)];
                                        // Under question 3 the first passage is the one a captured finding carries.
                                        const choosing = key === "observed" && canEdit && answer.passages.length > 1;
                                        return (
                                            <li key={index} className="flex flex-wrap items-start gap-2 rounded-md border-l-2 border-blue-300 bg-muted/30 px-2 py-1.5 text-sm" data-passage>
                                                <Quote aria-hidden className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block leading-6 [overflow-wrap:anywhere]">{passage.quote}</span>
                                                    <span className="block text-xs text-muted-foreground" data-located={passage.start_line ? "yes" : where === "locating" ? "pending" : "no"}>
                                                        {passage.page ? `Page ${passage.page}` : "Page not known"}
                                                        {" · "}
                                                        {passage.start_line
                                                            ? `lines ${passage.start_line}–${passage.end_line} of the extracted text${(passage.occurrences ?? 1) > 1 ? ` (first of ${passage.occurrences} matches)` : ""}${passage.exact === false ? " (spacing differs there; check it)" : ""}`
                                                            : where === "locating" ? "finding it in the extracted text…" : "not located in the extracted text"}
                                                    </span>
                                                    {choosing && (index === 0 ? (
                                                        <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium" data-finding-passage>
                                                            <Scale aria-hidden className="h-3 w-3" />Goes with the finding
                                                        </span>
                                                    ) : (
                                                        <button type="button" onClick={() => makeFirst(key, index)} disabled={!ready}
                                                            className="mt-1 rounded-sm text-xs font-medium underline underline-offset-2 hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
                                                            aria-label={`Use for the finding: passage ${index + 1}`} data-use-for-finding>
                                                            Use for the finding
                                                        </button>
                                                    ))}
                                                </span>
                                                <button type="button" onClick={() => removePassage(key, index)} disabled={!ready}
                                                    className="shrink-0 rounded-sm p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Remove passage ${index + 1} from question ${number + 1}`}>
                                                    <X aria-hidden className="h-3.5 w-3.5" />
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                                <Button type="button" size="sm" variant="outline" disabled={!ready || !selection || full} onClick={() => attachSelection(key)}
                                    title={selection ? undefined : "Select text in the paper first"} data-attach={key}>
                                    <Paperclip aria-hidden className="h-3.5 w-3.5" />Attach selection
                                </Button>
                                <Button type="button" size="sm" variant="ghost" disabled={!ready || full} onClick={() => { setManual(manual === key ? null : key); setManualQuote(""); setManualPage(""); }}
                                    aria-expanded={manual === key} data-type-passage={key}>
                                    <Plus aria-hidden className="h-3.5 w-3.5" />Type a passage
                                </Button>
                                {full && <span className="text-xs text-muted-foreground">{PASSAGES_MAX} passages is the most for one answer.</span>}
                            </div>
                            {manual === key && (
                                <div className="space-y-2 rounded-md border p-2" data-manual-passage>
                                    <label className="block text-xs font-medium" htmlFor={`${field}-quote`}>Passage, as written in the paper</label>
                                    <textarea id={`${field}-quote`} value={manualQuote} maxLength={QUOTE_MAX} rows={3} onChange={event => setManualQuote(event.target.value)}
                                        className="w-full rounded-md border bg-background px-2 py-1.5 text-sm" />
                                    <div className="flex flex-wrap items-end gap-2">
                                        <label className="text-xs font-medium" htmlFor={`${field}-page`}>
                                            Page
                                            <input id={`${field}-page`} inputMode="numeric" value={manualPage} onChange={event => setManualPage(event.target.value.replace(/\D/g, "").slice(0, 6))}
                                                className="ml-2 w-20 rounded-md border bg-background px-2 py-1 text-sm" />
                                        </label>
                                        <Button type="button" size="sm" disabled={!manualQuote.trim()} onClick={() => addManual(key)}>Add passage</Button>
                                        <Button type="button" size="sm" variant="ghost" onClick={() => setManual(null)}>Cancel</Button>
                                    </div>
                                </div>
                            )}
                            {(answer.text.trim() || checks[key] || checkErrors[key]) && <CheckPanel
                                number={number + 1}
                                answer={answer}
                                shown={checks[key]}
                                running={checking === key}
                                error={checkErrors[key] ?? ""}
                                undoable={canUndo(key)}
                                disabled={!ready || (checking !== null && checking !== key)}
                                canAttach={quote => attachQuote(record, key, quote) !== null}
                                onCheck={() => void runCheck(key)}
                                onUseWording={wording => chooseWording(key, wording)}
                                onUndo={() => undoWording(key)}
                                onAttach={quote => attachChecked(key, quote)}
                            />}
                            {key === "observed" && canEdit && (
                                <CaptureFinding
                                    possible={canCapture(record)}
                                    plan={capturePlan(record)}
                                    locatingFirst={answer.passages.length > 0 && !answer.passages[0].start_line && locating[passageKey(key, answer.passages[0])] === "locating"}
                                    investigationLoaded={investigationLoaded}
                                    ready={ready}
                                    capturing={capturing}
                                    captured={captured}
                                    error={captureError}
                                    onCapture={() => void capture()}
                                />
                            )}
                        </li>
                    );
                })}
            </ol>

            <section className="mt-10 space-y-3 rounded-md border p-4" aria-labelledby={`${ids}-done`} data-mark>
                <h2 id={`${ids}-done`} className="text-sm font-semibold">{status === "read" ? "You marked this paper read" : "When you have read it"}</h2>
                <p className="text-sm leading-6 text-muted-foreground">
                    {counts.answered} of 6 questions answered, {counts.passages} {counts.passages === 1 ? "passage" : "passages"} attached. Whether that is enough is yours to judge.
                </p>
                {status === "read" && ready && paper?.is_owner && (
                    <Button variant="outline" className="mr-2" onClick={() => openPaper(paper, null, "tutor")}>Test my understanding</Button>
                )}
                {status === "read" ? (
                    <Button type="button" variant="outline" disabled={!ready} onClick={() => markRead("reading")} data-mark-unread>Mark as still reading</Button>
                ) : (
                    <Button type="button" disabled={!ready} onClick={() => markRead("read")} data-mark-read><CheckCircle2 aria-hidden className="h-4 w-4" />Mark as read</Button>
                )}
            </section>
        </div>
    );
}

function BackToList({ base }: { base: string }) {
    return (
        <Link href={`${base}/read`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft aria-hidden className="h-4 w-4" />All papers
        </Link>
    );
}

function SaveLine({ save, newerError, onRetry, onLoadNewer, onReload }: { save: SaveState; newerError: string; onRetry: () => void; onLoadNewer: () => void; onReload: () => void }) {
    const text = {
        loading: "Loading your record…",
        load_failed: "Not loaded",
        gone: "",
        idle: "",
        unsaved: "Answers not saved yet",
        saving: "Saving answers…",
        saved: "Answers saved",
        failed: "Answers not saved",
        conflict: "Changed elsewhere",
        invalid: "Not saved",
    }[save.kind];
    const problem = save.kind === "failed" || save.kind === "conflict" || save.kind === "invalid" || save.kind === "load_failed";
    return (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs" data-save-state={save.kind}>
            {text && (
                <span role="status" className={cn("inline-flex items-center gap-1", problem ? "text-red-700 dark:text-red-400" : "text-muted-foreground")}>
                    {save.kind === "saving" || save.kind === "loading" ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
                        : save.kind === "saved" ? <Check aria-hidden className="h-3.5 w-3.5" />
                            : problem ? <AlertTriangle aria-hidden className="h-3.5 w-3.5" /> : null}
                    {text}
                </span>
            )}
            {(save.kind === "failed" || save.kind === "invalid") && <span className="text-muted-foreground">{save.message}</span>}
            {save.kind === "failed" && <Button type="button" size="sm" variant="outline" className="h-7" onClick={onRetry}>Retry</Button>}
            {save.kind === "conflict" && (
                <>
                    <span className="text-muted-foreground">A newer copy was saved in another tab. What you typed is still here.</span>
                    <Button type="button" size="sm" variant="outline" className="h-7" onClick={onLoadNewer}>Load the newer copy</Button>
                    {newerError && <span role="alert" className="text-red-700 dark:text-red-400" data-newer-error>{newerError}</span>}
                </>
            )}
            {save.kind === "load_failed" && <Button type="button" size="sm" variant="outline" className="h-7" onClick={onReload}>Try again</Button>}
        </div>
    );
}

/** What a capture shares and what it leaves in the reader's own record, said before they press the button. */
function planLines(plan: CapturePlan): string[] {
    const lines = [plan.anchor
        ? `Passage 1 goes with the finding as a quotation only: ${NOT_ANCHORED[plan.anchor]}. You bind it to lines in Evidence.`
        : "Passage 1 goes with the finding and anchors it to the paper, once its lines are read again and still hold it."];
    if (plan.better !== null) lines.push(`Passage ${plan.better + 1} was located and could anchor it. Press “Use for the finding” on it to anchor the finding there.`);
    if (plan.kept > 0) lines.push(`Your other ${plan.kept === 1 ? "passage stays" : `${plan.kept} passages stay`} in your reading record, which only you see.`);
    return lines;
}

function CaptureFinding({ possible, plan, locatingFirst, investigationLoaded, ready, capturing, captured, error, onCapture }: {
    possible: boolean; plan: CapturePlan | null; locatingFirst: boolean; investigationLoaded: boolean; ready: boolean; capturing: boolean; captured: number; error: string; onCapture: () => void;
}) {
    // Captured a moment too early, a passage that is about to be located would go as a quotation only.
    const reason = !investigationLoaded ? "The investigation is still loading; a finding can be captured once it is in."
        : !possible ? "Answer this question and attach the passage it rests on to capture it as a finding."
            : locatingFirst ? "Finding passage 1 in the paper’s text; the finding can be captured in a moment."
                : "";
    return (
        <div className="space-y-1.5 rounded-md border border-dashed p-3" data-capture>
            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" disabled={!ready || !possible || locatingFirst || !investigationLoaded || capturing} onClick={onCapture} data-capture-button>
                    {capturing ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Scale aria-hidden className="h-4 w-4" />}
                    Capture as a finding
                </Button>
                {captured > 0 && <span className="text-xs text-muted-foreground">{captured} {captured === 1 ? "finding" : "findings"} from this paper already</span>}
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
                {reason || "Takes this result, with what they did, what they conclude, what it leaves open and what it means for the question, into a new finding. You review and save it in Evidence."}
            </p>
            {!reason && plan && (
                <ul aria-live="polite" className="list-disc space-y-0.5 pl-4 text-xs leading-5 text-muted-foreground" data-capture-plan={plan.anchor ?? "anchored"}>
                    {planLines(plan).map(line => <li key={line}>{line}</li>)}
                </ul>
            )}
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
    );
}
