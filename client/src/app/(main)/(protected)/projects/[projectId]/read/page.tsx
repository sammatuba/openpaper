"use client";

import { ReadList } from "@/components/project/reading/ReadList";

// The project's papers to read, under the research question.
export default function Page() {
    return <div className="relative min-h-0 flex-1 overflow-y-auto"><ReadList /></div>;
}
