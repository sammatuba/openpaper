"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { usePaperNoteDraft, type PaperNote } from "./PaperNoteDrafts";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

/** Paper-level notes are independent of annotations and generated summaries. */
export function PaperNotes({ paperId, active }: { paperId: string; active: boolean }) {
    const [note, setNote] = useState<PaperNote | null>(null);
    const { draft, write } = usePaperNoteDraft(paperId);
    const editing = !!draft;
    const [loading, setLoading] = useState(true);
    const latestLoad = useRef(0);
    const [error, setError] = useState("");
    const endpoint = `${API_BASE_URL}/api/paper/note?${new URLSearchParams({ paper_id: paperId })}`;

    const load = useCallback(async () => {
        const request = ++latestLoad.current;
        setLoading(true);
        setError("");
        try {
            const response = await fetch(endpoint, { credentials: "include", cache: "no-store" });
            if (request !== latestLoad.current) return;
            if (response.status === 404) {
                setNote(null);
            } else if (response.ok) {
                const data = await response.json();
                if (request !== latestLoad.current) return;
                setNote({ content: data.content ?? "", etag: response.headers.get("ETag") });
            } else {
                throw new Error(`HTTP ${response.status}`);
            }
        } catch {
            if (request === latestLoad.current) setError("Could not load paper notes. Please try again.");
        } finally {
            if (request === latestLoad.current) setLoading(false);
        }
    }, [endpoint]);

    useEffect(() => {
        if (active && !editing) void load();
        return () => { latestLoad.current++; };
    }, [active, editing, load]);

    const save = async () => {
        if (!draft || draft.saving) return;
        const base = draft.base;
        if (base && !base.etag) return;
        write({ ...draft, saving: true, error: undefined });
        try {
            const response = await fetch(endpoint, {
                method: base ? "PUT" : "POST",
                credentials: "include",
                headers: { "Content-Type": "application/json", ...(base?.etag ? { "If-Match": base.etag } : {}) },
                body: JSON.stringify({ content: draft.text }),
            });
            if (response.status === 412 || response.status === 409) {
                write({ ...draft, saving: false, error: "This note changed elsewhere. Your draft is preserved. Copy it before cancelling to read the latest version." });
                return;
            }
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            setLoading(true);
            write(null);
        } catch {
            write({ ...draft, saving: false, error: "Could not confirm the save. Your draft is preserved." });
        }
    };

    return (
        <section className="h-full overflow-y-auto p-5" aria-label="Paper notes" onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "s") {
                event.preventDefault();
                event.stopPropagation();
                if (draft) void save();
            }
        }}>
            <div className="flex items-center justify-between gap-4 mb-4">
                <h2 className="text-lg font-semibold">Paper notes</h2>
                {!editing && <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>Refresh</Button>
                    <Button size="sm" disabled={loading || !!error || (!!note && !note.etag)} onClick={() => { write({ base: note, text: note?.content ?? "", saving: false }); }}>Edit</Button>
                </div>}
            </div>
            {(draft?.error || error) && <p role="alert" className="text-sm text-destructive mb-3">{draft?.error || error}</p>}
            {editing ? <div className="space-y-3">
                <label htmlFor="paper-note-draft" className="text-sm text-muted-foreground">Markdown note</label>
                <Textarea id="paper-note-draft" className="min-h-64 font-mono text-sm" value={draft.text} onChange={event => write({ ...draft, text: event.target.value })} disabled={draft.saving} />
                <div className="flex gap-2">
                    <Button size="sm" onClick={() => void save()} disabled={draft.saving}>Save</Button>
                    <Button variant="outline" size="sm" onClick={() => { write(null); setError(""); }} disabled={draft.saving}>Cancel</Button>
                </div>
            </div> : loading ? <p className="text-sm text-muted-foreground">Loading notes…</p> : !error && (
                note?.content ? <div className="prose prose-sm dark:prose-invert max-w-none break-words"><Markdown remarkPlugins={[remarkGfm]}>{note.content}</Markdown></div>
                    : <p className="text-sm text-muted-foreground">No paper notes yet.</p>
            )}
        </section>
    );
}
