"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { FileText, Loader2, Maximize2, PanelsTopLeft, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PaperItem } from "@/lib/schema";
import { PaperNoteDraftsProvider } from "@/components/PaperNoteDrafts";
import { PaperReader } from "@/components/PaperReader";
import { CitePaperButton } from "@/components/CitePaperButton";
import { Button } from "@/components/ui/button";
import { ProjectPaperPreview } from "@/components/ProjectPaperPreview";
import { useProjectWorkspace } from "@/components/project/ProjectWorkspaceProvider";

// On-demand reading pane: papers opened from the rail or citation clicks stack
// up as tabs here, so reading never navigates away from the chat.
export function ReaderPanel() {
    return <PaperNoteDraftsProvider><ReaderTabs /></PaperNoteDraftsProvider>;
}

function ReaderTabs() {
    const {
        papers,
        openPaperIds,
        activePaperId,
        readerSearchTerm,
        readerMode,
        setReaderMode,
        rightPanel,
        activatePaper,
        closePaper,
        closeReader,
        projectId,
    } = useProjectWorkspace();
    // On the Read route the questions are the page and the paper is what is read: it gets the wider side.
    const reading = (usePathname() ?? "").startsWith(`/projects/${projectId}/read/`);

    const openPapers = openPaperIds
        .map((id) => papers.find((p) => p.id === id))
        .filter((p) => p !== undefined);
    const activePaper = openPapers.find((p) => p.id === activePaperId) ?? null;

    if (openPapers.length === 0) {
        return null;
    }

    return (
        // Kept mounted (CSS-hidden) while the artifacts pane has the slot, so
        // PDF scroll position survives switching back.
        <div
            role="region" aria-label="Project paper reader"
            data-reader-mode={readerMode}
            data-reader-wide={reading || undefined}
            className={cn(
                "workspace-panel flex-col bg-background",
                rightPanel === "reader" ? "flex" : "hidden",
                readerMode !== "dock"
                    ? "fixed inset-0 z-40 md:static md:z-auto md:flex-1 md:min-w-0"
                    : reading
                    ? "fixed inset-0 z-40 md:static md:z-auto md:w-[58%] md:min-w-[420px] md:max-w-[1100px] md:shrink-0 md:border-l"
                    : "fixed inset-0 z-40 md:static md:z-auto md:w-[46%] md:min-w-[420px] md:max-w-[760px] md:shrink-0 md:border-l",
            )}
        >
            {/* Tabs of open papers */}
            <div className="flex shrink-0 items-center gap-1 border-b bg-muted/30 px-2 py-1.5">
                <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                    {openPapers.map((paper) => {
                        const isActive = paper.id === activePaperId;
                        return (
                            <div
                                key={paper.id}
                                className={cn(
                                    "flex max-w-[200px] shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs transition-colors",
                                    isActive
                                        ? "border bg-background font-medium shadow-sm"
                                        : "border border-transparent text-muted-foreground hover:bg-accent",
                                )}
                            >
                                <button type="button" className="flex min-w-0 items-center gap-1.5" aria-pressed={isActive} onClick={() => { if (!isActive) activatePaper(paper.id); }}>
                                    <FileText
                                    className={cn("h-3 w-3 shrink-0", isActive ? "text-blue-500" : "text-muted-foreground/70")}
                                    aria-hidden
                                />
                                    <span className="truncate">{paper.title}</span>
                                </button>
                                <button
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        closePaper(paper.id);
                                    }}
                                    className="shrink-0 rounded-sm p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                                    aria-label={`Close ${paper.title}`}
                                >
                                    <X className="h-3 w-3" />
                                </button>
                            </div>
                        );
                    })}
                </div>
                {activePaper?.is_owner && readerMode === "dock" && <>
                    <CitePaperButton paper={[activePaper]} minimalist />
                    <Button variant="ghost" size="sm" onClick={() => setReaderMode("notes")}>Notes</Button>
                </>}
                <Button variant="outline" size="sm" onClick={() => setReaderMode(readerMode === "dock" ? "focus" : "dock")}>
                    {readerMode === "dock" ? <><Maximize2 aria-hidden />Focus</> : <><PanelsTopLeft aria-hidden />Dock</>}
                </Button>
                <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 shrink-0"
                    onClick={closeReader}
                    aria-label="Close reader"
                >
                    <X className="h-4 w-4" /><span className="sr-only">Back to investigation</span>
                </Button>
            </div>
            {/* Active paper */}
            <div className="min-h-0 flex-1">
                {activePaper && <ProjectPaperPane key={activePaper.id} paper={activePaper} searchTerm={readerSearchTerm} />}
            </div>
        </div>
    );
}

function ProjectPaperPane({ paper, searchTerm }: { paper: PaperItem; searchTerm: string | null }) {
    const { projectId, reportSelection, readerMode, refreshPaperUrl } = useProjectWorkspace();
    const [attempt, setAttempt] = useState(0);
    const [failed, setFailed] = useState(false);
    const refreshUrl = useCallback(() => refreshPaperUrl(paper.id), [paper.id, refreshPaperUrl]);
    useEffect(() => {
        if (paper.file_url) return;
        let active = true;
        setFailed(false);
        refreshUrl().then(url => { if (active && !url) setFailed(true); });
        return () => { active = false; };
    }, [paper.file_url, refreshUrl, attempt]);
    const onTextSelected = useCallback(
        ({ text, page }: { text: string; page: number }) => reportSelection({ paperId: paper.id, text, page: page || null }),
        [paper.id, reportSelection],
    );
    const unavailablePdf = <div role="status" className="flex h-full items-center justify-center gap-2 text-sm">
        {failed ? <>The PDF could not be opened.<Button size="sm" variant="outline" onClick={() => setAttempt(value => value + 1)}>Retry</Button></>
            : <><Loader2 aria-hidden className="h-5 w-5 animate-spin" />Opening PDF...</>}
    </div>;
    if (paper.is_owner) {
        return <PaperReader id={paper.id} workspace={{ mode: readerMode, pdfUrl: paper.file_url, unavailablePdf, searchTerm, onTextSelected, refreshUrl }} />;
    }
    return paper.file_url
        ? <ProjectPaperPreview paper={paper} projectId={projectId} searchTerm={searchTerm} onTextSelected={onTextSelected} />
        : unavailablePdf;
}
