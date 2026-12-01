"use client";

import Link from "next/link";
import { useEffect } from "react";
import { BookOpen, CheckCircle2, Circle, CircleDot, Loader2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { readingLine, statusLabel } from "@/lib/reading";
import { Button } from "@/components/ui/button";
import { useProjectWorkspace } from "@/components/project/ProjectWorkspaceProvider";
import { useInvestigation } from "@/components/project/InvestigationProvider";
import { CompareReadings } from "./CompareReadings";
import { useReadings } from "./ReadingsProvider";

// The project's papers under the research question, each with where the reader
// stands with it. Reading comes first: a position is formed after it, not before.
export function ReadList() {
    const { projectId, papers, isPapersLoading, papersError, openAddPapers } = useProjectWorkspace();
    const { document: doc, loaded: investigationLoaded } = useInvestigation();
    const { byPaper, readings, loaded, failed, refresh } = useReadings();
    // A guide left a moment ago may have saved on the way out; the list asks again when it opens.
    useEffect(() => { void refresh(); }, [refresh]);
    const question = doc.case.question.trim();
    const base = `/projects/${projectId}`;

    const completed = papers.filter(paper => byPaper.get(paper.id)?.status === "read");

    return (
        <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 sm:px-6">
            <header className="space-y-2">
                <h1 className="text-2xl font-semibold tracking-tight">Read</h1>
                <p className="text-sm leading-6 text-muted-foreground">
                    Read each paper on its own terms before deciding what it means for the question. Six questions go
                    with every paper; your answers stay with it, in your words, with the passages they rest on.
                </p>
                <div className="rounded-md border bg-muted/30 px-3 py-2" data-read-question>
                    <p className="text-xs font-medium text-muted-foreground">Research question</p>
                    <p className="text-sm leading-6 [overflow-wrap:anywhere]">
                        {question || (investigationLoaded
                            ? <span className="text-muted-foreground">Not stated yet. You can read first and state it in Overview after.</span>
                            : <span className="text-muted-foreground">Loading…</span>)}
                    </p>
                </div>
            </header>

            <section aria-labelledby="read-papers-heading" className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 id="read-papers-heading" className="text-base font-semibold">Papers</h2>
                    {loaded && papers.length > 0 && (
                        <p className="text-sm text-muted-foreground" data-reading-line>{readingLine(readings, papers.map(paper => paper.id))}.</p>
                    )}
                </div>
                {failed && !loaded && (
                    <p role="status" className="text-sm text-yellow-800 dark:text-yellow-300">
                        Your reading records could not be loaded. Opening a paper will try again.
                    </p>
                )}
                {!papers.length && isPapersLoading ? (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 aria-hidden className="h-4 w-4 animate-spin" />Loading papers…</p>
                ) : !papers.length && papersError ? (
                    <p role="alert" className="text-sm text-destructive">The papers could not be loaded. {papersError.message}</p>
                ) : !papers.length ? (
                    <div className="space-y-3 rounded-md border border-dashed p-4" data-read-empty>
                        <p className="text-sm leading-6">This project has no papers yet. Add the ones the question rests on, then read them here.</p>
                        <Button type="button" onClick={() => openAddPapers()}><Plus aria-hidden className="h-4 w-4" />Add papers</Button>
                    </div>
                ) : (
                    <ul className="divide-y rounded-md border" data-read-list>
                        {papers.map(paper => {
                            const summary = loaded ? byPaper.get(paper.id) : undefined; // Nothing from a stale or failed list is shown as current.
                            const status = summary?.status ?? "not_started";
                            const Icon = status === "read" ? CheckCircle2 : status === "reading" ? CircleDot : Circle;
                            return (
                                <li key={paper.id}>
                                    <Link
                                        href={`${base}/read/${paper.id}`}
                                        data-read-paper={paper.id}
                                        data-status={loaded ? status : "unknown"}
                                        className="flex items-start gap-3 px-3 py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
                                    >
                                        <Icon aria-hidden className={cn("mt-0.5 h-4 w-4 shrink-0", status === "read" ? "text-green-700 dark:text-green-400" : status === "reading" ? "text-blue-600" : "text-muted-foreground")} />
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-sm font-medium leading-5 [overflow-wrap:anywhere]">{paper.title || "Untitled paper"}</span>
                                            <span className="block text-xs leading-5 text-muted-foreground">
                                                {loaded ? statusLabel(summary) : failed ? "Reading state unavailable" : "…"}
                                                {summary && summary.passages > 0 ? ` · ${summary.passages} ${summary.passages === 1 ? "passage" : "passages"}` : ""}
                                            </span>
                                        </span>
                                        <BookOpen aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                                    </Link>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
            {loaded && completed.length >= 2 && <CompareReadings key={projectId} papers={completed} />}
        </div>
    );
}
