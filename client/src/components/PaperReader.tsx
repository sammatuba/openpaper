'use client';

import { PdfHighlighterViewer, RenderedHighlightPosition } from '@/components/PdfHighlighterViewer';
import { Button } from '@/components/ui/button';
import { fetchFromApi } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';


import {
    AudioLines,
    Highlighter,
    Lightbulb,
    MessageCircle,
    NotebookPen,
} from 'lucide-react';
import { toast } from "sonner";

import { useAnnotations } from '@/components/pdf-viewer/useAnnotations';
import { useHighlighterHighlights } from '@/components/pdf-viewer/useHighlighterHighlights';

import {
    PaperData,
    PaperHighlight,
    PaperUploadJobStatusResponse,
} from '@/lib/schema';

import { PaperSidebar } from '@/components/PaperSidebar';
import { PaperStatus, PaperStatusEnum } from '@/components/utils/PdfStatus';
import { useAuth } from '@/lib/auth';

import PaperViewSkeleton from '@/components/PaperViewSkeleton';
import ReportSkeleton from '@/components/ReportSkeleton';

import { SidePanelContent } from '@/components/SidePanelContent';
import { useIsMobile } from '@/hooks/use-mobile';
import { Book, Box } from 'lucide-react';

const OverviewTool = {
    name: "Overview",
    label: "Overview",
    icon: Lightbulb,
}

const ChatTool = {
    name: "Chat",
    label: "Show chat",
    icon: MessageCircle,
}

const AnnotationsTool = {
    name: "Annotations",
    label: "All annotations",
    icon: Highlighter,
}

const AudioTool = {
    name: "Audio",
    label: "Audio",
    icon: AudioLines,
}

const NotesTool = {
    name: "Notes",
    label: "Paper notes",
    icon: NotebookPen,
}

const PaperToolset = {
    nav: [
        ChatTool,
        OverviewTool,
        AnnotationsTool,
        NotesTool,
        AudioTool,
    ],
}

export type ReaderMode = "dock" | "focus" | "notes" | "tutor";

interface ProjectReaderOptions {
    mode: ReaderMode;
    pdfUrl?: string | null;
    unavailablePdf: React.ReactNode;
    searchTerm?: string | null;
    onTextSelected: (selection: { text: string; page: number }) => void;
    refreshUrl: () => Promise<string | null>;
}

interface PaperReaderProps {
    id: string;
    initialTool?: string | null;
    uploadJobId?: string | null;
    onToolChange?: (name: string) => void;
    workspace?: ProjectReaderOptions;
}

