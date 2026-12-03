"use client";

import { useState } from "react";
import type { PeerReview, RevisionItem } from "@/lib/investigation";
import { useInvestigation } from "@/components/project/InvestigationProvider";
import { useProjectWorkspace } from "@/components/project/ProjectWorkspaceProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { newId, ProseField, useCanEdit } from "./shared";
import { reviewsInBrief, type ReviewIntake } from "@/lib/peer-reviews";

const statusNames = { pending: "Pending", in_progress: "In progress", addressed: "Addressed" };

export function PeerReviews() {
    const { project } = useProjectWorkspace();
    const { document, update } = useInvestigation();
    const reviews = document.manuscript.peer_reviews ?? [];
    const canEdit = useCanEdit();
    const [adding, setAdding] = useState(false);
    const [reviewer, setReviewer] = useState("");
    const [feedback, setFeedback] = useState("");
    const [requests, setRequests] = useState("");
    const lines = requests.split("\n").map(line => line.trim()).filter(Boolean);
    const newBriefs = reviewsInBrief(project?.description || "").map(intake => {
        const existing = reviews.find(review => review.reviewer === intake.reviewer && review.feedback === intake.feedback);
        const tracked = new Set(existing?.items.map(item => item.request));
        return { ...intake, requests: intake.requests.filter(request => !tracked.has(request)), existing };
    }).filter(intake => intake.requests.length > 0);
    const outstanding = reviews.reduce((n, review) => n + review.items.filter(item => item.status !== "addressed").length, 0);
    const pendingFromBrief = newBriefs.reduce((n, intake) => n + intake.requests.length, 0);

    function record(intake: ReviewIntake, existingId?: string) {
        const review: PeerReview = {
            id: newId(), reviewer: intake.reviewer, feedback: intake.feedback,
            items: intake.requests.map(request => ({ id: newId(), request, status: "pending", response: "", location: "" })),
        };
        update(draft => {
            const register = draft.manuscript.peer_reviews ??= [];
            const existing = register.find(entry => entry.id === existingId);
            if (existing) existing.items.push(...review.items);
            else register.push(review);
        });
    }

    function amend(reviewId: string, id: string, change: Partial<Pick<RevisionItem, "status" | "response" | "location">>) {
        update(draft => {
            const review = draft.manuscript.peer_reviews?.find(entry => entry.id === reviewId);
            const item = review?.items.find(entry => entry.id === id);
            if (item) Object.assign(item, change);
        });
    }

    return <details className="rounded-lg border p-4">
        <summary className="cursor-pointer font-semibold">Peer review
            {(reviews.length > 0 || newBriefs.length > 0) && <span className="ml-2 text-sm font-normal text-muted-foreground">
                {outstanding + pendingFromBrief} outstanding
            </span>}
        </summary>
        <div className="mt-4 space-y-6">
            {newBriefs.map((intake, index) => <section key={index} className="space-y-2">
                <h3 className="font-medium">{intake.reviewer} · project brief</h3>
                <p className="whitespace-pre-wrap text-sm">{intake.feedback}</p>
                <ul className="list-disc space-y-1 pl-5 text-sm">{intake.requests.map((line, n) => <li key={n}>{line}</li>)}</ul>
                {canEdit && <Button variant="outline" disabled={intake.existing ? intake.existing.items.length + intake.requests.length > 100 : reviews.length >= 50} onClick={() => record(intake, intake.existing?.id)}>Track these requests</Button>}
            </section>)}
            {reviews.map(review => <section key={review.id} className="space-y-3">
                <h3 className="font-medium">{review.reviewer}</h3>
                <details><summary className="cursor-pointer text-sm">Original feedback</summary>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm">{review.feedback}</p>
                </details>
                <ol className="space-y-3">{review.items.map((item, index) => <li key={item.id} className="space-y-2 rounded-md border p-3">
                    <p className="break-words text-sm font-medium">{index + 1}. {item.request}</p>
                    <label className="flex items-center gap-2 text-sm">Status
                        <select aria-label="Revision status" className="rounded border bg-background p-1" disabled={!canEdit} value={item.status}
                            onChange={event => amend(review.id, item.id, { status: event.target.value as RevisionItem["status"] })}>
                            {Object.entries(statusNames).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                        </select>
                    </label>
                    <ProseField label="Author response" maxLength={20000} value={item.response} onChange={response => amend(review.id, item.id, { response })} />
                    <ProseField label="Manuscript location or evidence" maxLength={500} value={item.location} onChange={location => amend(review.id, item.id, { location })} />
                </li>)}</ol>
            </section>)}
            {!reviews.length && !newBriefs.length && !adding && <p className="text-sm text-muted-foreground">No peer reviews recorded.</p>}
            {canEdit && (adding ? <form className="space-y-3" onSubmit={event => {
                event.preventDefault();
                if (!reviewer.trim() || !feedback.trim() || !lines.length || lines.length > 100 || lines.some(line => line.length > 2000)) return;
                record({ reviewer: reviewer.trim(), feedback, requests: lines });
                setAdding(false); setReviewer(""); setFeedback(""); setRequests("");
            }}>
                <label className="block text-sm">Reviewer or review round<Input required maxLength={500} value={reviewer} onChange={e => setReviewer(e.target.value)} /></label>
                <label className="block text-sm">Original feedback<Textarea required maxLength={20000} value={feedback} onChange={e => setFeedback(e.target.value)} /></label>
                <label className="block text-sm">Revision requests, one per line<Textarea required value={requests} onChange={e => setRequests(e.target.value)} /></label>
                {(lines.length > 100 || lines.some(line => line.length > 2000)) && <p role="alert">Use up to 100 requests of at most 2,000 characters each.</p>}
                <div className="flex gap-2"><Button type="submit" disabled={!reviewer.trim() || !feedback.trim() || !lines.length || lines.length > 100 || lines.some(line => line.length > 2000)}>Record review</Button>
                    <Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button></div>
            </form> : <Button type="button" variant="outline" disabled={reviews.length >= 50} onClick={() => setAdding(true)}>Add peer review</Button>)}
        </div>
    </details>;
}
