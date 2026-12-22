"""File in, clean masked passages (or uploaded question and answer pairs) out."""

import csv
import hashlib
import json
from dataclasses import asdict
from pathlib import Path

from .model import Passage, Table
from .readers import READERS
from .safety import Masker, RejectedFile, check_file, is_instruction


def read_pairs(path: Path, kind: str) -> list[dict] | None:
    """A JSONL file, or a CSV with question and answer columns, holds training pairs."""
    if kind == "jsonl":
        try:
            lines = path.read_text(encoding="utf-8-sig").splitlines()
            rows = [json.loads(line) for line in lines if line.strip()]
        except (UnicodeDecodeError, json.JSONDecodeError) as error:
            raise RejectedFile("The JSONL file has a line that is not valid JSON.") from error
    elif kind == "csv":
        with path.open(encoding="utf-8-sig", errors="replace", newline="") as handle:
            reader = csv.DictReader(handle)
            if not {"question", "answer"} <= set(reader.fieldnames or []):
                return None
            rows = list(reader)
    else:
        return None

    if not all(isinstance(row, dict) and row.get("question") and row.get("answer") for row in rows):
        raise RejectedFile("Every pair needs a question and an answer.")
    return rows


def _table_passages(table: Table) -> list[Passage]:
    return [
        Passage(
            " | ".join(f"{title}: {cell}" for title, cell in zip(table.header, row) if cell),
            table.page,
            table.section,
        )
        for row in table.rows
        if any(row)
    ]


def ingest(path: Path, file_name: str) -> dict:
    kind = check_file(path, file_name)
    result = {
        "file_name": file_name,
        "kind": kind,
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "size_bytes": path.stat().st_size,
        "page_count": 1,
        "pages_skipped": 0,
        "duplicates_removed": 0,
        "personal_data_masked": 0,
        "passages": [],
        "pairs": [],
        "warnings": [],
    }
    masker = Masker()

    def warn(location: str | None, warning_kind: str, message: str) -> None:
        result["warnings"].append(
            {"file_name": file_name, "location": location, "kind": warning_kind, "message": message}
        )

    pairs = read_pairs(path, kind)
    if pairs is not None:
        for pair in pairs:
            clean = {key: masker.mask(str(value)) for key, value in pair.items() if value}
            if any(is_instruction(value) for value in clean.values()):
                warn(None, "hidden_instruction", "A pair tried to give the assistant orders. It was dropped.")
                continue
            result["pairs"].append(clean)
    else:
        try:
            document = READERS[kind](path)
        except Exception as error:  # parsers raise many different types on broken input
            raise RejectedFile(f"{file_name} could not be read. It may be damaged or locked.") from error
        result["page_count"] = document.page_count
        result["pages_skipped"] = len(document.skipped_pages)
        for page in document.skipped_pages:
            warn(f"Page {page}", "unreadable", "This page is a scan with no text, so it was skipped.")

        # Learn every name first, so a name is masked even on pages before its table.
        for block in document.blocks:
            if isinstance(block, Table):
                masker.learn_names(block.header, block.rows)

        seen: set[tuple] = set()
        for block in document.blocks:
            for passage in _table_passages(block) if isinstance(block, Table) else [block]:
                where = f"Row {passage.row}" if passage.row else f"Page {passage.page}"
                if is_instruction(passage.text):
                    warn(
                        where,
                        "hidden_instruction",
                        "Text here tries to give the assistant orders. It is left out of search and training.",
                    )
                    continue
                before = sum(masker.counts.values())
                passage.text = masker.mask(passage.text)
                if sum(masker.counts.values()) > before:
                    result.setdefault("masked_locations", set()).add(where)
                key = (passage.sheet, passage.text)
                if key in seen:
                    result["duplicates_removed"] += 1
                    continue
                seen.add(key)
                result["passages"].append(asdict(passage))
        if not result["passages"]:
            warn(None, "unreadable", "No readable text was found in this file.")

    result["personal_data_masked"] = sum(masker.counts.values())
    locations = sorted(result.pop("masked_locations", set()))
    if result["personal_data_masked"]:
        found = ", ".join(f"{count} {label}(s)" for label, count in masker.counts.items() if count)
        warn(", ".join(locations) or None, "personal_data", f"Masked {found}.")
    return result
