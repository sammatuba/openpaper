export type ReviewIntake = { reviewer: string; feedback: string; requests: string[] };

// A project brief can carry a review before a researcher starts a manuscript.
export function reviewsInBrief(markdown: string): ReviewIntake[] {
    const reviews: ReviewIntake[] = [];
    for (const section of markdown.replace(/\r\n/g, "\n").split(/^## /m).slice(1)) {
        const [heading, ...body] = section.split("\n");
        if (!/^Reviewer\b/i.test(heading) || heading.length > 500) continue;
        const divider = body.indexOf("### Pending revisions");
        if (divider < 0) continue;
        const feedback = body.slice(0, divider).join("\n").trim();
        const requests = body.slice(divider + 1).filter(line => line.startsWith("- [ ] ")).map(line => line.slice(6).trim()).filter(Boolean);
        if (feedback && feedback.length <= 20000 && requests.length && requests.length <= 100 && requests.every(line => line.length <= 2000)) {
            reviews.push({ reviewer: heading.trim(), feedback, requests });
        }
    }
    return reviews;
}
