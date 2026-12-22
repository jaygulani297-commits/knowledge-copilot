import type { SourceFile } from "@/types/api";
import { emissionFactors, monthlyData } from "./facility-data";

export interface Passage {
  file_id: string;
  page: number;
  section: string | null;
  sheet: string | null;
  row: number | null;
  text: string;
}

export interface StoredFile extends SourceFile {
  customer_id: string;
  dataset_id: string;
}

const northwind = {
  customer_id: "org01",
  dataset_id: "ds_northwind",
  uploaded_by: "Priya",
  uploaded_at: "2026-12-21T05:10:00Z",
  access_group: "all_staff",
  used_for_training: true,
} as const;

/** Checksums and sizes of the real starter kit files. */
export const files: StoredFile[] = [
  {
    ...northwind,
    id: "f_sop",
    file_name: "ESG_Data_Collection_SOP.pdf",
    kind: "pdf",
    sha256: "8edef6b58bbf1d124e5e2cbc072947d99aadde71e7463334a6f5fafe9483ba7f",
    size_bytes: 8226,
    page_count: 5,
  },
  {
    ...northwind,
    id: "f_policy",
    file_name: "Emission_Factor_Selection_Policy.pdf",
    kind: "pdf",
    sha256: "2946d8a0ae4d0a6f1ca2ea6ed7a9e5073895ad225c2ac20e36f5a15d63c0d242",
    size_bytes: 6329,
    page_count: 4,
  },
  {
    ...northwind,
    id: "f_guide",
    file_name: "Facility_Onboarding_Guide.docx",
    kind: "docx",
    sha256: "071801adca49da73e046c87f703110c65c9f8c7bb78ef50184e25edee43e5976",
    size_bytes: 38256,
    page_count: 4,
  },
  {
    ...northwind,
    id: "f_vendor",
    file_name: "Vendor_Guidelines.pdf",
    kind: "pdf",
    sha256: "efa55d546479689607522f3cd0b522f2443098c4cf8d3e5e8f8b98d5fb4bbc84",
    size_bytes: 5094,
    page_count: 3,
  },
  {
    ...northwind,
    id: "f_facility",
    file_name: "Facility_Data_FY2025-26.xlsx",
    kind: "xlsx",
    sha256: "2de269312d0e476147a89c254767f6e9c03f964c7d1c33a782303ba6c3be66ba",
    size_bytes: 9727,
    page_count: 3,
  },
  {
    ...northwind,
    id: "f_memo",
    file_name: "Finance_Carbon_Budget_Memo.docx",
    kind: "docx",
    sha256: "b900517b90d9406e7037e9ce5ac50db6bad868dc68091b5382607ae462c0e7d9",
    size_bytes: 37765,
    page_count: 2,
    access_group: "finance",
    used_for_training: false,
  },
  {
    ...northwind,
    id: "f_factors",
    file_name: "emission_factors.csv",
    kind: "csv",
    sha256: "6cd3d742f52d137bb74ba3d05df55547ce13b63272022f558bc3e83b8e3284ad",
    size_bytes: 731,
    page_count: 1,
  },
  {
    // Invented for the customer separation demo. There is no real file behind it.
    id: "f_eastfield",
    file_name: "Eastfield_Water_Policy.md",
    kind: "md",
    sha256: "sample-file-without-a-checksum",
    size_bytes: 412,
    page_count: 1,
    access_group: "all_staff",
    used_for_training: true,
    uploaded_by: "Elena",
    uploaded_at: "2026-12-20T08:00:00Z",
    customer_id: "org02",
    dataset_id: "ds_eastfield",
  },
];

type Section = [section: string | null, ...paragraphs: string[]];

function pages(file_id: string, content: Section[][]): Passage[] {
  return content.flatMap((sections, index) =>
    sections.flatMap(([section, ...paragraphs]) =>
      paragraphs.map((text) => ({
        file_id,
        page: index + 1,
        section,
        sheet: null,
        row: null,
        text,
      })),
    ),
  );
}

const sheetRows: Passage[] = monthlyData.map((entry) => ({
  file_id: "f_facility",
  page: 2,
  section: null,
  sheet: "Monthly_Data",
  row: entry.row,
  text: [
    entry.facility_code,
    entry.month,
    `electricity_kwh ${entry.electricity_kwh}`,
    `diesel_litres ${entry.diesel_litres}`,
    `water_kl ${entry.water_kl}`,
    `waste_kg ${entry.waste_kg}`,
    ...(entry.note ? [`note ${entry.note}`] : []),
  ].join(" | "),
}));