export function PaperReader({ id, initialTool, uploadJobId, onToolChange, workspace }: PaperReaderProps) {
    const router = useRouter();
    const mode = workspace?.mode;
    const docked = mode === "dock";
    const { user } = useAuth();
    // Keep the PDF mounted while its private tools open and close.
    const [loadTools, setLoadTools] = useState(!docked);
    useEffect(() => { if (!docked) setLoadTools(true); }, [docked]);
    const [paperData, setPaperData] = useState<PaperData | null>(null);
    const [loading, setLoading] = useState(true);

    const {
        highlights,
        setHighlights,
        selectedText,
        setSelectedText,
        tooltipPosition,
        setTooltipPosition,
        setIsAnnotating,
        isAnnotating,
        isHighlightInteraction,
        setIsHighlightInteraction,
        activeHighlight,
        setActiveHighlight,
        addHighlight,
        removeHighlight,
        fetchHighlights
    } = useHighlighterHighlights(id, undefined, loadTools);

    const {
        annotations,
        addAnnotation,
        removeAnnotation,
        updateAnnotation,
        renderAnnotations,
    } = useAnnotations(id, loadTools);

    const [annotationCardsVisible, setAnnotationCardsVisible] = useState(false);
    /** When Annotations side panel is open, compose first note / reply here instead of margin cards */
    const [composeHighlightId, setComposeHighlightId] = useState<string | null>(null);
    const [activeCitationKey, setActiveCitationKey] = useState<string | null>(null);
    const [activeCitationMessageIndex, setActiveCitationMessageIndex] = useState<number | null>(null);
    const [explicitSearchTerm, setExplicitSearchTerm] = useState<string | undefined>(undefined);
    const [isSharing, setIsSharing] = useState(false);
    const [userMessageReferences, setUserMessageReferences] = useState<string[]>([]);
    const [renderedHighlightPositions, setRenderedHighlightPositions] = useState<Map<string, RenderedHighlightPosition>>(new Map());

    // Callback for when PDF highlight overlays are created (for assistant highlights)
    // Merges new positions with existing ones so positions persist even when pages are unloaded
    const handleOverlaysCreated = useCallback((positions: Map<string, RenderedHighlightPosition>) => {
        setRenderedHighlightPositions(prev => {
            const merged = new Map(prev);
            positions.forEach((pos, id) => {
                merged.set(id, pos);
            });
            return merged;
        });
    }, []);

    const [jobId, setJobId] = useState<string | null>(null);
    const [loadingMessage, setLoadingMessage] = useState<string | null>(null);
    const [sidePanelDisplayedText, setSidePanelDisplayedText] = useState('');
    const [elapsedTime, setElapsedTime] = useState(0);

    const [rightSideFunction, setRightSideFunction] = useState<string>('Overview');
    const annotationsPanelActive = rightSideFunction === 'Annotations';
    useEffect(() => {
        if (rightSideFunction !== 'Annotations') {
            setComposeHighlightId(null);
        }
    }, [rightSideFunction]);

    const hasOverview = !!paperData?.summary_citations?.length;
    const toolset = useMemo(() => ({
        nav: PaperToolset.nav.filter(tool => tool.name !== 'Overview' || hasOverview),
    }), [hasOverview]);
    const initialRsfRef = useRef(initialTool?.toLowerCase());
    const [initialized, setInitialized] = useState(false);
    useEffect(() => {
        if (!paperData || initialized) return;
        const requested = initialRsfRef.current;
        const tool = toolset.nav.find(item => item.name.toLowerCase() === requested);
        if (!mode) {
            if (requested === 'tutor') {
                setRightSideFunction('Chat');
                setMobileView('panel');
            } else if (requested === 'read' || requested === 'focus') {
                setRightSideFunction('Read');
            } else {
                setRightSideFunction(tool?.name ?? (hasOverview ? 'Overview' : 'Chat'));
            }
        }
        setInitialized(true);
    }, [paperData, initialized, mode, toolset, hasOverview]);

    useEffect(() => {
        if (!mode) return;
        if (mode === "dock") setExplicitSearchTerm(undefined);
        setRightSideFunction(mode === 'tutor' ? 'Chat' : mode === 'notes' ? 'Notes' : 'Read');
        setMobileView(mode === 'notes' || mode === 'tutor' ? 'panel' : 'reader');
    }, [mode]);

    useEffect(() => {
        if (initialized) onToolChange?.(rightSideFunction.toLowerCase());
    }, [initialized, rightSideFunction, onToolChange]);
    const frame = useRef<HTMLDivElement>(null);
    const [leftPanelWidth, setLeftPanelWidth] = useState(60); // percentage
    const [isDragging, setIsDragging] = useState(false);
    const isMobile = useIsMobile();
    const [mobileView, setMobileView] = useState<'reader' | 'panel'>('reader');

    const showAnnotationCards = annotationCardsVisible;
    const isReadMode = rightSideFunction === 'Read';

    /** Auto-narrow side panel while annotating with a margin card visible.
     *  Skip when the annotation is routed to the Annotations side panel (no margin card). */
    const ANNOTATE_MIN_PDF_WIDTH = 70; // %
    const preAnnotateWidthRef = useRef<number | null>(null);
    const annotationGoesToSidePanel = !showAnnotationCards && annotationsPanelActive;
    useEffect(() => {
        const shouldWiden = isAnnotating && !isReadMode && !annotationGoesToSidePanel;
        if (shouldWiden && preAnnotateWidthRef.current === null) {
            // Turn on annotation card visibility so the new card is seen
            if (!annotationCardsVisible) {
                setAnnotationCardsVisible(true);
            }
            preAnnotateWidthRef.current = leftPanelWidth;
            if (leftPanelWidth < ANNOTATE_MIN_PDF_WIDTH) {
                setLeftPanelWidth(ANNOTATE_MIN_PDF_WIDTH);
            }
        } else if (!shouldWiden && preAnnotateWidthRef.current !== null) {
            setLeftPanelWidth(preAnnotateWidthRef.current);
            preAnnotateWidthRef.current = null;
        }
    // leftPanelWidth, annotationCardsVisible intentionally excluded — only read on transition
    }, [isAnnotating, isReadMode, annotationGoesToSidePanel]);

    /** Tracks the last non-Read panel so we can restore it when exiting focus mode. */
    const lastNonReadFunctionRef = useRef<string>('Chat');
    const prevRightSideRef = useRef(rightSideFunction);
    /** Tracks annotation card visibility before entering Read mode so it can be restored on exit. */
    const preReadAnnotationCardsRef = useRef<boolean>(false);
    useEffect(() => {
        if (rightSideFunction === 'Read' && prevRightSideRef.current !== 'Read') {
            preReadAnnotationCardsRef.current = annotationCardsVisible;
        }
        if (prevRightSideRef.current !== 'Read') {
            lastNonReadFunctionRef.current = prevRightSideRef.current;
        }
        prevRightSideRef.current = rightSideFunction;
    // annotationCardsVisible intentionally excluded — only read on transition into Read mode
    }, [rightSideFunction]);

    const handleToggleReadMode = useCallback(() => {
        if (isReadMode) {
            const target = lastNonReadFunctionRef.current;
            const validTools = toolset.nav.map(t => t.name);
            setRightSideFunction(validTools.includes(target) ? target : 'Chat');
            setAnnotationCardsVisible(preReadAnnotationCardsRef.current);
        } else {
            setRightSideFunction('Read');
        }
    }, [isReadMode, toolset.nav]);

    /** Side-panel function buttons act as toggles: clicking the already-active
     *  one collapses the panel (focus mode); clicking another opens it. On
     *  desktop "collapse" means focus/Read mode; on mobile it returns to the
     *  reader view. */
    const handleSelectFunction = useCallback((name: string) => {
        if (name === rightSideFunction) {
            if (isMobile) {
                setMobileView('reader');
            } else {
                setRightSideFunction('Read');
            }
            return;
        }
        // Opening a panel from focus mode restores the pre-Read annotation card
        // visibility, matching the Read-mode toggle.
        if (isReadMode) {
            setAnnotationCardsVisible(preReadAnnotationCardsRef.current);
        }
        setRightSideFunction(name);
    }, [rightSideFunction, isReadMode, isMobile]);

    const prevMobileViewRef = useRef<'reader' | 'panel'>(mobileView);
    const mobileReaderInitialHideRef = useRef(false);
    useEffect(() => {
        if (!isMobile) {
            prevMobileViewRef.current = mobileView;
            return;
        }
        const prev = prevMobileViewRef.current;
        if (mobileView === 'reader' && prev === 'panel') {
            setAnnotationCardsVisible(false);
        }
        if (mobileView === 'reader' && !mobileReaderInitialHideRef.current) {
            mobileReaderInitialHideRef.current = true;
            setAnnotationCardsVisible(false);
        }
        prevMobileViewRef.current = mobileView;
    }, [isMobile, mobileView]);

    useEffect(() => {
        if (jobId) {
            const timer = setInterval(() => {
                setElapsedTime(prevTime => prevTime + 1);
            }, 1000);
            return () => clearInterval(timer);
        } else {
            setElapsedTime(0); // Reset timer when job is done
        }
    }, [jobId]);


    useEffect(() => {
        if (!jobId) {
            setSidePanelDisplayedText('');
            return;
        }
        if (!loadingMessage) {
            setSidePanelDisplayedText('Processing your paper...');
            return;
        }

        let charIndex = 0;
        setSidePanelDisplayedText('');

        const typingInterval = setInterval(() => {
            if (charIndex < loadingMessage.length) {
                setSidePanelDisplayedText(loadingMessage.slice(0, charIndex + 1));
                charIndex++;
            } else {
                clearInterval(typingInterval);
            }
        }, 50); // 50ms per character for smooth typing

        return () => clearInterval(typingInterval);
    }, [loadingMessage, jobId]);

    useEffect(() => {
        const jobIdFromUrl = uploadJobId;
        if (jobIdFromUrl) {
            setJobId(jobIdFromUrl);
            pollJobStatus(jobIdFromUrl);
        }
    }, []);

    const pollJobStatus = async (jobId: string) => {
        try {
            const response: PaperUploadJobStatusResponse = await fetchFromApi(`/api/paper/upload/status/${jobId}`);
            setLoadingMessage(response.celery_progress_message);

            if (response.status === 'completed') {
                setJobId(null);
            } else if (response.status === 'failed') {
                setJobId(null);
                toast.error("Failed to process your paper", {
                    description: response.error_message ?? "There was an error indexing your paper. Please try uploading again.",
                    duration: 10000,
                    action: {
                        label: "Go Home",
                        onClick: () => router.push('/'),
                    },
                });
            } else {
                setTimeout(() => pollJobStatus(jobId), 2000);
            }
        } catch (error) {
            console.error('Error polling job status:', error);
        }
    };

    // Add this function to handle citation clicks
    const handleCitationClick = useCallback((key: string, messageIndex: number) => {
        setActiveCitationKey(key);
        setActiveCitationMessageIndex(messageIndex);

        // Scroll to the citation
        const element = document.getElementById(`citation-${key}-${messageIndex}`);
        if (element) {

            const refValueElement = document.getElementById(`citation-ref-${key}-${messageIndex}`);
            if (refValueElement) {
                const refValueText = refValueElement.innerText;
                let searchTerm = refValueText.replace(/^\[\^(\d+|[a-zA-Z]+)\]/, '').trim();

                // Only remove quotes if the text is actually wrapped in quotes
                if ((searchTerm.startsWith('"') && searchTerm.endsWith('"')) ||
                    (searchTerm.startsWith("'") && searchTerm.endsWith("'"))) {
                    searchTerm = searchTerm.substring(1, searchTerm.length - 1);
                }
                setExplicitSearchTerm(searchTerm);
            }
        }

        // Clear the highlight after a few seconds
        setTimeout(() => setActiveCitationKey(null), 3000);
    }, []);

    const handleCitationClickFromSummary = useCallback((citationKey: string, messageIndex: number) => {
        const citationIndex = parseInt(citationKey);
        setActiveCitationKey(citationKey);
        setActiveCitationMessageIndex(messageIndex);

        // Look up the citations terms from the citationKey
        const citationMatch = paperData?.summary_citations?.find(c => c.index === citationIndex);
        setExplicitSearchTerm(citationMatch ? citationMatch.text : citationKey);

        // Clear the highlight after a few seconds
        setTimeout(() => setActiveCitationKey(null), 3000);
    }, [paperData?.summary_citations]);

    const handleHighlightClick = useCallback((highlight: PaperHighlight) => {
        setActiveHighlight(highlight);
        // Position-backed highlights: PdfHighlighterViewer scrolls via scrollToHighlight only.
        // Do not set explicitSearchTerm — it triggers usePdfSearch goToMatch(0) (first occurrence)
        // and fights correct alignment when raw_text appears multiple times.
        if (highlight.raw_text && !highlight.position) {
            setExplicitSearchTerm(highlight.raw_text);
        } else {
            setExplicitSearchTerm(undefined);
        }
    }, []);



    useEffect(() => {
        if (activeHighlight) {
            // Only open the associated annotation view if the highlight is from the assistant to reduce some user confusion?
            if (activeHighlight.role === 'assistant') {
                setRightSideFunction('Annotations');
            }
        }
    }, [activeHighlight]);

    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (!isDragging) return;

            const rect = frame.current?.getBoundingClientRect();
            if (!rect?.width) return;
            const newLeftWidth = ((e.clientX - rect.left) / rect.width) * 100;

            // Constrain between 30% and 80%
            const constrainedWidth = Math.min(Math.max(newLeftWidth, 30), 80);
            setLeftPanelWidth(constrainedWidth);
        };

        const handleMouseUp = () => {
            setIsDragging(false);
            document.body.style.cursor = 'default';
            document.body.style.userSelect = 'auto';
        };

        if (isDragging) {
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
            document.addEventListener('mousemove', handleMouseMove);
            document.addEventListener('mouseup', handleMouseUp);
        }

        return () => {
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        };
    }, [isDragging]);

    useEffect(() => {
        // Only fetch data when id is available
        if (!id || !loadTools) return;

        async function fetchPaper() {
            try {
                const response: PaperData = await fetchFromApi(`/api/paper?id=${id}`);
                setPaperData(response);
            } catch (error) {
                console.error('Error fetching paper:', error);
            } finally {
                setLoading(false);
            }
        }

        if (jobId) return;

        void fetchPaper();
    }, [id, jobId, loadTools]);

    useEffect(() => {
        if (userMessageReferences.length > 0) {
            setRightSideFunction('Chat');
        }
    }, [userMessageReferences]);

    const matchesCurrentCitation = useCallback((key: string, messageIndex: number) => {
        return activeCitationKey === key.toString() && activeCitationMessageIndex === messageIndex;
    }, [activeCitationKey, activeCitationMessageIndex]);


    const refreshPdfUrl = useCallback(async (): Promise<string | null> => {
        try {
            const response: PaperData = await fetchFromApi(`/api/paper?id=${id}`);
            if (response.file_url) {
                setPaperData(response);
                return response.file_url;
            }
            return null;
        } catch (error) {
            console.error('Error refreshing PDF URL:', error);
            return null;
        }
    }, [id]);

    const handleShare = useCallback(async () => {
        if (!id || !paperData || isSharing) return;
        setIsSharing(true);
        try {
            const response = await fetchFromApi(`/api/paper/share?id=${id}`, {
                method: 'POST',
            });
            setPaperData(prev => prev ? { ...prev, share_id: response.share_id, is_public: response.is_public } : null);
            const shareUrl = `${window.location.origin}/paper/share/${response.share_id}`;
            await navigator.clipboard.writeText(shareUrl);
            toast.success("Sharing link copied to clipboard!");
        } catch (error) {
            console.error('Error sharing paper:', error);
            toast.error("Failed to share paper.");
        } finally {
            setIsSharing(false);
        }
    }, [id, paperData, isSharing]);

    const handleUnshare = useCallback(async () => {
        if (!id || !paperData || !paperData.is_public || isSharing) return;
        setIsSharing(true);
        try {
            const response = await fetchFromApi(`/api/paper/unshare?id=${id}`, {
                method: 'POST',
            });
            setPaperData(prev => prev ? { ...prev, share_id: response.share_id, is_public: response.is_public } : null);
            toast.success("Paper is now private.");
        } catch (error) {
            console.error('Error unsharing paper:', error);
            toast.error("Failed to make paper private.");
        } finally {
            setIsSharing(false);
        }
    }, [id, paperData, isSharing]);

    const handleStatusChange = useCallback((status: PaperStatus) => {
        try {
            const url = `/api/paper/status?status=${status}&paper_id=${id}`;
            fetchFromApi(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            });
            setPaperData(prev => prev ? { ...prev, status: status } : null);
            if (status === PaperStatusEnum.COMPLETED) {
                toast.success(
                    "Completed reading! 🎉",
                    {
                        description: `Congrats on finishing ${paperData?.title}!`,
                        duration: 5000,
                    }
                )
            }
        } catch (error) {
            console.error('Error updating paper status:', error);
            toast.error("Failed to update paper status.");
        }
    }, [id, paperData]);

    const onAnnotateViaSidePanel = useCallback((payload: { highlightId: string }) => {
        setComposeHighlightId(payload.highlightId);
    }, []);

    const onComposeHighlightDismiss = useCallback(
        (cancelledHighlightId?: string | null) => {
            setComposeHighlightId(null);
            setIsAnnotating(false);
            // End PDF "selected" emphasis when compose closes — otherwise activeHighlightStore
            // stays set and the paragraph keeps the active (0.4) tint after Save.
            setActiveHighlight(null);
            if (cancelledHighlightId == null || cancelledHighlightId === '') return;
            if (annotations.some((a) => a.highlight_id === cancelledHighlightId)) return;
            const h = highlights.find((x) => x.id === cancelledHighlightId);
            if (h) removeHighlight(h);
        },
        [annotations, highlights, removeHighlight, setActiveHighlight]
    );

    if (!workspace && loading) return <PaperViewSkeleton />;

    if (!workspace && !paperData) return <div>Paper not found</div>;

    const sidePanelProps = paperData && {
        startInTutor: mode === 'tutor' || initialRsfRef.current === 'tutor',
        rightSideFunction,
        paperData,
        annotations,
        highlights,
        handleHighlightClick,
        activeHighlight,
        isSharing,
        handleShare,
        handleUnshare,
        id,
        matchesCurrentCitation,
        handleCitationClickFromSummary,
        setRightSideFunction,
        setExplicitSearchTerm,
        handleCitationClick,
        userMessageReferences,
        setUserMessageReferences,
        renderedHighlightPositions,
        composeHighlightId,
        onComposeHighlightDismiss,
        addAnnotation,
    };

    const pdfUrl = workspace ? workspace.pdfUrl : paperData?.file_url;
    const showPdf = docked || !isMobile || mobileView === 'reader';
    const showPanel = !docked && (isMobile ? mobileView === 'panel' : !isReadMode);
    return (
        <div ref={frame} className="flex h-full min-h-0 w-full flex-col">
            <div className="relative flex min-h-0 flex-1">
                <div hidden={!showPdf} className="min-w-0 h-full" style={{ width: showPanel && !isMobile ? `${leftPanelWidth}%` : '100%' }}>
                    {pdfUrl ? (
                        <PdfHighlighterViewer
                            pdfUrl={pdfUrl}
                            explicitSearchTerm={(docked ? workspace?.searchTerm : explicitSearchTerm ?? workspace?.searchTerm) ?? undefined}
                            setUserMessageReferences={setUserMessageReferences}
                            setSelectedText={setSelectedText}
                            setTooltipPosition={setTooltipPosition}
                            isAnnotating={isAnnotating}
                            setIsAnnotating={setIsAnnotating}
                            setIsHighlightInteraction={setIsHighlightInteraction}
                            isHighlightInteraction={isHighlightInteraction}
                            highlights={highlights}
                            selectedText={selectedText}
                            tooltipPosition={tooltipPosition}
                            setActiveHighlight={setActiveHighlight}
                            activeHighlight={activeHighlight}
                            addHighlight={addHighlight}
                            loadHighlights={fetchHighlights}
                            removeHighlight={removeHighlight}
                            renderAnnotations={renderAnnotations}
                            annotations={annotations}
                            setHighlights={setHighlights}
                            handleStatusChange={docked ? undefined : handleStatusChange}
                            paperStatus={paperData?.status}
                            onOverlaysCreated={handleOverlaysCreated}
                            onRefreshUrl={workspace?.refreshUrl ?? refreshPdfUrl}
                            onTextSelected={workspace?.onTextSelected}
                            addAnnotation={addAnnotation}
                            updateAnnotation={updateAnnotation}
                            removeAnnotation={removeAnnotation}
                            currentUser={user}
                            showAnnotationCards={showAnnotationCards}
                            onToggleAnnotationCards={docked ? undefined : () =>
                                setAnnotationCardsVisible((v) => !v)
                            }
                            annotationsPanelActive={annotationsPanelActive}
                            onAnnotateViaSidePanel={onAnnotateViaSidePanel}
                            sidePanelOpen={!docked && rightSideFunction !== 'Read'}
                            isReadMode={isReadMode}
                            onToggleReadMode={docked || isMobile ? undefined : handleToggleReadMode}
                        />
                    ) : workspace?.unavailablePdf}
                </div>
                {showPanel && !isMobile && <div className="w-2 shrink-0 cursor-col-resize border-x bg-muted/30 hover:bg-accent"
                    onMouseDown={event => { event.preventDefault(); setIsDragging(true); }} />}
                {loadTools && (
                    <div className={showPanel ? "relative flex min-w-0 flex-1" : "hidden"}>
                        {jobId ? <div className="w-full"><p role="status" className="p-4 text-sm">{sidePanelDisplayedText} {elapsedTime}s</p><ReportSkeleton /></div>
                            : sidePanelProps ? <SidePanelContent {...sidePanelProps} active={showPanel} />
                            : <p role="status" className="p-4 text-sm">{loading ? 'Loading paper tools...' : 'Paper tools are unavailable.'}</p>}
                    </div>
                )}
                {!docked && loadTools && (!isMobile || showPanel) && <PaperSidebar
                    rightSideFunction={rightSideFunction}
                    setRightSideFunction={handleSelectFunction}
                    PaperToolset={toolset}
                    showAnnotationCards={showAnnotationCards}
                    onToggleAnnotationCards={isMobile ? () => setAnnotationCardsVisible(v => !v) : undefined}
                />}
            </div>
            {isMobile && !docked && <div className="flex shrink-0 justify-around border-t py-1">
                <Button variant="ghost" aria-pressed={showPdf} onClick={() => setMobileView('reader')}><Book size={18} />Reader</Button>
                <Button variant="ghost" aria-pressed={showPanel} onClick={() => {
                    if (isReadMode) setRightSideFunction('Chat');
                    setMobileView('panel');
                }}><Box size={18} />Tools</Button>
            </div>}
        </div>
    );
}
