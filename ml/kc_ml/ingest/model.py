"""Shapes shared by the readers and the pipeline."""

from dataclasses import dataclass, field


@dataclass
class Passage:
    """One searchable piece of a file. `text` is what quotes are checked against."""

    text: str
    page: int
    section: str | None = None
    sheet: str | None = None
    row: int | None = None


@dataclass
class Table:
    """A table found in a document. Kept as cells until personal data is masked."""

    header: list[str]
    rows: list[list[str]]
    page: int
    section: str | None = None


@dataclass
class Document:
    page_count: int
    blocks: list[Passage | Table] = field(default_factory=list)
    skipped_pages: list[int] = field(default_factory=list)
