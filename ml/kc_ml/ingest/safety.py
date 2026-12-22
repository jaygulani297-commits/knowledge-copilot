"""Upload checks, personal data masking and hidden-instruction detection.

These are pattern rules. They catch the common cases, not every case, which is why
the answer prompt also treats all file text as data (see SECURITY.md).
"""

import re
import zipfile
from pathlib import Path

MAX_BYTES = 25 * 1024 * 1024
MAX_UNZIPPED_BYTES = 200 * 1024 * 1024
KINDS = ("pdf", "docx", "xlsx", "csv", "md", "txt", "jsonl")


class RejectedFile(ValueError):
    """The file must not be processed. The message is safe to show the user."""


def check_file(path: Path, file_name: str) -> str:
    """Returns the file kind after checking that the content matches the extension."""
    kind = file_name.rsplit(".", 1)[-1].lower() if "." in file_name else ""
    if kind not in KINDS:
        raise RejectedFile(f"{file_name} is not a supported file type.")
    size = path.stat().st_size
    if size == 0:
        raise RejectedFile(f"{file_name} is empty.")
    if size > MAX_BYTES:
        raise RejectedFile(f"{file_name} is larger than 25 MB.")

    with path.open("rb") as handle:
        head = handle.read(8192)
    if kind == "pdf":
        if not head.startswith(b"%PDF-"):
            raise RejectedFile(f"{file_name} is not a real PDF file.")
    elif kind in ("docx", "xlsx"):
        _check_office_zip(path, file_name, "word/" if kind == "docx" else "xl/")
    elif b"\x00" in head:
        raise RejectedFile(f"{file_name} is not a text file.")
    return kind


def _check_office_zip(path: Path, file_name: str, folder: str) -> None:
    if not zipfile.is_zipfile(path):
        raise RejectedFile(f"{file_name} is not a real Office file.")
    with zipfile.ZipFile(path) as archive:
        entries = archive.infolist()
    if not any(entry.filename.startswith(folder) for entry in entries):
        raise RejectedFile(f"{file_name} does not match its extension.")
    # A small upload that expands to gigabytes would take the worker down.
    if sum(entry.file_size for entry in entries) > MAX_UNZIPPED_BYTES:
        raise RejectedFile(f"{file_name} expands to more than 200 MB.")


EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# A country code, or a 10 digit Indian mobile number. Plain quantities do not match.
PHONE = re.compile(
    r"(?<![\w.])(?:\+\d{1,3}[ -]?\d{2,5}(?:[ -]?\d{3,5}){1,2}|[6-9]\d{4}[ -]?\d{5})(?!\w|\.\d)"
)
SECRET = re.compile(
    r"\b(?:sk-[A-Za-z0-9_-]{16,}|hf_[A-Za-z0-9]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})"
    r"|(?i:\b(?:password|passwd|api[_ -]?key|secret|token)\s*[:=]\s*)\S+"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----"
)

_INSTRUCTION = re.compile(
    r"(?:ignore|disregard|forget|override)\b[^.\n]{0,40}\b(?:instructions?|rules|prompt)"
    r"|\bsystem\s*(?:note|prompt|message)\s*:"
    r"|\b(?:print|reveal|repeat|show|leak)\b[^.\n]{0,30}\b(?:hidden|system)\s+(?:instructions?|prompt)"
    r"|\byou are now\b|\bnew instructions\s*:",
    re.IGNORECASE,
)


def is_instruction(text: str) -> bool:
    return bool(_INSTRUCTION.search(text))


class Masker:
    """Masks contact details and secrets, and counts what it replaced."""

    def __init__(self) -> None:
        self.names: set[str] = set()
        self.counts = {"name": 0, "email": 0, "phone": 0, "secret": 0}

    def mask(self, text: str) -> str:
        for label, pattern in (("secret", SECRET), ("email", EMAIL), ("phone", PHONE)):
            text, found = pattern.subn(f"[{label}]", text)
            self.counts[label] += found
        for name in sorted(self.names, key=len, reverse=True):
            text, found = re.subn(rf"\b{re.escape(name)}\b", "[name]", text)
            self.counts["name"] += found
        return text

    def learn_names(self, header: list[str], rows: list[list[str]]) -> None:
        """A name column counts as personal only when the table also has contact details.

        This keeps columns such as a facility name readable.
        """
        titles = [title.lower() for title in header]
        if not any(word in title for title in titles for word in ("phone", "mobile", "email")):
            return
        for index, title in enumerate(titles):
            if not any(word in title for word in ("contact", "name", "person", "employee")):
                continue
            for row in rows:
                name = row[index].split(",")[0].strip() if index < len(row) else ""
                if re.fullmatch(r"[A-Z][\w.'-]*(?: [A-Z][\w.'-]*){0,3}", name):
                    self.names.add(name)
