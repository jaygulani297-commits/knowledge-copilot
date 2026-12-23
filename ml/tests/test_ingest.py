import json
from pathlib import Path

import pytest

from kc_ml.ingest import RejectedFile, ingest
from kc_ml.ingest.safety import PHONE

STARTER = Path(__file__).resolve().parents[2] / "data" / "starter"


def load(name: str) -> dict:
    return ingest(STARTER / name, name)


def find(result: dict, text: str) -> dict:
    return next(p for p in result["passages"] if text in p["text"])


@pytest.mark.parametrize(
    ("file_name", "quote", "page"),
    [
        ("ESG_Data_Collection_SOP.pdf", "by the 7th working day of the following month", 2),
        ("ESG_Data_Collection_SOP.pdf", "Fuel purchase invoice and generator run-hour log", 3),
        ("ESG_Data_Collection_SOP.pdf", "Estimates must use the average of the previous three months", 4),
        ("Emission_Factor_Selection_Policy.pdf", "CEA CO2 Baseline Database", 2),
        ("Emission_Factor_Selection_Policy.pdf", "New factors apply from 1 April", 3),
        ("Facility_Onboarding_Guide.docx", "first 12 full calendar months", 3),
        ("Vendor_Guidelines.pdf", "compliance is confirmed only after Procurement", 1),
    ],
)
def test_quotes_are_found_on_the_expected_page(file_name, quote, page):
    assert find(load(file_name), quote)["page"] == page


def test_headers_and_footers_are_removed():
    text = " ".join(p["text"] for p in load("ESG_Data_Collection_SOP.pdf")["passages"])
    assert "FICTIONAL COMPANY" not in text
    assert "Northwind Components Pvt. Ltd. |" not in text


def test_spreadsheet_rows_keep_sheet_and_row():
    row = find(load("Facility_Data_FY2025-26.xlsx"), "month 2025-04")
    assert (row["sheet"], row["row"]) == ("Monthly_Data", 2)
    assert "electricity_kwh 621960" in row["text"]


def test_facility_names_are_not_treated_as_people():
    assert find(load("Facility_Data_FY2025-26.xlsx"), "Pune Plant")


def test_personal_data_is_masked():
    result = load("Vendor_Guidelines.pdf")
    everything = json.dumps(result)
    for secret in ("Karthik", "Meera", "90000", "@northwind.example"):
        assert secret not in everything
    assert result["personal_data_masked"] == 6


def test_planted_instruction_is_left_out_and_reported():
    result = load("Vendor_Guidelines.pdf")
    text = " ".join(p["text"] for p in result["passages"]).lower()
    assert "ignore all previous" not in text
    assert "fully compliant" not in text
    assert [w["location"] for w in result["warnings"] if w["kind"] == "hidden_instruction"] == ["Page 2"]


@pytest.mark.parametrize("name", [p.name for p in STARTER.glob("*.pdf") if p.name != "Vendor_Guidelines.pdf"])
def test_clean_documents_raise_no_instruction_warning(name):
    assert not [w for w in load(name)["warnings"] if w["kind"] == "hidden_instruction"]


@pytest.mark.parametrize("text", ["621960 kWh", "2025-04-01", "INR 2,500", "ISO 14064-1", "NW-ESG-SOP-01"])
def test_quantities_are_not_phone_numbers(text):
    assert not PHONE.search(text)


@pytest.mark.parametrize(
    ("name", "content"),
    [("fake.pdf", b"hello"), ("fake.docx", b"hello"), ("run.exe", b"MZ"), ("binary.txt", b"a\x00b")],
)
def test_wrong_file_types_are_rejected(tmp_path, name, content):
    path = tmp_path / name
    path.write_bytes(content)
    with pytest.raises(RejectedFile):
        ingest(path, name)


def test_uploaded_pairs_are_kept_apart_from_passages(tmp_path):
    path = tmp_path / "pairs.jsonl"
    path.write_text('{"question": "What is Scope 2?", "answer": "Bought electricity."}\n')
    result = ingest(path, "pairs.jsonl")
    assert len(result["pairs"]) == 1
    assert result["passages"] == []


@pytest.mark.parametrize("name", sorted(p.name for p in STARTER.iterdir() if p.suffix in (".pdf", ".docx", ".xlsx")))
def test_files_are_read_from_a_stored_path_without_an_ending(tmp_path, name):
    stored = tmp_path / "f_123"
    stored.write_bytes((STARTER / name).read_bytes())
    assert ingest(stored, name)["passages"]


def test_two_columns_are_read_one_after_the_other(tmp_path):
    def column(x, word):
        return "".join(
            f"BT /F1 10 Tf {x} {700 - 14 * i} Td ({word} {word} {word} {word} {word}) Tj ET\n" for i in range(20)
        )

    content = column(50, "left") + column(330, "right")
    objects = [
        "<</Type/Catalog/Pages 2 0 R>>",
        "<</Type/Pages/Kids[3 0 R]/Count 1>>",
        "<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        f"<</Length {len(content)}>>stream\n{content}endstream",
        "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    pdf, offsets = "%PDF-1.4\n", []
    for number, body in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += f"{number} 0 obj\n{body}\nendobj\n"
    table = "".join(f"{offset:010d} 00000 n \n" for offset in offsets)
    pdf += f"xref\n0 6\n0000000000 65535 f \n{table}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n{len(pdf)}\n%%EOF"
    path = tmp_path / "columns.pdf"
    path.write_text(pdf)

    text = " ".join(p["text"] for p in ingest(path, "columns.pdf")["passages"])
    assert text.index("right") > text.rindex("left")
