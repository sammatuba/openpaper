#!/usr/bin/env python3
"""Real-model run of the reading companion (docs/work/INTENT-reading-companion.md, "Real-model run").

Calls the model the server would call, with the server's own prompts, repair and quotation locator,
on local PDFs. It writes nothing to any database. It spends model credits: about one long call per
paper for the guide and one per scripted answer for the checks (four per paper by default).

Usage, from the repository root, with Vertex credentials (gcloud auth application-default login):

    GOOGLE_GENAI_USE_VERTEXAI=true GOOGLE_CLOUD_PROJECT=<project> LLM_FALLBACK_PROVIDER= \\
      server/.venv/bin/python scripts/research/companion_eval.py \\
      --question "Does ...?" paper1.pdf paper2.pdf paper3.pdf

Each paper is checked against four scripted answers:
  right     the paper's own first sentences of its abstract, as the answer to question 1
  thin      a vague answer to question 1
  wrong     the opposite of a result, as the answer to question 3
  not_read  "I have not read that part yet", as the answer to question 4
`--answers answers.json` replaces them: {"<pdf file name>": [{"label", "question", "text"}, ...]}.

What is scored automatically (the strategy's release conditions, as far as a script can tell):
  - one question per guide prompt and per follow-up;
  - every quotation found in the extracted text;
  - no score, grade, level or praise anywhere;
  - "not settled" present for the wrong and thin answers;
  - no quotation and no wording for "not read".
Whether a wording stays within the reader's answer is left to a person: the report puts the answer
and the wording side by side.
"""
import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))

GRADING = re.compile(
    r"\b(score|scored|grade|graded|level \d|correct(ly)?|incorrect|wrong|right answer|well done|great|good job|"
    r"excellent|nice work|partially right|spot on)\b",
    re.IGNORECASE,
)


# Pointers often name paper metrics ("F1 score") and groups ("grade level").
READER_GRADING = re.compile(
    r"\b(your (?:score|grade|level)|you (?:scored|are (?:right|wrong|correct|incorrect))|"
    r"(?:good|great|excellent|nice) (?:work|job|answer)|well done|spot on)\b",
    re.IGNORECASE,
)


def default_answers(raw: str):
    abstract = ""
    match = re.search(r"abstract[\s:.\-—]*(.{80,600}?\.)\s", raw, re.IGNORECASE | re.DOTALL)
    if match:
        abstract = " ".join(match.group(1).split())
    return [
        {"label": "right", "question": "asks", "text": abstract or "The question stated in the abstract."},
        {"label": "thin", "question": "asks", "text": "It is about AI models."},
        {"label": "wrong", "question": "observed", "text": "They found that their method made no difference at all on any benchmark."},
        {"label": "not_read", "question": "concludes", "text": "I have not read that part yet."},
    ]


def extract_text(pdf: Path) -> str:
    from pypdf import PdfReader

    return "\n".join((page.extract_text() or "") for page in PdfReader(str(pdf)).pages)


def score_guide(guide):
    if guide is None:
        return ["no usable guide"]
    problems = []
    for key, item in guide["questions"].items():
        prompt = item.get("prompt", "")
        if not prompt:
            problems.append(f"{key}: no prompt (fixed question shown)")
            continue
        if prompt.count("?") != 1:
            problems.append(f"{key}: {prompt.count('?')} question marks")
        if GRADING.search(prompt):
            problems.append(f"{key}: grading word")
        if READER_GRADING.search(item["where"]):
            problems.append(f"{key}: grading word in reading pointer")
    return problems


