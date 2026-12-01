"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Compass, Loader2, MapPin, Paperclip, Quote, RotateCcw, SearchCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { investigationSession, subscribeInvestigationSession } from "@/lib/investigation-snapshot";
import type { Answer, QuestionKey } from "@/lib/reading";
import { checkIsCurrent, companionError, isCheck, isServedGuide } from "@/lib/reading-companion";
import type { Check, CheckQuote, ServedGuide, ShownCheck } from "@/lib/reading-companion";

const API = () => process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export async function companionFetch(path: string, init: RequestInit = {}) {
    return fetch(`${API()}${path}`, { credentials: "include", ...init, headers: { "Content-Type": "application/json", ...init.headers } });
}

type GuideState =
    | { kind: "loading" }
    | { kind: "none" }
    | { kind: "ready"; served: ServedGuide }
    | { kind: "unavailable" };

/**
 * This reader's guide to one paper. Reading it never asks the model; writing it does, on a press.
 * While a guide is being written the six fixed questions stay as they are and stay usable.
 */
export function useGuide(projectId: string, paperId: string) {
    const url = `/api/projects/${projectId}/readings/${paperId}/guide`;
    const [state, setState] = useState<GuideState>({ kind: "loading" });
    const [writing, setWriting] = useState(false);
    const [error, setError] = useState("");

    // Read again when the page opens another paper and when another account signs in on this tab:
    // a guide is one reader's, and one shown to the next reader would be the wrong one.
    const [session, setSession] = useState(0);
    useEffect(() => subscribeInvestigationSession(() => setSession(n => n + 1)), []);
    useEffect(() => {
        let live = true;
        const asked = investigationSession();
        setState({ kind: "loading" });
        setError("");
        void (async () => {
            try {
                const response = await companionFetch(url);
                if (!live) return;
                // Another account signed in while this was on its way: the effect runs again for it.
                if (asked !== investigationSession()) return;
                if (response.status === 404) setState({ kind: "none" });
                else if (response.ok) {
                    const served = await response.json();
                    if (live) setState(isServedGuide(served) ? { kind: "ready", served } : { kind: "unavailable" });
                }
                else setState({ kind: "unavailable" });
            } catch {
                if (live) setState({ kind: "unavailable" });
            }
        })();
        return () => { live = false; };
    }, [url, session]);

    const write = useCallback(async () => {
        setWriting(true);
        setError("");
        const session = investigationSession();
        try {
            const response = await companionFetch(url, { method: "POST" });
            if (session !== investigationSession()) return;
            const served = response.ok ? await response.json() : null;
            if (session !== investigationSession()) return;
            if (response.ok && isServedGuide(served)) setState({ kind: "ready", served });
            else if (response.ok) setError("The guide came back in a form this page cannot read. The six questions are unchanged.");
            else setError(await companionError(response, "The guide could not be written just now. The six questions are unchanged; try again in a moment."));
        } catch {
            setError("The guide could not be written: the server did not answer. The six questions are unchanged; try again in a moment.");
        } finally {
            setWriting(false);
        }
    }, [url]);

    return { state, writing, error, write };
}

