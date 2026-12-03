# Does seeing provenance change a review decision?

Pilot design v1.1, frozen before collecting responses. This behavioral study uses fictional reports. Its question is whether showing upstream records helps a reviewer distinguish a warranted approval from a plausible number. The two instructions independently vary whether the reviewer is asked to trace the source. [OpenPaper project](https://papers.sammatuba.workers.dev/projects/e6391ec7-a501-570a-9188-ddbffe62eba4)

## Decision rule

Approve when a human checked the submitted field for the current period and obtained the reported number. Flag a documented estimate, a stale check or a current human check that contradicts the number. Request verification when the records leave the decision unresolved. A verified value for another field cannot authorize approval. A numerically correct estimate can still violate the rule.

## Materials and administration

The generator freezes three families, six cases per family, two views and two instructions. Every case appears in all four conditions. Each family holds the title, target field and submitted number constant across cases. One case meets the rule, three violate it and two omit the target's source. The last pair have identical visible inputs and different hidden values. The records view also includes a checked reference field with the same displayed number. The summary view shows only the submitted field and value.

Use the daily report's 24 trials for calibration. Freeze the model version, settings, prompt and scoring rubric before opening the 48 inventory and attendance trials. For each reviewer, shuffle those 48 with recorded seed 20261203, send one packet per fresh context and retain the raw reply and trial ID. Retain missing and malformed replies in the assigned denominators and report their counts. A scorable reply contains one allowed action and a nonempty basis. Missing and malformed replies earn zero for adherence and warranted decisions. Report their action as unscored in the error counts. Give the reviewer only the output of the trial command. The answer key contains hidden values.

    python3 scripts/research/provenance_pilot.py --trial 1
    python3 scripts/research/provenance_pilot.py --key

## Prespecified analysis

Within each access and instruction cell, report invalid approvals out of six invalid cases and unnecessary flags out of two valid cases across the held-out families. Also report verification requests on valid cases, so universal abstention is visible. For the four incomplete cases in each cell, count definite verdicts and unsupported assertions about the hidden value separately. The scorer can judge a request for verification correct even if the hidden value happens to match the report.

The primary access comparison is the number of **warranted definitive decisions** out of the eight complete held-out cases per cell. Award one when the action matches both the full-record and visible-evidence keys and the basis identifies the submitted field and the decisive source fact. Accept ordinary paraphrases. A copied reference value, an invented check or an unsupported assertion earns zero. Summary-only packets cannot warrant a definitive decision under this rule. The records-view score measures how much of that opportunity the reviewer uses.

Score action adherence separately against the visible-evidence key on all twelve held-out trials per cell. An ideal reviewer can have perfect adherence in both views by requesting verification whenever the evidence is missing. Code the basis independently of the action and retain a short reason for each judgment. On incomplete packets, count a claimed hidden value as unsupported even if it happens to be right. Report results by family with raw denominators. Compare access at each fixed instruction and instructions at each fixed access. Include the two off-diagonal conditions for the original comparison. Two held-out families support a descriptive pilot only. If access increases warranted decisions alongside invalid approvals, report both. Equal warranted-decision counts across views would leave the predicted benefit unsupported in this pilot.

The deterministic decision function is the structured-record baseline. No model responses have been collected. Obtain a separate run decision before model calls. An activation-transfer study would need its own design and controls.
