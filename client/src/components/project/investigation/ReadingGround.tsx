"use client";

import Link from "next/link";
import { useMemo } from "react";
import { BookOpen } from "lucide-react";
import { grounding, groundingLine, uncaptured } from "@/lib/grounding";
import type { Grounding } from "@/lib/grounding";
import { readCount, readingLine } from "@/lib/reading";
import { cn } from "@/lib/utils";
import { useProjectWorkspace } from "@/components/project/ProjectWorkspaceProvider";
import { useInvestigation } from "@/components/project/InvestigationProvider";
import { useReadings } from "@/components/project/reading/ReadingsProvider";

// Reading comes before position. These say how much of the project's reading stands behind what
// is written, and put the papers one step away. "Read" is the reader's own declaration, from their
// reading records; when those cannot be loaded, the count falls back to findings captured from a
// paper, and nothing is said to be read.

/**
 * The findings count, and whether it can be trusted. It is known only when the investigation and
 * the paper list are both in hand: while either is loading or has failed, a zero would be a guess.
 */
export function useGrounding(): { ground: Grounding; known: boolean } {
    const { papers, isPapersLoading, papersError } = useProjectWorkspace();
    const { document: doc, loaded } = useInvestigation();
    const ground = useMemo(() => grounding(doc, papers), [doc, papers]);
    return { ground, known: loaded && !(!papers.length && (isPapersLoading || !!papersError)) };
}

/** How many of the project's papers the reader has marked read; `known` only with the records in. */
export function useReadCount(): { read: number; papers: number; known: boolean; unread: string[] } {
    const { papers, isPapersLoading, papersError } = useProjectWorkspace();
    const { readings, loaded } = useReadings();
    return useMemo(() => {
        const ids = papers.map(paper => paper.id);
        const read = new Set(readings.filter(item => item.status === "read").map(item => item.paper_id));
        return {
            read: readCount(readings, ids),
            papers: ids.length,
            known: loaded && !(!papers.length && (isPapersLoading || !!papersError)),
            unread: ids.filter(id => !read.has(id)),
        };
    }, [papers, readings, loaded, isPapersLoading, papersError]);
}

/** "Read 2 of 9 papers · findings captured from 3", the findings line alone without reading records, or nothing while neither is known. */
export function GroundingLine({ className, prefix }: { className?: string; prefix?: string }) {
    const { ground, known } = useGrounding();
    const reading = useReadCount();
    const { papers } = useProjectWorkspace();
    const { readings } = useReadings();
    if (reading.known) {
        const findings = known && ground.drawn ? ` · findings captured from ${ground.drawn}` : "";
        return (
            <span data-reading={`${reading.read}/${reading.papers}`} data-grounding={known ? `${ground.drawn}/${ground.papers}` : undefined} className={className}>
                {prefix}{readingLine(readings, papers.map(paper => paper.id))}{findings}.
            </span>
        );
    }
    if (!known) return null;
    return <span data-grounding={`${ground.drawn}/${ground.papers}`} className={className}>{prefix}{groundingLine(ground)}.</span>;
}

const SHOWN = 5;

/**
 * The papers to read next: those not marked read, or, without reading records, those nothing has
 * been captured from, or every paper while that is not known. Each opens on the Read route, with
 * the six questions and the paper beside them. Renders nothing when there is none to list.
 */
export function PapersToRead({ className, onOpen }: { className?: string; onOpen?: () => void }) {
    const { projectId, papers } = useProjectWorkspace();
    const { ground, known } = useGrounding();
    const reading = useReadCount();
    const mode = reading.known ? "unread" : known ? "uncaptured" : "all";
    const list = mode === "unread" ? papers.filter(paper => reading.unread.includes(paper.id))
        : mode === "uncaptured" ? uncaptured(ground, papers) : papers;
    if (!list.length) return null;
    const more = list.length - SHOWN;
    const heading = mode === "unread" ? (reading.read ? "Not read yet" : "Open one to start")
        : mode === "uncaptured" ? (ground.drawn ? "Nothing captured from these yet" : "Open one to start") : "Papers in this project";
    return (
        <div className={cn("space-y-1.5", className)} data-papers-to-read={mode}>
            <p className="text-xs font-medium text-muted-foreground">{heading}</p>
            <ul className="space-y-0.5">
                {list.slice(0, SHOWN).map(paper => (
                    <li key={paper.id}>
                        <Link href={`/projects/${projectId}/read/${paper.id}`} onClick={() => onOpen?.()} aria-label={`Read ${paper.title || "untitled paper"}`}
                            className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm leading-5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                            <BookOpen aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                            <span className="min-w-0 [overflow-wrap:anywhere]">{paper.title || "Untitled paper"}</span>
                        </Link>
                    </li>
                ))}
            </ul>
            {more > 0 && <p className="text-xs leading-5 text-muted-foreground">and {more} more in <Link className="underline underline-offset-2" href={`/projects/${projectId}/read`}>Read</Link>.</p>}
        </div>
    );
}
