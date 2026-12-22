import type { ExampleOrigin, ExampleSplit, ExampleStatus, TrainingExample } from "@/types/api";

type Row = [
  question: string,
  answer: string,
  source_file: string,
  location: string,
  quote: string,
  status?: ExampleStatus,
  split?: ExampleSplit,
  origin?: ExampleOrigin,
];

// None of the hiring team's starter questions appear here: those are test-only.
const northwind: Row[] = [
  [
    "Who gives the final approval for ESG data each quarter?",
    "The Sustainability Lead gives the final approval each quarter.",
    "ESG_Data_Collection_SOP.pdf",
    "Page 2",
    "Final approval each quarter; approves corrections after a quarter is locked.",
    "kept",
  ],
  [
    "How long are evidence files kept?",
    "Evidence files and the change log are kept for 8 years.",
    "ESG_Data_Collection_SOP.pdf",
    "Page 5",
    "Evidence files and the change log are kept for 8 years.",
    "kept",
  ],
  [
    "When does a monthly change need a written explanation?",
    "When a value changes by more than 25% compared with the previous month.",
    "ESG_Data_Collection_SOP.pdf",
    "Page 5",
    "When a value changes by more than 25% compared with the previous month",
  ],
  [
    "When is a quarter locked?",
    "15 calendar days after the quarter ends.",
    "ESG_Data_Collection_SOP.pdf",
    "Page 2",
    "Each quarter is locked 15 calendar days after the quarter ends.",
    "pending",
    "test",
  ],
  [
    "Should I convert MWh to kWh before entering electricity data?",
    "No. Enter the value in the unit on the bill. The platform converts supported units automatically.",
    "ESG_Data_Collection_SOP.pdf",
    "Page 3",
    "Do not convert units by hand; the platform converts supported units automatically.",
  ],
  [
    "Which factors do we use for diesel, petrol and LPG?",
    "The UK Government GHG conversion factors for the latest available year, unless the supplier provides a test certificate with a specific factor.",
    "Emission_Factor_Selection_Policy.pdf",
    "Page 3",
    "For diesel, petrol and LPG, use the UK Government GHG conversion factors for the latest available year",
    "kept",
  ],
  [
    "Which global warming potential values does Northwind follow?",
    "Northwind follows the IPCC AR5 values.",
    "Emission_Factor_Selection_Policy.pdf",
    "Page 3",
    "Global warming potential values follow IPCC AR5.",
    "pending",
    "test",
  ],
  [
    "Who approves a change to the factor table?",
    "The Sustainability Lead and the CFO office.",
    "Emission_Factor_Selection_Policy.pdf",
    "Page 4",
    "needs approval from the Sustainability Lead and the CFO office",
  ],
  [
    "Can one person be both Facility Data Owner and Site Reviewer?",
    "No. They must be different people.",
    "Facility_Onboarding_Guide.docx",
    "Page 3",
    "They must be different people.",
    "kept",
  ],
  [
    "How long does facility onboarding take?",
    "Onboarding normally takes 10 working days.",
    "Facility_Onboarding_Guide.docx",
    "Page 4",
    "Onboarding normally takes 10 working days.",
  ],
  [
    "How soon must a waste vendor send weighbridge slips?",
    "Within 5 working days of each pickup.",
    "Vendor_Guidelines.pdf",
    "Page 2",
    "Waste vendors must provide weighbridge slips within 5 working days of each pickup.",
  ],
  [
    "What happens in the vendor portal?",
    "The vendor portal has notes.",
    "Vendor_Guidelines.pdf",
    "Page 2",
    "Notes copied from the vendor portal",
    "removed",
  ],
  [
    "What is Northwind's biodiversity target?",
    "I could not find this in the trained data.",
    "None",
    "No source",
    "",
  ],
  [
    "What is the emission factor?",
    "Which fuel or electricity grid do you mean, and for which year?",
    "None",
    "No source",
    "",
  ],
];

const eastfield: Row[] = [
  [
    "How much dyeing water does Eastfield reuse?",
    "At least 40% at every mill.",
    "Eastfield_Water_Policy.md",
    "Page 1",
    "reuses at least 40% of dyeing process water at every mill",
    "kept",
  ],
];

function build(dataset_id: string, prefix: string, rows: Row[]): TrainingExample[] {
  return rows.map(
    (
      [question, answer, source_file, location, quote, status = "pending", split = "train", origin = "generated"],
      index,
    ) => ({
      id: `${prefix}_${index + 1}`,
      dataset_id,
      question,
      answer,
      source_file,
      location,
      quote,
      status,
      split,
      origin,
    }),
  );
}

export const examples = [
  ...build("ds_northwind", "ex_nw", northwind),
  ...build("ds_eastfield", "ex_ef", eastfield),
];
