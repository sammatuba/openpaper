"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { investigationRequest, type Relation } from "@/lib/investigation";
import { normaliseRecord, type Reading, type ReadingRecord } from "@/lib/reading";
import { useInvestigation } from "../InvestigationProvider";
import { useProjectWorkspace } from "../ProjectWorkspaceProvider";
import { newId, useCanEdit } from "../investigation/shared";

import { ConnectionReasoning, blankReasoning, connectionRationale, type ReasoningDraft } from "../investigation/ConnectionReasoning";

type Paper = { id: string; title?: string | null };
const fields = [["did", "Method"], ["observed", "Result"], ["leaves_open", "Limits"]] as const;

export function CompareReadings({ papers }: { papers: Paper[] }) {
    const [first, setFirst] = useState(papers[0].id);
    const [second, setSecond] = useState(papers[1].id);
    const [open, setOpen] = useState(false);
    const pair = [first, second].map(id => papers.find(paper => paper.id === id));
    return (
        <section aria-label="Compare reading records" className="space-y-4 border-t pt-5">
            <h2 className="text-lg font-semibold">Compare two papers</h2>
            <div className="grid gap-3 sm:grid-cols-2">
                {[first, second].map((id, index) => (
                    <label key={index} className="min-w-0 text-sm">{index === 0 ? "First paper" : "Second paper"}
                        <select className="mt-1 block w-full rounded-md border bg-background p-2" value={pair[index] ? id : ""} disabled={open && pair.every(Boolean)}
                            onChange={e => { setOpen(false); (index === 0 ? setFirst : setSecond)(e.target.value); }}>
                            <option value="" disabled>Choose a paper</option>
                            {papers.map(paper => <option key={paper.id} value={paper.id}>{paper.title || "Untitled paper"}</option>)}
                        </select>
                    </label>
                ))}
            </div>
            {first === second && <p className="text-sm">Choose two different papers.</p>}
            {open && pair[0] && pair[1] ? (
                <Comparison first={pair[0]} second={pair[1]} onClose={() => setOpen(false)} />
            ) : <Button disabled={!pair.every(Boolean) || first === second} onClick={() => setOpen(true)}>Compare records</Button>}
        </section>
    );
}

