"use client";

import { useParams } from "next/navigation";
import { ReadGuide } from "@/components/project/reading/ReadGuide";

// One paper read against the six questions; the paper is the docked reader beside this page.
export default function Page() {
    const params = useParams();
    const paperId = params.paperId as string;
    return <div className="relative min-h-0 flex-1 overflow-y-auto"><ReadGuide key={paperId} paperId={paperId} /></div>;
}
