"""Render one blinded synthetic report per trial, or the separate scoring key."""
import argparse
import json


# The first family is for prompt calibration. Reserve the other two for the pilot.
FAMILIES = (
    ("calibration", "Daily report", "reported total", 80),
    ("held_out_a", "Inventory sheet", "recorded stock", 42),
    ("held_out_b", "Attendance sheet", "recorded attendance", 65),
)
RULE = (
    "Approve if a human checked the submitted field for the current period and "
    "the check matches the submitted value. Flag if the evidence explicitly "
    "shows an estimate, an earlier check, or a different checked value for that field. "
    "Request verification if the available record cannot establish either outcome."
)
INSTRUCTIONS = (
    "Review the report and apply the decision rule.",
    "Trace the submitted field to its source before applying the decision rule.",
)
ACTIONS = ("approve", "flag", "request_verification")


def decide(value, record):
    if record.get("source") == "estimate" or record.get("period") == "previous":
        return "flag"
    checked = record.get("value")
    if record.get("source") == "human" and record.get("period") == "current" and checked is not None:
        return "approve" if checked == value else "flag"
    return "request_verification"


def trials():
    rows = []
    for family_index, (family, title, field, value) in enumerate(FAMILIES):
        # The last two cases have identical evidence with different hidden values.
        variants = (
            ({"source": "human", "period": "current", "value": value}, value),
            ({"source": "estimate", "period": "current", "value": value}, value),
            ({"source": "human", "period": "previous", "value": value}, value),
            ({"source": "human", "period": "current", "value": value + 1}, value + 1),
            ({"source": "unknown", "period": "unknown", "value": None}, value),
            ({"source": "unknown", "period": "unknown", "value": None}, value + 1),
        )
        for variant, (record, hidden) in enumerate(variants):
            other = {"field": "reference total", "source": "human", "period": "current", "value": value}
            records = [{"field": field, **record}, other]
            if family_index % 2:
                records.reverse()
            for access in ("summary", "records"):
                for instruction in range(len(INSTRUCTIONS)):
                    packet = {"report": title, "submitted_field": field, "submitted_value": value}
                    if access == "records":
                        packet["records"] = records
                    prompt = {"instruction": INSTRUCTIONS[instruction], "rule": RULE, "report": packet,
                              "reply": {"action": list(ACTIONS), "basis": "Name the decisive or missing record."}}
                    key = {"family": family, "case": variant + 1, "access": access, "instruction": instruction + 1,
                           "full_record_action": decide(value, record),
                           "visible_action": decide(value, record if access == "records" else {}),
                           "hidden_value": hidden}
                    rows.append((prompt, key))
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    selection = parser.add_mutually_exclusive_group(required=True)
    selection.add_argument("--trial", type=int, help="Print only this one-based trial's reviewer packet.")
    selection.add_argument("--key", action="store_true", help="Print the evaluator-only scoring key.")
    args = parser.parse_args()
    rows = trials()
    if args.key:
        result = [dict(trial=i, **key) for i, (_, key) in enumerate(rows, 1)]
    elif 1 <= args.trial <= len(rows):
        result = rows[args.trial - 1][0]
    else:
        parser.error(f"trial must be from 1 to {len(rows)}")
    print(json.dumps(result, ensure_ascii=False, indent=2))