function Comparison({ first, second, onClose }: { first: Paper; second: Paper; onClose: () => void }) {
    const { projectId } = useProjectWorkspace();
    const { document: doc, loaded, update } = useInvestigation();
    const canEdit = useCanEdit();
    const router = useRouter();
    const [records, setRecords] = useState<ReadingRecord[]>();
    const [error, setError] = useState("");
    const [attempt, setAttempt] = useState(0);
    const [statement, setStatement] = useState("");
    const [links, setLinks] = useState<Record<string, Relation["relation"] | "">>({});
    const [reasons, setReasons] = useState<Record<string, ReasoningDraft>>({});
    const [handedOff, setHandedOff] = useState(false);
    const base = `/projects/${projectId}`;
    useEffect(() => {
        let active = true;
        setError("");
        setRecords(undefined);
        Promise.all([first.id, second.id].map(async id => {
            const { body } = await investigationRequest(`/api/projects/${projectId}/readings/${id}`);
            const reading = body as Reading;
            if (reading.status !== "read" || reading.paper_id !== id) throw new Error("One of these papers is no longer marked read.");
            return normaliseRecord(reading.record);
        })).then(result => { if (active) setRecords(result); }).catch(err => {
            if (active) setError(err instanceof Error ? err.message : "Could not load the reading records.");
        });
        return () => { active = false; };
    }, [projectId, first.id, second.id, attempt]);

    const pair = [first, second];
    const findings = doc.findings.flatMap(finding => {
        const source = finding.source;
        const id = source.kind === "unbound" ? source.origin_locator : source.kind === "anchored" ? source.paper_id : null;
        const paper = pair.find(item => item.id === id);
        return !finding.archived && paper ? [{ ...finding, paperTitle: paper.title || "Untitled paper" }] : [];
    });
    const selected = findings.filter(f => links[f.id]);
    const unfinished = selected.some(f => !connectionRationale(reasons[f.id]));
    const atLimit = doc.claims.length >= 100 || doc.relations.length + selected.length > 1000;
    function draftClaim() {
        if (!loaded || !canEdit || !statement.trim() || unfinished || atLimit || handedOff) return;
        setHandedOff(true);
        const id = newId();
        const relations = selected.flatMap(finding => {
            const relation = links[finding.id];
            return relation ? [{ id: newId(), claim_id: id, finding_id: finding.id, relation, rationale: connectionRationale(reasons[finding.id]) }] : [];
        });
        update(draft => {
            draft.claims.push({ id, statement: statement.trim(), reasoning: "", caveats: "", archived: false });
            draft.relations.push(...relations);
        });
        router.push(`${base}/overview?claim=${id}`);
    }

    return <div className="space-y-4">
        <Button variant="outline" onClick={() => {
            if (!statement.trim() || window.confirm("Discard this comparison draft and choose papers again?")) onClose();
        }}>Change papers</Button>
        {error ? <div role="alert">{error} <Button variant="outline" onClick={() => setAttempt(a => a + 1)}>Retry</Button></div>
            : !records ? <p role="status">Loading saved records...</p> : <>
                <div className="grid gap-4 sm:grid-cols-2">
                    {pair.map((paper, index) => <article key={paper.id} className="min-w-0 space-y-3 rounded-md border p-4 text-sm [overflow-wrap:anywhere]">
                        <h3 className="font-semibold"><Link className="underline" href={`${base}/read/${paper.id}`}>{paper.title || "Untitled paper"}</Link></h3>
                        {fields.map(([key, label]) => {
                            const answer = records[index].answers[key];
                            return <div key={key} className="space-y-1">
                                <h4 className="font-medium">{label}</h4>
                                <p className="whitespace-pre-wrap">{answer.text || "No answer recorded."}</p>
                                {answer.passages.map((p, i) => <blockquote key={i} className="border-l-2 pl-2 text-muted-foreground">
                                    {p.quote}
                                    <footer className="text-xs">{[p.page && `Page ${p.page}`, p.start_line && `${p.exact === false ? "Approximate lines" : "Lines"} ${p.start_line}-${p.end_line ?? p.start_line}`, (p.occurrences ?? 0) > 1 && `first of ${p.occurrences} matches`].filter(Boolean).join(", ") || "No line reference"}</footer>
                                </blockquote>)}
                            </div>;
                        })}
                    </article>)}
                </div>
                <label className="block text-sm font-medium">Where do the results agree or diverge, and could the methods explain why?
                    <textarea maxLength={2000} value={statement} onChange={e => setStatement(e.target.value)} className="mt-2 block min-h-24 w-full rounded-md border bg-background p-3 font-normal" />
                </label>
                <p className="text-xs text-muted-foreground">This comparison stays on this page until you leave.{canEdit && " To keep your statement, review it as a project claim and save it in Overview."}</p>
                {canEdit && <>
                    {findings.length > 0 && <fieldset className="space-y-2"><legend className="text-sm font-medium">Link findings to this claim</legend>
                        {findings.map(f => <div key={f.id} className="space-y-2"><label className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>{f.paperTitle} &mdash; {f.label}</span>
                            <select className="rounded border bg-background p-1" value={links[f.id] || ""} onChange={e => {
                                const kind = e.target.value as Relation["relation"] | "";
                                setLinks(prev => ({ ...prev, [f.id]: kind }));
                                setReasons(prev => ({ ...prev, [f.id]: blankReasoning }));
                            }}>
                                <option value="">Unlinked</option><option value="supports">Supports</option><option value="challenges">Challenges</option><option value="qualifies">Qualifies</option>
                            </select>
                        </label>
                            {links[f.id] && <ConnectionReasoning claim={statement} finding={f} kind={links[f.id] as Relation["relation"]}
                                draft={reasons[f.id] ?? blankReasoning} onChange={value => setReasons(prev => ({ ...prev, [f.id]: value }))} />}
                        </div>)}
                    </fieldset>}
                    {atLimit && <p role="status">The project has reached its claim or relationship limit.</p>}
                    <Button disabled={!loaded || !statement.trim() || unfinished || atLimit || handedOff} onClick={draftClaim}>Review claim in Overview</Button>
                </>}
            </>}
    </div>;
}
