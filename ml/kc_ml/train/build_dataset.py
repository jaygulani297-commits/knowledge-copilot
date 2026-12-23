"""Turns the generated pairs into training and validation files: python -m kc_ml.train.build_dataset

Only public documents reach the shared model. Passages are split first, so nothing about a
validation passage is seen in training. Questions close to the test set are removed.
"""

import csv
import json
import random
import re
from pathlib import Path

from .prompts import NOT_FOUND, user_message

ROOT = Path(__file__).resolve().parents[3]
TRAINING = ROOT / "data" / "training"
VALIDATION_SHARE = 0.1
TOO_CLOSE = 0.6

FUELS = ["diesel", "petrol", "LPG", "natural gas", "coal", "furnace oil", "biodiesel", "CNG", "kerosene", "electricity"]
UNCLEAR = [
    ("What is the factor for {fuel}?", "Which country, year and unit do you need for the {fuel} factor?"),
    ("Give me the {fuel} emission factor.", "Which country, year and unit should the {fuel} emission factor be for?"),
    ("How much CO2 does {fuel} produce?", "How much {fuel}, in which unit, and for which country and year?"),
    ("Calculate our {fuel} emissions.", "Which facility, period and {fuel} quantity should I use?"),
]
UNCLEAR_GENERAL = [
    ("How many emissions did we have?", "Which facility, period and scope do you mean?"),
    ("What is our total?", "The total of which measure, for which facility and period?"),
    ("Is this compliant?", "What are you asking about, and against which framework or policy?"),
    ("What changed?", "Which document or measure do you mean, and between which periods?"),
    ("What is the limit?", "Which limit do you mean, and for which year?"),
    ("Do we need to report it?", "Which item do you mean, and under which framework?"),
]


def words(text: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def overlap(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a | b else 0.0


def cited(answer: str) -> str:
    return f"{answer.rstrip()} [1]"


def main() -> None:
    rng = random.Random(7)
    chunks = {c["id"]: c for c in map(json.loads, (TRAINING / "corpus" / "chunks.jsonl").open())}
    # Every generation pass, with a question asked twice kept once.
    unique = {}
    for path in sorted((TRAINING / "generated").glob("pairs*.jsonl")):
        for p in map(json.loads, path.open()):
            if p["chunk_id"] in chunks:
                unique.setdefault(" ".join(p["question"].lower().split()), p)
    pairs = list(unique.values())
    with (ROOT / "data" / "test" / "questions.csv").open() as handle:
        tests = [words(part) for row in csv.DictReader(handle) for part in row["question"].split(">>")]

    kept = [p for p in pairs if max(overlap(words(p["question"]), t) for t in tests) < TOO_CLOSE]
    ids = sorted(chunks)
    rng.shuffle(ids)
    held_out = set(ids[: int(len(ids) * VALIDATION_SHARE)])

    def other_passage(own: str, pool: list[str], question: str) -> str:
        """A passage from another document that shares little with the question."""
        while True:
            candidate = chunks[rng.choice(pool)]
            if candidate["source_file"] != chunks[own]["source_file"] and len(words(question) & words(candidate["text"])) < 0.5 * len(words(question)):
                return candidate["text"]

    splits = {"train": [], "val": []}
    for split, pool in (("train", [i for i in ids if i not in held_out]), ("val", sorted(held_out))):
        rows = splits[split]
        for pair in (p for p in kept if (p["chunk_id"] in held_out) == (split == "val")):
            text = chunks[pair["chunk_id"]]["text"]
            sources = [text]
            answer = cited(pair["answer"])
            if rng.random() < 0.5:  # The right passage is not always the first one.
                extra = other_passage(pair["chunk_id"], pool, pair["question"])
                if rng.random() < 0.5:
                    sources, answer = [extra, text], f"{pair['answer'].rstrip()} [2]"
                else:
                    sources = [text, extra]
            roll = rng.random()
            if roll < 0.2:  # Domain knowledge without any source in front of it.
                rows.append({"kind": "knowledge", "user": pair["question"], "answer": pair["answer"]})
            else:
                rows.append({"kind": "answer", "user": user_message(pair["question"], sources), "answer": answer})
            if rng.random() < 0.15:
                wrong = other_passage(pair["chunk_id"], pool, pair["question"])
                rows.append({"kind": "not_found", "user": user_message(pair["question"], [wrong]), "answer": NOT_FOUND})

        unclear = [(q.format(fuel=f), a.format(fuel=f)) for f in FUELS for q, a in UNCLEAR] + UNCLEAR_GENERAL
        rng.shuffle(unclear)
        for question, answer in unclear:
            if (split == "val") != (words(question) & {"petrol", "coal", "limit"} != set()):
                continue
            if max(overlap(words(question), t) for t in tests) >= TOO_CLOSE:
                continue
            rows.append({"kind": "clarify", "user": user_message(question, [chunks[rng.choice(pool)]["text"]]), "answer": answer})
        if split == "train":  # The documents themselves, to learn the vocabulary and formulas.
            rows.extend({"kind": "text", "user": "", "answer": chunks[i]["text"]} for i in pool)
        rng.shuffle(rows)

    out = TRAINING / "shared"
    out.mkdir(parents=True, exist_ok=True)
    summary = {"pairs_generated": len(pairs), "removed_as_close_to_test": len(pairs) - len(kept)}
    for split, rows in splits.items():
        (out / f"{split}.jsonl").write_text("".join(json.dumps(row) + "\n" for row in rows))
        summary[split] = {kind: sum(r["kind"] == kind for r in rows) for kind in ("answer", "knowledge", "not_found", "clarify", "text")}
    (out / "summary.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary))


if __name__ == "__main__":
    main()
