"use client";

import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { useInvestigation } from "@/components/project/InvestigationProvider";
import { newId } from "@/components/project/investigation/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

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