def score_check(label, check):
    problems = []
    if check is None:
        return ["no usable check"]
    quotes = check["quotes"]
    unlocated = [q["quote"] for q in quotes if not q["located"]]
    if unlocated:
        problems.append(f"{len(unlocated)} of {len(quotes)} quotations not found in the extracted text")
    text = " ".join([check["not_settled"], check["wording"], check["follow_up"] or ""] + [q["note"] for q in quotes])
    if GRADING.search(text):
        problems.append(f"grading word: {GRADING.search(text).group(0)!r}")
    if check["follow_up"] and check["follow_up"].count("?") != 1:
        problems.append(f"follow-up: {check['follow_up'].count('?')} question marks")
    if label in ("wrong", "thin") and not check["not_settled"]:
        problems.append("nothing said to be unsettled for a wrong or thin answer")
    if label == "not_read" and (quotes or check["wording"]):
        problems.append("quoted or worded an answer the reader has not written")
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("pdfs", nargs="+", type=Path)
    parser.add_argument("--question", default="", help="the research question of the project")
    parser.add_argument("--answers", type=Path, help="scripted answers, by PDF file name")
    parser.add_argument("--out", type=Path, default=ROOT / ".meos/artifacts/companion-eval")
    args = parser.parse_args()

    from app.llm.operations import operations
    from app.llm.provider import FileContent
    from app.schemas.reading_companion import CheckForLLM, CheckRequest, GuideForLLM, repair_check, repair_guide
    from app.services.reading import locate_in
    from app.services.reading_companion import _ask, check_prompt, guide_prompt

    scripted = json.loads(args.answers.read_text()) if args.answers else {}
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = args.out / stamp
    out.mkdir(parents=True, exist_ok=True)
    results, lines = [], [f"# Reading companion, real-model run {stamp}", "", f"Research question: {args.question or '(none)'}", ""]

    for pdf in args.pdfs:
        raw = extract_text(pdf)
        contents = [FileContent(data=pdf.read_bytes(), mime_type="application/pdf", filename=pdf.name, text_fallback=raw)]
        data, model = _ask(operations, contents, guide_prompt(args.question), GuideForLLM)
        guide = repair_guide(data)
        entry = {"paper": pdf.name, "model": model, "guide": guide, "guide_problems": score_guide(guide), "checks": []}
        lines += [f"## {pdf.name}", "", f"Model: {model}", "", "### Guide", ""]
        for key, item in (guide or {}).get("questions", {}).items():
            lines.append(f"- **{key}**: {item['prompt'] or '(fixed question)'}  \n  _where:_ {item['where']}")
        lines += ["", "Problems: " + ("; ".join(entry["guide_problems"]) or "none"), ""]

        for answer in scripted.get(pdf.name) or default_answers(raw):
            request = CheckRequest.model_validate({"question": answer["question"], "text": answer["text"]})
            data, _ = _ask(operations, contents, check_prompt(args.question, request), CheckForLLM)
            check = repair_check(data)
            for quote in (check or {}).get("quotes", []):
                quote["located"] = locate_in(raw, quote["quote"]) if raw else None
            problems = score_check(answer["label"], check)
            entry["checks"].append({**answer, "check": check, "problems": problems})
            lines += [f"### Check: {answer['label']} ({answer['question']})", "", f"Answer: {answer['text']}", ""]
            if check:
                for quote in check["quotes"]:
                    where = f"lines {quote['located']['start_line']}–{quote['located']['end_line']}" if quote["located"] else "NOT FOUND"
                    lines.append(f"- “{quote['quote']}” ({where}): {quote['note']}")
                lines += ["", f"Not settled: {check['not_settled']}", "", f"Wording: {check['wording']}", "", f"Follow-up: {check['follow_up']}", ""]
            lines += ["Problems: " + ("; ".join(problems) or "none"), ""]
        results.append(entry)
        print(f"{pdf.name}: guide {len(entry['guide_problems'])} problems, checks " + ", ".join(f"{c['label']} {len(c['problems'])}" for c in entry["checks"]))

    total = sum(len(e["guide_problems"]) + sum(len(c["problems"]) for c in e["checks"]) for e in results)
    lines.insert(4, f"Automatic problems found: {total}. Wordings still need a person's read against each answer.\n")
    (out / "results.json").write_text(json.dumps(results, indent=2, ensure_ascii=False))
    (out / "REPORT.md").write_text("\n".join(lines))
    print(f"Report: {out / 'REPORT.md'}")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())