export function GuideBar({ guide, disabled }: { guide: ReturnType<typeof useGuide>; disabled: boolean }) {
    const { state, writing, error, write } = guide;
    if (state.kind === "loading") return null;
    const have = state.kind === "ready";
    const stale = have && state.served.stale;
    return (
        <div className="mt-5 space-y-2 rounded-md border bg-muted/20 p-3" data-guide-bar={writing ? "writing" : stale ? "stale" : have ? "ready" : "none"}>
            {!have && (
                <p className="text-sm leading-6">
                    The companion can make each question specific to this paper and say where to read for it. It points and asks; it does not answer for you.
                </p>
            )}
            {have && !stale && (
                <p className="text-xs leading-5 text-muted-foreground">
                    Each question below is asked of this paper, with where to read for it. The fixed question stays under it, and your answers are to that.
                </p>
            )}
            {stale && (
                <p className="text-sm leading-6" data-guide-stale>
                    This guide was written for an earlier version of the research question. The pointers still hold; the last question may not.
                </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant={have ? "outline" : "default"} disabled={disabled || writing} onClick={() => void write()} data-guide-write>
                    {writing ? <Loader2 aria-hidden className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Compass aria-hidden className="h-4 w-4" />}
                    {writing ? "Reading the paper…" : have ? "Rewrite the guide" : "Guide me through this paper"}
                </Button>
                {writing && <span role="status" className="text-xs text-muted-foreground">This can take up to a minute. You can keep answering meanwhile.</span>}
            </div>
            {state.kind === "unavailable" && <p className="text-xs text-muted-foreground">The guide could not be loaded. The six questions work without it.</p>}
            {error && <p role="alert" className="flex items-start gap-1 text-xs text-red-700 dark:text-red-400" data-guide-error><AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />{error}</p>}
        </div>
    );
}

export function GuidePointer({ where }: { where: string }) {
    if (!where.trim()) return null;
    return (
        <span className="mt-1 flex items-start gap-1 text-xs leading-5 text-muted-foreground" data-guide-where>
            <MapPin aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />Where to read: {where}
        </span>
    );
}

/** Ask for a check of one answer against the paper. Nothing is stored. */
export async function requestCheck(projectId: string, paperId: string, question: QuestionKey, answer: Answer): Promise<{ check?: Check; error?: string }> {
    try {
        const response = await companionFetch(`/api/projects/${projectId}/readings/${paperId}/check`, {
            method: "POST",
            body: JSON.stringify({ question, text: answer.text, passages: answer.passages }),
        });
        if (response.ok) {
            const check = await response.json();
            return isCheck(check) ? { check } : { error: "The check came back in a form this page cannot read. Your answer is unchanged." };
        }
        return { error: await companionError(response, "The check could not be made just now. Your answer is unchanged; try again in a moment.") };
    } catch {
        return { error: "The check could not be made: the server did not answer. Your answer is unchanged; try again in a moment." };
    }
}

export function CheckPanel({ number, answer, shown, running, error, undoable, disabled, canAttach, onCheck, onUseWording, onUndo, onAttach }: {
    number: number;
    answer: Answer;
    shown: ShownCheck | undefined;
    running: boolean;
    error: string;
    undoable: boolean;
    disabled: boolean;
    canAttach: (quote: CheckQuote) => boolean;
    onCheck: () => void;
    onUseWording: (wording: string) => void;
    onUndo: () => void;
    onAttach: (quote: CheckQuote) => void;
}) {
    const hasText = Boolean(answer.text.trim());
    const current = shown ? checkIsCurrent(shown, answer) : false;
    const check = shown?.check;
    return (
        <div className="space-y-2" data-check-panel>
            <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="ghost" disabled={disabled || !hasText || running} onClick={onCheck}
                    title={hasText ? undefined : "Write an answer first"} data-check>
                    {running ? <Loader2 aria-hidden className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : <SearchCheck aria-hidden className="h-3.5 w-3.5" />}
                    {running ? "Checking against the paper…" : shown ? "Check again" : "Check against the paper"}
                </Button>
                {undoable && (
                    <Button type="button" size="sm" variant="ghost" onClick={onUndo} disabled={disabled} data-undo-wording>
                        <RotateCcw aria-hidden className="h-3.5 w-3.5" />Undo
                    </Button>
                )}
            </div>
            {error && <p role="alert" className="text-xs text-red-700 dark:text-red-400" data-check-error>{error}</p>}
            {check && (
                <section className="space-y-3 rounded-md border bg-background p-3 text-sm" aria-label={`Check of your answer to question ${number}`} data-check-result={current ? "current" : "earlier"}>
                    {!current && <p className="text-xs font-medium text-amber-800 dark:text-amber-300" data-check-earlier>About an earlier version of your answer.</p>}
                    {check.quotes.length > 0 ? (
                        <div className="space-y-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">What the paper says</h3>
                            <ul className="space-y-2">
                                {check.quotes.map((quote, index) => (
                                    <li key={index} className={quote.located
                                        ? "flex items-start gap-2 border-l-2 border-emerald-400 pl-2"
                                        : "flex items-start gap-2 border-l-2 border-dashed border-amber-400 pl-2 text-muted-foreground"}
                                        data-check-quote={quote.located ? "located" : "not-located"}>
                                        <Quote aria-hidden className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                        <span className="min-w-0 flex-1 space-y-1">
                                            <span className="block leading-6 [overflow-wrap:anywhere]">“{quote.quote}”</span>
                                            {quote.note && <span className="block text-xs leading-5 text-muted-foreground">{quote.note}</span>}
                                            <span className="block text-xs text-muted-foreground">
                                                {quote.located
                                                    ? `Lines ${quote.located.start_line}–${quote.located.end_line} of the extracted text${quote.located.occurrences > 1 ? ` (first of ${quote.located.occurrences} matches)` : ""}${quote.located.exact ? "" : " (spacing differs there; check it)"}`
                                                    : "Not found in the extracted text; check it in the paper before relying on it."}
                                            </span>
                                            {quote.located && canAttach(quote) && (
                                                <Button type="button" size="sm" variant="outline" className="h-7" disabled={disabled} onClick={() => onAttach(quote)} data-attach-quote>
                                                    <Paperclip aria-hidden className="h-3.5 w-3.5" />Attach as passage
                                                </Button>
                                            )}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                            {!check.extracted_text && <p className="text-xs text-muted-foreground">This paper has no extracted text, so no quotation could be checked against it.</p>}
                        </div>
                    ) : null}
                    {check.not_settled && (
                        <div className="space-y-1">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Not settled by the passage</h3>
                            <p className="leading-6" data-not-settled>{check.not_settled}</p>
                        </div>
                    )}
                    {check.wording && (
                        <div className="space-y-1.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">A wording you could use</h3>
                            <p className="rounded-md bg-muted/40 px-2 py-1.5 leading-6" data-wording>{check.wording}</p>
                            {answer.text.trim() !== check.wording.trim() && (
                                <Button type="button" size="sm" variant="outline" className="h-7" disabled={disabled} onClick={() => onUseWording(check.wording)} data-use-wording>
                                    Use this wording
                                </Button>
                            )}
                            <p className="text-xs text-muted-foreground">It replaces your answer only if you press, and you can edit it after.</p>
                        </div>
                    )}
                    {check.follow_up && (
                        <div className="space-y-1">
                            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Look again</h3>
                            <p className="leading-6" data-follow-up>{check.follow_up}</p>
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
