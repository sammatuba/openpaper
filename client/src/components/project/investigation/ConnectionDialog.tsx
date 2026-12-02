"use client";

import { useState } from "react";
import { GitBranch, FlaskConical } from "lucide-react";
import type { Claim, Finding, Relation } from "@/lib/investigation";
import { useInvestigation } from "@/components/project/InvestigationProvider";
import { newId, RELATION_KINDS, RelationTag, SourceStatus } from "@/components/project/investigation/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConnectionReasoning, blankReasoning, connectionRationale } from "./ConnectionReasoning";
import { cn } from "@/lib/utils";

export function ConnectionDialog({ claim, finding, paperTitle, onFinish, restoreFocus }: {
    claim: Claim;
    finding: Finding;
    paperTitle?: string;
    onFinish: () => void;
    restoreFocus: () => void;
}) {
    const { document: doc, update, validation } = useInvestigation();
    const [kind, setKind] = useState<Relation["relation"] | null>(null);
    const [draft, setDraft] = useState(blankReasoning);
    const rationale = connectionRationale(draft);
    const existing = doc.relations.filter(link => link.claim_id === claim.id && link.finding_id === finding.id);
    const linked = (value: Relation["relation"]) => existing.some(link => link.relation === value);
    const full = doc.relations.length >= 1000;
    const source = finding.source;
    return (
        <Dialog open onOpenChange={open => { if (!open) onFinish(); }}>
            <DialogContent className="max-h-[85dvh] overflow-y-auto [overflow-wrap:anywhere]" onCloseAutoFocus={event => { event.preventDefault(); restoreFocus(); }}>
                <DialogHeader>
                    <DialogTitle>Connect evidence</DialogTitle>
                    <DialogDescription>How does this finding bear on the claim?</DialogDescription>
                </DialogHeader>
                <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 dark:border-blue-800 dark:bg-blue-950">
                        <p className="text-xs font-medium text-blue-700 dark:text-blue-300"><GitBranch aria-hidden className="mr-1 inline h-4 w-4" />Claim</p>
                        <p className="mt-1 text-sm">{claim.statement || "Untitled claim"}</p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950">
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300"><FlaskConical aria-hidden className="mr-1 inline h-4 w-4" />Finding</p>
                        <p className="mt-1 text-sm">{finding.label || "Untitled finding"}</p>
                        {finding.observed_result && <p className="mt-1 text-xs">{finding.observed_result}</p>}
                    </div>
                </div>
                {source.kind === "anchored" && paperTitle ? (
                    <details className="rounded-md border px-3 py-2 text-sm">
                        <summary className="cursor-pointer">Captured passage in {paperTitle}, lines {source.start_line}&ndash;{source.end_line}</summary>
                        <blockquote className="my-2 border-l-2 pl-3 whitespace-pre-wrap">{source.quote}</blockquote>
                        <SourceStatus status={validation.findings[finding.id]} />
                    </details>
                ) : <p className="text-xs text-muted-foreground">No source passage available in this project.</p>}
                <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">Relationship</legend>
                    <div className="flex flex-wrap gap-2">
                        {RELATION_KINDS.map(value => <button key={value} type="button" aria-pressed={value === kind} disabled={linked(value)}
                            className={cn("rounded-md border px-2.5 py-2 focus-visible:outline-ring disabled:opacity-65", kind === value && "border-foreground ring-1 ring-foreground")}
                            onClick={() => { if (value !== kind) { setKind(value); setDraft(blankReasoning); } }}>
                            <RelationTag relation={value} />{linked(value) && <span className="ml-1 text-xs">(linked)</span>}
                        </button>)}
                    </div>
                </fieldset>
                {kind && <ConnectionReasoning claim={claim.statement} finding={finding} kind={kind} draft={draft} onChange={setDraft} />}
                {full && <p role="status" className="text-sm">The investigation has reached its limit of 1,000 connections.</p>}
                <DialogFooter>
                    <Button variant="outline" onClick={() => onFinish()}>Cancel</Button>
                    <Button disabled={!kind || !rationale || linked(kind) || full} onClick={() => {
                        if (!kind || !rationale || linked(kind) || full) return;
                        const link = { id: newId(), claim_id: claim.id, finding_id: finding.id, relation: kind, rationale: rationale.trim() };
                        update(draft => { draft.relations.push(link); });
                        onFinish();
                    }}>Add connection</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
