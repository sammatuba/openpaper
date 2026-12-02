"use client";

import { useEffect, useRef, useState } from "react";
import { MessagesSquare } from "lucide-react";
import { investigationRequest } from "@/lib/investigation";
import type { Finding, Relation } from "@/lib/investigation";
import { useProjectWorkspace } from "../ProjectWorkspaceProvider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export type ReasoningDraft = { reasoning: string; reflection: string };
export const blankReasoning: ReasoningDraft = { reasoning: "", reflection: "" };
export function connectionRationale(draft = blankReasoning) {
    const reason = draft.reasoning.trim(), reflection = draft.reflection.trim();
    return reason && reflection && reason !== reflection ? reason + "\n\n" + reflection : "";
}

const prompts = {
    supports: ["Which observation makes this claim more plausible?", "What else could explain that observation?"],
    challenges: ["What did you expect to observe if this claim were true?", "Under what conditions could the claim still hold?"],
    qualifies: ["Where does this finding narrow the claim?", "How would you restate the claim within that boundary?"],
} as const;

export function ConnectionReasoning({ claim, finding, kind, draft, onChange }: {
    claim: string; finding: Finding; kind: Relation["relation"]; draft: ReasoningDraft; onChange: (draft: ReasoningDraft) => void;
}) {
    const { projectId } = useProjectWorkspace();
    const [reply, setReply] = useState("");
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState(false);
    const active = useRef<AbortController | null>(null);
    const observation = finding.observed_result.slice(0, 4000);
    useEffect(() => {
        setReply(""); setFailed(false); setBusy(false);
        return () => { active.current?.abort(); active.current = null; };
    }, [projectId, claim, finding.id, finding.label, observation, kind, draft.reasoning]);
    async function ask() {
        if (active.current) return;
        const request = new AbortController();
        active.current = request;
        setBusy(true); setFailed(false);
        try {
            const { body } = await investigationRequest(`/api/projects/${projectId}/investigation/connection-check`, {
                method: "POST", signal: request.signal, body: JSON.stringify({
                    claim, finding: finding.label.trim() || "Untitled finding", observation, relation: kind, reasoning: draft.reasoning.trim(),
                }),
            });
            if (!request.signal.aborted) setReply(body.question);
        } catch {
            if (!request.signal.aborted) setFailed(true);
        } finally {
            if (active.current === request) { active.current = null; setBusy(false); }
        }
    }
    return <div className="space-y-3 border-l-2 border-blue-400 pl-3">
        <label className="block space-y-1 text-sm font-medium">
            <span>{prompts[kind][0]}</span>
            <Textarea aria-label="Reasoning" value={draft.reasoning} maxLength={9000} onChange={e => onChange({ ...draft, reasoning: e.target.value })} />
        </label>
        {draft.reasoning.trim() && <>
            <div className="flex items-center gap-2 text-xs">
                <Button size="sm" variant="outline" disabled={busy || !claim.trim()} onClick={ask}><MessagesSquare aria-hidden className="h-4 w-4" />{busy ? "Asking..." : "Ask AI for a follow-up"}</Button>
                {failed && <span role="status">AI unavailable. You can answer the question below.</span>}
            </div>
            <label className="block space-y-1 text-sm font-medium">
                <span aria-live="polite">{reply || prompts[kind][1]}</span>
                <Textarea aria-label="Refine your reasoning" value={draft.reflection} maxLength={9000} onChange={e => onChange({ ...draft, reflection: e.target.value })} />
            </label>
        </>}
    </div>;
}
