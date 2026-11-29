import type { Investigation } from './investigation';

// How much of the project's reading stands behind what the researcher has written.
// The only evidence of reading the project holds is a finding captured from a passage of one of
// its papers, so that is what is counted. It is never called "read": a paper can be read with
// nothing captured from it. Pure: no DOM, no storage, no network.

export type GroundingPaper = { id: string };

export type Grounding = {
    /** Papers in the project. */
    papers: number;
    /** Of those, how many have at least one shown finding captured from a passage of theirs. */
    drawn: number;
    /** Shown findings captured from each paper of the project, by paper id. A paper with none is absent. */
    perPaper: ReadonlyMap<string, number>;
};

// A finding counts for a paper when it is shown (not archived), its source is a passage, and the paper is in the project.
function countable(doc: Investigation, ids: ReadonlySet<string>) {
    return doc.findings.filter(finding => !finding.archived && finding.source.kind === 'anchored' && ids.has(finding.source.paper_id));
}

export function grounding(doc: Investigation, papers: readonly GroundingPaper[]): Grounding {
    const ids = new Set(papers.map(paper => paper.id));
    const perPaper = new Map<string, number>();
    for (const finding of countable(doc, ids)) {
        if (finding.source.kind === 'anchored') perPaper.set(finding.source.paper_id, (perPaper.get(finding.source.paper_id) || 0) + 1);
    }
    return { papers: ids.size, drawn: perPaper.size, perPaper };
}

/** The papers nothing has been captured from, in the order the project lists them. */
export function uncaptured<Paper extends GroundingPaper>(ground: Grounding, papers: readonly Paper[]): Paper[] {
    return papers.filter(paper => !ground.perPaper.has(paper.id));
}

/** How many of the project's papers the findings linked to one claim come from. */
export function claimPapers(doc: Investigation, claimId: string, papers: readonly GroundingPaper[]): number {
    const linked = new Set(doc.relations.filter(relation => relation.claim_id === claimId).map(relation => relation.finding_id));
    const sources = new Set<string>();
    for (const finding of countable(doc, new Set(papers.map(paper => paper.id)))) {
        if (linked.has(finding.id) && finding.source.kind === 'anchored') sources.add(finding.source.paper_id);
    }
    return sources.size;
}

const papersWord = (count: number) => (count === 1 ? 'paper' : 'papers');

/** One sentence, without a full stop, saying what has been captured. */
export function groundingLine(ground: Grounding): string {
    if (!ground.papers) return 'No papers in this project yet';
    if (!ground.drawn) return ground.papers === 1 ? 'No findings captured from the paper yet' : `No findings captured from the ${ground.papers} papers yet`;
    return `Findings captured from ${ground.drawn} of ${ground.papers} ${papersWord(ground.papers)}`;
}

/** For a claim with linked evidence: "from 2 of 9 papers". */
export function claimLine(count: number, ground: Grounding): string {
    return count ? `from ${count} of ${ground.papers} ${papersWord(ground.papers)}` : 'from no paper in this project';
}
