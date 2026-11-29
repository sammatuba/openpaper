"use client";

import { useMemo } from "react";
import { BookOpen } from "lucide-react";
import { grounding, groundingLine, uncaptured } from "@/lib/grounding";
import type { Grounding } from "@/lib/grounding";
import { cn } from "@/lib/utils";
import { useProjectWorkspace } from "@/components/project/ProjectWorkspaceProvider";
import { useInvestigation } from "@/components/project/InvestigationProvider";

// Reading comes before position. These say how much of the project's reading stands behind what
// is written, and put the papers one step away. What is counted is findings captured from a
// paper: the project holds no other record of reading yet, so nothing here says "read".

/**
 * The count, and whether it can be trusted. It is known only when the investigation and the paper
 * list are both in hand: while either is loading or has failed, a count of zero would be a guess.
 */
export function useGrounding(): { ground: Grounding; known: boolean } {
    const { papers, isPapersLoading, papersError } = useProjectWorkspace();
    const { document: doc, loaded } = useInvestigation();
    const ground = useMemo(() => grounding(doc, papers), [doc, papers]);
    return { ground, known: loaded && !(!papers.length && (isPapersLoading || !!papersError)) };
}

/** "Findings captured from 2 of 9 papers", or nothing while it is not known. */
export function GroundingLine({ className, prefix }: { className?: string; prefix?: string }) {
    const { ground, known } = useGrounding();
    if (!known) return null;
    return <span data-grounding={`${ground.drawn}/${ground.papers}`} className={className}>{prefix}{groundingLine(ground)}.</span>;
}

const SHOWN = 5;

/**
 * The papers to open next: those nothing has been captured from, or every paper while that is not
 * known. Each opens in the reader beside the page. Renders nothing when there is none to list.
 */
export function PapersToRead({ className, onOpen }: { className?: string; onOpen?: () => void }) {
    const { papers, openPaper } = useProjectWorkspace();
    const { ground, known } = useGrounding();
    const list = known ? uncaptured(ground, papers) : papers;
    if (!list.length) return null;
    const more = list.length - SHOWN;
    return (
        <div className={cn("space-y-1.5", className)} data-papers-to-read={known ? "uncaptured" : "all"}>
            <p className="text-xs font-medium text-muted-foreground">{known ? (ground.drawn ? "Nothing captured from these yet" : "Open one to start") : "Papers in this project"}</p>
            <ul className="space-y-0.5">
                {list.slice(0, SHOWN).map(paper => (
                    <li key={paper.id}>
                        <button type="button" onClick={() => { openPaper(paper); onOpen?.(); }} aria-label={`Read ${paper.title || "untitled paper"}`}
                            className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm leading-5 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
                            <BookOpen aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-blue-500" />
                            <span className="min-w-0 [overflow-wrap:anywhere]">{paper.title || "Untitled paper"}</span>
                        </button>
                    </li>
                ))}
            </ul>
            {more > 0 && <p className="text-xs leading-5 text-muted-foreground">and {more} more in the Papers list.</p>}
        </div>
    );
}