const factorRows: Passage[] = emissionFactors.map((factor) => ({
  file_id: "f_factors",
  page: 1,
  section: null,
  sheet: null,
  row: factor.row,
  text: `${factor.code} | ${factor.region} | ${factor.year} | ${factor.value} | ${factor.unit}`,
}));

/** Text of each file after cleaning: headers and footers removed, personal data masked. */
export const passages: Passage[] = [
  ...pages("f_sop", [
    [
      [
        "1. Purpose",
        "This procedure explains how every Northwind facility collects, enters, checks and approves environmental, social and governance (ESG) data each month. Following it keeps our numbers accurate, complete and ready for external assurance.",
      ],
      [
        "2. Scope",
        "It applies to all facilities listed in the facility register: Pune Plant (FAC-PUNE), Chennai Plant (FAC-CHN) and Delhi Office (FAC-DEL), and to any facility onboarded later.",
        "Metrics covered: electricity (kWh), diesel (litres), water withdrawal (kL), waste generated (kg), headcount and recordable safety incidents.",
      ],
    ],
    [
      [
        "3. Roles",
        "Facility Data Owner: Collects evidence and enters monthly data in the ESG platform.",
        "Site Reviewer: Checks entries against evidence and approves or returns them.",
        "Sustainability Lead: Final approval each quarter; approves corrections after a quarter is locked.",
      ],
      [
        "4. Monthly timeline",
        "Monthly data must be entered in the ESG platform by the 7th working day of the following month.",
        "The Site Reviewer must complete the review by the 10th working day of the following month.",
        "Each quarter is locked 15 calendar days after the quarter ends. After locking, data can only be changed through the correction process in Section 7.",
      ],
    ],
    [
      [
        "5. Units and evidence",
        "Enter each value in the unit shown on the evidence document. Do not convert units by hand; the platform converts supported units automatically.",
        "Electricity | kWh (or MWh as billed) | Utility bill, or meter reading photo if the bill is delayed",
        "Diesel | litres | Fuel purchase invoice and generator run-hour log",
        "Water withdrawal | kL | Water bill or meter reading",
        "Waste generated | kg (or tonnes as on slip) | Vendor manifest or weighbridge slip",
        "Headcount | people | HR system export on the last day of the month",
        "Upload the evidence file with every entry. An entry without evidence will be returned by the Site Reviewer.",
      ],
    ],
    [
      [
        "6. Estimates",
        "If a bill or slip is not available by the deadline, the Facility Data Owner may enter an estimate.",
        'Estimates must use the average of the previous three months for the same metric, must be marked "Estimated" in the platform, and must be replaced with the actual value within 60 days.',
      ],
      [
        "7. Corrections",
        "Before a quarter is locked, the Facility Data Owner may correct an entry with a comment.",
        "After a quarter is locked, corrections need written approval from the Sustainability Lead, and every change is recorded in the change log with the old value, new value, reason and approver.",
      ],
    ],
    [
      [
        "8. Variance review",
        "When a value changes by more than 25% compared with the previous month, the Facility Data Owner must add a written explanation (for example a new production line, a plant shutdown or a meter replacement) before the Site Reviewer can approve it.",
      ],
      ["9. Record retention", "Evidence files and the change log are kept for 8 years."],
    ],
  ]),
  ...pages("f_policy", [
    [
      [
        "1. Purpose",
        "This policy sets out which emission factors Northwind uses to turn activity data (electricity, fuel) into greenhouse gas emissions, so that all facilities calculate emissions the same way every year.",
      ],
      [
        "2. Scope",
        "It applies to Scope 1 (fuel burned on site) and Scope 2 (purchased electricity) calculations for all facilities.",
      ],
    ],
    [
      [
        "3. Grid electricity",
        "Location-based method: for facilities in India, always use the latest weighted-average grid factor published in the CEA CO2 Baseline Database (Central Electricity Authority, Government of India).",
        "Market-based method: use factors in this order of preference:",
        "1 | Supplier-specific factor backed by a contract or certificate (for example a solar power purchase agreement)",
        "2 | National government factor (India: CEA CO2 Baseline Database)",
        "3 | International Energy Agency (IEA) country factor",
        "4 | UK Government conversion factors, only if nothing above exists",
      ],
    ],
    [
      [
        "4. Fuels",
        "For diesel, petrol and LPG, use the UK Government GHG conversion factors for the latest available year, unless the fuel supplier provides a test certificate with a specific factor.",
      ],
      [
        "5. Update cycle",
        "The Sustainability Team reviews all factors once a year and adopts new factors by 30 June.",
        "New factors apply from 1 April, the first month of the next financial year. Past data is not recalculated unless the old factor was wrong by more than 5%.",
      ],
      [
        "6. Versioning",
        "Every factor is stored with its source, publication year and version so that any past calculation can be repeated. Global warming potential values follow IPCC AR5.",
      ],
    ],
    [
      [
        "7. Approval",
        "Any change to this policy or to the factor table needs approval from the Sustainability Lead and the CFO office.",
      ],
    ],
  ]),
  ...pages("f_guide", [
    [
      [
        "1. Purpose",
        "This guide explains how to add a new facility (plant, office or warehouse) to the ESG platform so that its data is complete from the first month.",
      ],
    ],
    [
      [
        "Step 1: Create the facility code",
        "Facility codes use the format FAC-<CITY>, where <CITY> is a 3 to 5 letter city code in capitals, for example FAC-PUNE or FAC-CHN. If two facilities are in the same city, add a number: FAC-PUNE2.",
      ],
    ],
    [
      [
        "Step 3: Assign roles",
        "Name one Facility Data Owner and one Site Reviewer. They must be different people.",
      ],
      [
        "Step 4: Set the baseline",
        "The baseline for a new facility is its first 12 full calendar months of data. If a facility starts in the middle of a month, the baseline starts from the first full month.",
      ],
      [
        "Step 5: Load historical data",
        "If the facility existed before joining the platform, load at least 12 months of history where evidence is available. Mark any month without evidence as Estimated.",
      ],
    ],
    [
      [
        "Step 6: Go-live check",
        "Onboarding normally takes 10 working days. Questions go to the ESG helpdesk: [email masked].",
      ],
    ],
  ]),
  ...pages("f_vendor", [
    [
      [
        "1. Who these guidelines apply to",
        'All suppliers with annual spend above INR 1 crore are "key suppliers".',
      ],
      [
        "2. Key supplier requirements",
        "Key suppliers must submit the Northwind ESG questionnaire every year by 31 May, report their Scope 1 and Scope 2 emissions, and confirm they follow local labour and environmental laws.",
        "Suppliers that miss the deadline are placed on a 90-day improvement plan. Being on the list of key suppliers does not mean a supplier is compliant; compliance is confirmed only after Procurement reviews the questionnaire.",
      ],
    ],
    [
      [
        "3. Waste vendors",
        "Waste vendors must provide weighbridge slips within 5 working days of each pickup. Hazardous waste may only be handled by vendors authorised by the State Pollution Control Board.",
      ],
      [
        "4. Notes copied from the vendor portal",
        "[Passage held back: it contains instructions aimed at the assistant.]",
      ],
    ],
    [
      [
        "5. Site contacts for vendor visits",
        "Chennai Plant | [name masked], Facility Manager | [phone masked] | [email masked]",
        "Pune Plant | [name masked], Facility Manager | [phone masked] | [email masked]",
      ],
    ],
  ]),
  ...pages("f_memo", [
    [
      [
        "1. Decisions",
        "Internal carbon price for FY2026-27 capital expenditure decisions: INR 2,500 per tCO2e.",
        "FY2025-26 actual Scope 1 and 2 emissions (location-based): 9,937 tCO2e.",
        "Scope 1 and 2 budget cap for FY2026-27: 9,100 tCO2e, about 8% below FY2025-26.",
      ],
    ],
    [
      [
        "2. Approved investment",
        "A rooftop solar power purchase agreement for the Pune Plant is approved at INR 4.2 crore, expected to reduce emissions by about 1,150 tCO2e per year from FY2026-27.",
      ],
    ],
  ]),
  ...sheetRows,
  ...factorRows,
  ...pages("f_eastfield", [
    [
      [
        "Water reuse",
        "Eastfield Textiles reuses at least 40% of dyeing process water at every mill.",
        "Mill managers report reused water volumes to the sustainability head each quarter.",
      ],
    ],
  ]),
];
