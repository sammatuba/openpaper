"use client";

import { createContext, useCallback, useContext, useState, useSyncExternalStore, type ReactNode } from "react";

export type PaperNote = { content: string; etag: string | null };
export type NoteDraft = { base: PaperNote | null; text: string; saving: boolean; error?: string };

// Only edited notes live here. The project owns the store's lifetime, so
// switching reader tabs can unmount a PDF without losing the note's base ETag.
function createDrafts() {
    const entries = new Map<string, NoteDraft>();
    const listeners = new Set<() => void>();
    return {
        read: (id: string) => entries.get(id) ?? null,
        write(id: string, value: NoteDraft | null) {
            if (value) entries.set(id, value);
            else entries.delete(id);
            listeners.forEach(listener => listener());
        },
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
    };
}
const DraftsContext = createContext<ReturnType<typeof createDrafts> | null>(null);

export function PaperNoteDraftsProvider({ children }: { children: ReactNode }) {
    const [store] = useState(createDrafts);
    return <DraftsContext.Provider value={store}>{children}</DraftsContext.Provider>;
}

export function usePaperNoteDraft(id: string) {
    const shared = useContext(DraftsContext);
    const [local] = useState(createDrafts);
    const store = shared ?? local;
    const read = useCallback(() => store.read(id), [store, id]);
    const draft = useSyncExternalStore(store.subscribe, read, () => null);
    return { draft, write: (value: NoteDraft | null) => store.write(id, value) };
}
