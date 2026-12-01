"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { Claim, Finding, Relation } from "@/lib/investigation";
import { useInvestigation } from "@/components/project/InvestigationProvider";
import { newId, RELATION_KINDS, RelationTag, SourceStatus } from "@/components/project/investigation/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export function NewCanvasClaim({ onCreate }: { onCreate: (id: string) => void }) {
    const { document: doc, update } = useInvestigation();
    const [open, setOpen] = useState(false);
    const [statement, setStatement] = useState("");
    const added = useRef(false);
    const full = doc.claims.length >= 100;
    return (
        <Dialog open={open} onOpenChange={value => { if (value) added.current = false; setOpen(value); setStatement(""); }}>
            <DialogTrigger asChild>
                <Button size="sm" variant="outline" disabled={full} title={full ? "Claim limit reached" : undefined}>
                    <Plus aria-hidden className="h-4 w-4" />New claim
                </Button>
            </DialogTrigger>
            <DialogContent className="max-h-[85dvh] overflow-y-auto [overflow-wrap:anywhere]"
                onCloseAutoFocus={event => { if (added.current) event.preventDefault(); }}>
                <DialogHeader>
                    <DialogTitle>New claim</DialogTitle>
                    <DialogDescription className="max-h-24 overflow-y-auto">{doc.case.question.trim() || "What do you think the evidence shows?"}</DialogDescription>
                </DialogHeader>
                <form className="space-y-4" onSubmit={event => {
                    event.preventDefault();
                    if (!statement.trim() || full) return;
                    const id = newId();
                    added.current = true;
                    update(draft => { draft.claims.push({ id, statement: statement.trim(), reasoning: "", caveats: "", archived: false }); });
                    setOpen(false);
                    setStatement("");
                    onCreate(id);
                }}>
                    <label className="block space-y-1.5 text-sm font-medium">
                        <span>Claim statement</span>
                        <Textarea autoFocus maxLength={2000} value={statement} onChange={event => setStatement(event.target.value)} />
                    </label>
                    <DialogFooter><Button type="submit" disabled={!statement.trim() || full}>Add to canvas</Button></DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

export function ConnectionDialog({ claim, finding, paperTitle, onFinish, restoreFocus }: {
    claim: Claim;
    finding: Finding;
    paperTitle?: string;
    onFinish: () => void;
    restoreFocus: () => void;
}) {
    const { document: doc, update, validation } = useInvestigation();
    const [kind, setKind] = useState<Relation["relation"] | null>(null);
    const [rationale, setRationale] = useState("");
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
                        <p className="text-xs font-medium text-blue-700 dark:text-blue-300">Claim</p>
                        <p className="mt-1 text-sm">{claim.statement || "Untitled claim"}</p>
                    </div>
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950">
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Finding</p>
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
                            onClick={() => setKind(value)}>
                            <RelationTag relation={value} />{linked(value) && <span className="ml-1 text-xs">(linked)</span>}
                        </button>)}
                    </div>
                </fieldset>
                <label className="block space-y-1.5 text-sm font-medium">
                    <span>Reasoning <span className="font-normal text-muted-foreground">(optional)</span></span>
                    <Textarea value={rationale} maxLength={20000} onChange={event => setRationale(event.target.value)} />
                </label>
                {full && <p role="status" className="text-sm">The investigation has reached its limit of 1,000 connections.</p>}
                <DialogFooter>
                    <Button variant="outline" onClick={() => onFinish()}>Cancel</Button>
                    <Button disabled={!kind || linked(kind) || full} onClick={() => {
                        if (!kind || linked(kind) || full) return;
                        const link = { id: newId(), claim_id: claim.id, finding_id: finding.id, relation: kind, rationale: rationale.trim() };
                        update(draft => { draft.relations.push(link); });
                        onFinish();
                    }}>Add connection</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
