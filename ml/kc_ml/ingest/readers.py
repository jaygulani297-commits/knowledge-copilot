"""One reader per file type. Every block keeps where it came from."""

import csv
import re
from collections import Counter
from pathlib import Path

import docx
import openpyxl
import pdfplumber
from docx.oxml.ns import qn

from .model import Document, Passage, Table

HEADING = re.compile(r"^(?:\d+\.|Step \d+:)\s+\S.{0,80}$")


def _clean(value: object) -> str:
    return " ".join(str(value).split()) if value is not None else ""


def _row_text(header: list[str], cells: list[str]) -> str:
    return " | ".join(f"{title} {cell}".strip() for title, cell in zip(header, cells) if cell)


# ---- PDF


def _outside(boxes):
    def keep(item) -> bool:
        x = (item["x0"] + item["x1"]) / 2
        y = (item["top"] + item["bottom"]) / 2
        return not any(x0 <= x <= x1 and top <= y <= bottom for x0, top, x1, bottom in boxes)

    return keep


def _shape(line: str) -> str:
    """Page numbers differ between pages, so compare lines with digits blanked."""
    return re.sub(r"\d+", "#", line)


def _gutter(page) -> float | None:
    """The x position of the gap between two text columns, or None for a single column."""
    words = page.extract_words()
    if len(words) < 80:
        return None
    candidates = range(int(page.width * 0.35), int(page.width * 0.65), 3)
    crossing = {x: sum(word["x0"] < x < word["x1"] for word in words) for x in candidates}
    x = min(crossing, key=lambda item: (crossing[item], abs(item - page.width / 2)))
    left = sum(word["x1"] <= x for word in words)
    # A few headings may span both columns. Both sides must hold a real share of the text.
    if crossing[x] > 0.02 * len(words) or not 0.25 < left / len(words) < 0.75:
        return None
    return x


def _lines(page, boxes, gutter):
    """Lines outside tables, the whole left column before the right one."""
    sides = [(None, None)] if gutter is None else [(None, gutter), (gutter, None)]
    for column, (start, end) in enumerate(sides):

        def keep(item, start=start, end=end) -> bool:
            if item.get("object_type") != "char":
                return True
            middle = (item["x0"] + item["x1"]) / 2
            inside = (start is None or middle >= start) and (end is None or middle < end)
            return inside and _outside(boxes)(item)

        for line in page.filter(keep).extract_text_lines(return_chars=False):
            yield column, line["top"], line["bottom"], _clean(line["text"])


def read_pdf(path: Path) -> Document:
    pages = []
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            tables = page.find_tables()
            boxes = [table.bbox for table in tables]
            items = list(_lines(page, boxes, _gutter(page)))
            for table in tables:
                cells = [[_clean(cell) for cell in row] for row in table.extract()]
                items.append((0, table.bbox[1], table.bbox[3], cells))
            pages.append((sorted(items, key=lambda item: item[:2]), bool(page.images)))

    # A line near the top or bottom of most pages is a header or footer.
    edges = Counter()
    for items, _ in pages:
        text = [value for *_, value in items if isinstance(value, str)]
        edges.update({_shape(line) for line in text[:2] + text[-2:]})
    repeated = {
        shape for shape, seen in edges.items() if len(pages) > 1 and seen >= max(2, 0.6 * len(pages))
    }

    document = Document(page_count=len(pages))
    section = None
    for number, (items, has_images) in enumerate(pages, 1):
        if not items:
            if has_images:
                document.skipped_pages.append(number)
            continue
        paragraph: list[str] = []
        previous_bottom = None

        def flush() -> None:
            if paragraph:
                document.blocks.append(Passage(" ".join(paragraph), number, section))
                paragraph.clear()

        for _, top, bottom, value in items:
            if isinstance(value, list):
                flush()
                if value:
                    document.blocks.append(Table(value[0], value[1:], number, section))
                previous_bottom = bottom
                continue
            if _shape(value) in repeated:
                continue
            gap = previous_bottom is not None and not -2 <= top - previous_bottom <= 0.6 * (bottom - top)
            if HEADING.match(value) and not value.endswith("."):
                flush()
                section = value
            else:
                if gap:
                    flush()
                paragraph.append(value)
            previous_bottom = bottom
        flush()
    return document


# ---- DOCX


def read_docx(path: Path) -> Document:
    source = docx.Document(str(path))
    document = Document(page_count=1)
    section = None
    page = 1
    for child in source.element.body.iterchildren():
        if child.tag == qn("w:p"):
            paragraph = docx.text.paragraph.Paragraph(child, source)
            # Only hard page breaks are known. Word decides soft breaks when it renders.
            if paragraph.paragraph_format.page_break_before or any(
                item.get(qn("w:type")) == "page" for item in child.iter(qn("w:br"))
            ):
                page += 1
            text = _clean(paragraph.text)
            if not text:
                continue
            if paragraph.style.name.startswith(("Heading", "Title")):
                section = text
            else:
                document.blocks.append(Passage(text, page, section))
        elif child.tag == qn("w:tbl"):
            rows = [
                [_clean(cell.text) for cell in row.cells]
                for row in docx.table.Table(child, source).rows
            ]
            if rows:
                document.blocks.append(Table(rows[0], rows[1:], page, section))
    document.page_count = page
    return document


# ---- Spreadsheets


def _sheet_blocks(rows: list[list[str]], page: int, sheet: str | None):
    """Rows keep their real row number. The first row with two or more cells is the header."""
    header: list[str] | None = None
    start = next((i for i, row in enumerate(rows) if sum(map(bool, row)) > 1), None)
    for index, cells in enumerate(rows):
        if not any(cells):
            continue
        if start is None or index < start:
            yield Passage(" ".join(filter(None, cells)), page, sheet, sheet, index + 1)
        elif index == start:
            header = cells
        else:
            yield Passage(_row_text(header, cells), page, sheet, sheet, index + 1)


def read_xlsx(path: Path) -> Document:
    # data_only reads stored results, so formulas are never run.
    # An open file, because openpyxl refuses a path without an .xlsx ending.
    handle = path.open("rb")
    workbook = openpyxl.load_workbook(handle, data_only=True, read_only=True)
    document = Document(page_count=len(workbook.sheetnames))
    for page, sheet in enumerate(workbook.worksheets, 1):
        rows = [[_clean(cell) for cell in row] for row in sheet.iter_rows(values_only=True)]
        document.blocks.extend(_sheet_blocks(rows, page, sheet.title))
    workbook.close()
    handle.close()
    return document


def read_csv(path: Path) -> Document:
    with path.open(encoding="utf-8-sig", errors="replace", newline="") as handle:
        rows = [[_clean(cell) for cell in row] for row in csv.reader(handle)]
    return Document(page_count=1, blocks=list(_sheet_blocks(rows, 1, None)))


# ---- Text


def read_text(path: Path) -> Document:
    document = Document(page_count=1)
    section = None
    for block in re.split(r"\n\s*\n", path.read_text(encoding="utf-8-sig", errors="replace")):
        lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("#"):
                section = _clean(line.lstrip("#"))
            elif line.strip():
                lines.append(line)
        if lines:
            document.blocks.append(Passage(_clean(" ".join(lines)), 1, section))
    return document


READERS = {
    "pdf": read_pdf,
    "docx": read_docx,
    "xlsx": read_xlsx,
    "csv": read_csv,
    "md": read_text,
    "txt": read_text,
}
