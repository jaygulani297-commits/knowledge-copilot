"""Builds the training passages: python -m kc_ml.train.corpus

chunks.jsonl holds public documents only and trains the shared model, which every
customer uses. northwind.jsonl holds that customer's internal files and may only train
Northwind's own version. The Finance memo is in neither: it is never trained on.
"""

import hashlib
import json
from pathlib import Path

from ..ingest.model import Table
from ..ingest.pipeline import _table_passages
from ..ingest.readers import READERS
from ..ingest.safety import Masker, is_instruction

ROOT = Path(__file__).resolve().parents[3]
STARTER = [
    "ESG_Data_Collection_SOP.pdf",
    "Emission_Factor_Selection_Policy.pdf",
    "Facility_Onboarding_Guide.docx",
    "Vendor_Guidelines.pdf",
]
MIN_CHARS, MAX_CHARS = 300, 1500


def chunks(path: Path):
    """Joins neighbouring paragraphs of one page, so a question has enough text behind it."""
    document = READERS[path.suffix[1:].lower()](path)
    masker = Masker()
    for block in document.blocks:
        if isinstance(block, Table):
            masker.learn_names(block.header, block.rows)

    current: list[str] = []
    where: tuple | None = None
    for block in document.blocks:
        for passage in _table_passages(block) if isinstance(block, Table) else [block]:
            if is_instruction(passage.text):
                continue
            text = masker.mask(passage.text)
            key = (passage.page, passage.sheet)
            if current and (key != where or sum(map(len, current)) + len(text) > MAX_CHARS):
                yield where, "\n".join(current)
                current = []
            where = key
            current.append(text)
    if current:
        yield where, "\n".join(current)


def write(out: Path, name: str, paths: list[Path]) -> list[dict]:
    seen: set[str] = set()
    listing = []
    with (out / name).open("w") as handle:
        for path in paths:
            count = 0
            for (page, sheet), text in chunks(path):
                digest = hashlib.sha256(" ".join(text.lower().split()).encode()).hexdigest()
                # Very short pieces are covers and captions. Very long ones are unsplit tables.
                if not MIN_CHARS <= len(text) <= 2 * MAX_CHARS or digest in seen:
                    continue
                seen.add(digest)
                count += 1
                handle.write(json.dumps({"id": digest[:12], "source_file": path.name,
                                         "page": page, "sheet": sheet, "text": text}) + "\n")
            listing.append({"file": path.name, "used_in": name, "chunks": count,
                            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
            print(f"{count:5d}  {path.name}")
    print(f"{len(seen):5d}  total in {name}")
    return listing


def main() -> None:
    public = [ROOT / "data" / "public" / item["file"]
              for item in json.loads((ROOT / "data" / "public" / "sources.json").read_text())]
    internal = [ROOT / "data" / "starter" / name for name in STARTER]

    out = ROOT / "data" / "training" / "corpus"
    out.mkdir(parents=True, exist_ok=True)
    listing = write(out, "chunks.jsonl", public) + write(out, "northwind.jsonl", internal)
    (out / "files.json").write_text(json.dumps(listing, indent=2))


if __name__ == "__main__":
    main()
