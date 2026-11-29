"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { investigationRequest } from "@/lib/investigation";
import { subscribeInvestigationSession } from "@/lib/investigation-snapshot";
import type { ReadingSummary } from "@/lib/reading";
import { useProjectWorkspace } from "@/components/project/ProjectWorkspaceProvider";

// The signed-in reader's reading state for each paper in the project, loaded once
// for every project route. A paper with no entry is not started. When the list
// cannot be loaded, `failed` is set and nothing is guessed from it.

type ReadingsValue = {
    readings: ReadingSummary[];
    loaded: boolean;
    failed: boolean;
    byPaper: ReadonlyMap<string, ReadingSummary>;
    /** Records a paper's state after a save on this page. */
    remember: (summary: ReadingSummary) => void;
    refresh: () => Promise<void>;
};

const ReadingsContext = createContext<ReadingsValue | null>(null);

const OUTSIDE: ReadingsValue = {
    readings: [], loaded: false, failed: true, byPaper: new Map(), remember: () => undefined, refresh: async () => undefined,
};

/** Outside a project the readings are unknown, which every caller already handles. */
export function useReadings(): ReadingsValue {
    return useContext(ReadingsContext) ?? OUTSIDE;
}

export function ReadingsProvider({ children }: { children: ReactNode }) {
    const { projectId, projectDenied } = useProjectWorkspace();
    const [readings, setReadings] = useState<ReadingSummary[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [failed, setFailed] = useState(false);
    const asked = useRef(0);
    const saved = useRef(new Map<string, ReadingSummary>());

    const refresh = useCallback(async () => {
        const request = ++asked.current;
        try {
            const { body } = await investigationRequest(`/api/projects/${projectId}/readings`);
            if (request !== asked.current) return;
            const list = Array.isArray(body?.readings) ? (body.readings as ReadingSummary[]) : null;
            if (!list) throw new Error("Invalid readings response");
            // A save made on this page while the list was on its way outranks it.
            const merged = new Map(list.map(item => [item.paper_id, item]));
            for (const item of saved.current.values()) {
                const listed = merged.get(item.paper_id);
                if (!listed || listed.revision < item.revision) merged.set(item.paper_id, item);
            }
            setReadings([...merged.values()]);
            setLoaded(true);
            setFailed(false);
        } catch {
            if (request !== asked.current) return;
            // Counts that could not be refreshed are not shown as current: every surface falls back.
            setLoaded(false);
            setFailed(true);
        }
    }, [projectId]);

    useEffect(() => {
        if (projectDenied) return;
        void refresh();
    }, [refresh, projectDenied]);

    // Another account on this tab: the last reader's states are dropped and an answer still on its way is ignored.
    useEffect(() => subscribeInvestigationSession(() => {
        asked.current++;
        saved.current.clear();
        setReadings([]);
        setLoaded(false);
        setFailed(false);
        void refresh();
    }), [refresh]);

    const remember = useCallback((summary: ReadingSummary) => {
        saved.current.set(summary.paper_id, summary);
        setReadings(previous => [...previous.filter(item => item.paper_id !== summary.paper_id), summary]);
    }, []);

    const value = useMemo<ReadingsValue>(() => ({
        readings: projectDenied ? [] : readings,
        loaded: loaded && !projectDenied,
        failed,
        byPaper: new Map(readings.map(item => [item.paper_id, item])),
        remember,
        refresh,
    }), [readings, loaded, failed, remember, refresh, projectDenied]);

    return <ReadingsContext.Provider value={value}>{children}</ReadingsContext.Provider>;
}
