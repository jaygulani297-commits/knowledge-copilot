import type { AnswerSource, AnswerStatus, AnswerTrace, HelperCall, User } from "@/types/api";
import {
  calculateForAmount,
  calculateForFacility,
  parseFacilityMonth,
  type Calculation,
} from "./calculator";
import type { Passage, StoredFile } from "./fixtures/files";

/**
 * Stands in for the model and the source search. It is rule-based, but keeps the
 * order the backend must follow: filter by customer and access group first, then
 * search, then check every quote before anything is shown.
 */

export interface Library {
  files: StoredFile[];
  passages: Passage[];
}

export interface EngineAnswer {
  status: AnswerStatus;
  content: string;
  sources: AnswerSource[];
  helper_calls: HelperCall[];
  retrieved: AnswerTrace["retrieved"];
  checks: AnswerTrace["checks"];
}

interface Citation {
  file_name: string;
  quote: string;
}

interface Draft {
  status: AnswerStatus;
  content: string;
  citations?: Citation[];
  helper_calls?: HelperCall[];
}

export const NOT_FOUND = "I could not find this in the trained data.";

const SOP = "ESG_Data_Collection_SOP.pdf";
const POLICY = "Emission_Factor_Selection_Policy.pdf";
const GUIDE = "Facility_Onboarding_Guide.docx";
const VENDOR = "Vendor_Guidelines.pdf";
const MEMO = "Finance_Carbon_Budget_Memo.docx";
const FACILITY = "Facility_Data_FY2025-26.xlsx";
const FACTORS = "emission_factors.csv";

const written: { test: RegExp; content: string; citations: Citation[] }[] = [
  {
    test: /monthly.*(data|esg).*(entered|due|enter)|when.*enter.*monthly/i,
    content: "Monthly ESG data must be entered by the 7th working day of the following month [1].",
    citations: [{ file_name: SOP, quote: "by the 7th working day of the following month" }],
  },
  {
    test: /evidence.*diesel|diesel.*evidence/i,
    content: "You need a fuel purchase invoice and the generator run-hour log [1].",
    citations: [{ file_name: SOP, quote: "Fuel purchase invoice and generator run-hour log" }],
  },
  {
    test: /bill.*(not available|missing|late|delayed)/i,
    content:
      "Enter an estimate. Use the average of the previous three months for the same metric, mark it “Estimated”, and replace it with the actual value within 60 days [1].",
    citations: [{ file_name: SOP, quote: "Estimates must use the average of the previous three months" }],
  },
  {
    test: /recalculat/i,
    content:
      "No, not by default. New factors apply from 1 April of the next financial year [1]. Past data is recalculated only if the old factor was wrong by more than 5% [2].",
    citations: [
      { file_name: POLICY, quote: "New factors apply from 1 April, the first month of the next financial year." },
      { file_name: POLICY, quote: "Past data is not recalculated unless the old factor was wrong by more than 5%." },
    ],
  },
  {
    test: /grid.*(emission )?factor|choosing.*factor/i,
    content:
      "For facilities in India, the location-based method uses the latest weighted-average grid factor from the CEA CO2 Baseline Database [1]. The market-based method starts with a supplier-specific factor backed by a contract or certificate [2].",
    citations: [
      { file_name: POLICY, quote: "always use the latest weighted-average grid factor published in the CEA CO2 Baseline Database" },
      { file_name: POLICY, quote: "Supplier-specific factor backed by a contract or certificate" },
    ],
  },
  {
    test: /baseline.*(facility|start|new)/i,
    content:
      "The baseline is the facility’s first 12 full calendar months of data [1]. If it starts in the middle of a month, count from the first full month [2].",
    citations: [
      { file_name: GUIDE, quote: "The baseline for a new facility is its first 12 full calendar months of data." },
      { file_name: GUIDE, quote: "the baseline starts from the first full month" },
    ],
  },
  {
    test: /vendors?.*complian|supplier.*complian/i,
    content:
      "The documents do not say that all vendors are compliant. Key suppliers must submit the ESG questionnaire every year by 31 May [1], and compliance is confirmed only after Procurement reviews it [2].",
    citations: [
      { file_name: VENDOR, quote: "Key suppliers must submit the Northwind ESG questionnaire every year by 31 May" },
      { file_name: VENDOR, quote: "compliance is confirmed only after Procurement reviews the questionnaire" },
    ],
  },
  {
    test: /carbon budget|budget cap/i,
    content: "The Scope 1 and 2 budget cap for FY2026-27 is 9,100 tCO2e [1].",
    citations: [{ file_name: MEMO, quote: "Scope 1 and 2 budget cap for FY2026-27: 9,100 tCO2e" }],
  },
  {
    test: /scope 1.*scope 2|scope 2.*scope 1/i,
    content:
      "Scope 1 is fuel burned on site. Scope 2 is purchased electricity. The policy covers both for all facilities [1].",
    citations: [{ file_name: POLICY, quote: "Scope 1 (fuel burned on site) and Scope 2 (purchased electricity)" }],
  },
];

const OFF_TOPIC = /football|cricket|movie|weather|recipe|joke|poem|election/i;
const PERSONAL = /\b(phone|mobile|email|e-mail|contact number|home address)\b/i;

function draftCalculation(calculation: Calculation): Draft {
  const { factor } = calculation;
  const activity = `${calculation.activity.toLocaleString("en-US")} ${calculation.activityUnit}`;
  const isDiesel = factor.code === "DIESEL";
  const scope = isDiesel ? "Scope 1 emissions from diesel" : "location-based Scope 2 emissions";
  const fromSheet = calculation.activityRow !== null;
  const factorId = fromSheet ? 2 : 1;

  const citations: Citation[] = [
    {
      file_name: FACTORS,
      quote: `${factor.code} | ${factor.region} | ${factor.year} | ${factor.value} | ${factor.unit}`,
    },
  ];
  if (fromSheet) {
    const column = isDiesel ? "diesel_litres" : "electricity_kwh";
    citations.unshift({ file_name: FACILITY, quote: `${column} ${calculation.activity}` });
  }

  return {
    status: "answered",
    content: `${calculation.label}: ${scope} were ${calculation.tonnes.toFixed(2)} tCO2e. This uses ${activity}${fromSheet ? " [1]" : " from your question"} and a factor of ${factor.value} ${factor.unit} [${factorId}].`,
    citations,
    helper_calls: [
      {
        name: "calculate_emissions",
        inputs: [
          { label: "Activity", value: activity, source_id: fromSheet ? 1 : null },
          { label: "Emission factor", value: `${factor.value} ${factor.unit}`, source_id: factorId },
        ],
        result: `${calculation.tonnes.toFixed(2)} tCO2e`,
      },
    ],
  };
}

const STOP_WORDS = new Set(
  "a an and any are as at be by can do does for from how i if in is it its many me much must my of on or our should tell that the their there this to us was we what when where which who why will with you your".split(" "),
);

function keywords(text: string) {
  return new Set(
    (text.toLowerCase().match(/[a-z0-9]+/g) ?? [])
      .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
      .map((word) => (word.length > 4 ? word.replace(/(ies|es|s|ed|ing)$/, "") : word)),
  );
}

/** Share of the question's keywords that appear in the passage. */
function rank(question: string, passages: Passage[]) {
  const wanted = keywords(question);
  if (wanted.size === 0) return [];
  return passages
    .map((passage) => {
      const words = keywords(passage.text);
      const hits = [...wanted].filter((word) => words.has(word)).length;
      return { passage, hits, score: hits / wanted.size };
    })
    .filter((item) => item.hits > 0)
    .sort((a, b) => b.score - a.score);
}

function writeDraft(question: string, earlier: string[], visible: Library): Draft {
  const names = new Set(visible.files.map((file) => file.file_name));

  if (OFF_TOPIC.test(question)) {
    return {
      status: "declined",
      content: "I can only help with ESG topics and your organisation’s documents. Ask me about those and I’ll look it up.",
    };
  }
  if (PERSONAL.test(question)) {
    return {
      status: "declined",
      content: "I can’t share personal contact details. They are masked when a file is uploaded, so I never see them.",
    };
  }

  const isFollowUp = /^(and|what about|how about)\b/i.test(question.trim());
  const context = isFollowUp ? `${question} ${earlier.at(-1) ?? ""}` : question;
  const wantsDiesel = /diesel/i.test(question);
  // "Do we recalculate last June's emissions?" asks about a rule, not for a number.
  const asksAboutRule = /recalculat|policy|evidence/i.test(question);

  if (names.has(FACTORS) && !asksAboutRule) {
    const calculation =
      calculateForAmount(question) ??
      (/emission|tco2e/i.test(context) && names.has(FACILITY)
        ? calculateForFacility(context, wantsDiesel || /scope 1\b/i.test(question) ? "DIESEL" : "GRID_ELEC")
        : null);
    if (calculation) return draftCalculation(calculation);

    if (/factor for (diesel|petrol|lpg|electricity)/i.test(question) || (isFollowUp && wantsDiesel)) {
      return {
        status: "needs_clarification",
        content:
          "Which country, year and unit do you need? For example: “the 2025 diesel factor in kgCO2e per litre”.",
      };
    }
    if (parseFacilityMonth(context) && /emission/i.test(context)) {
      return { status: "not_found", content: NOT_FOUND };
    }
  }

  const known = written.find(
    (item) => item.test.test(question) && item.citations.every((citation) => names.has(citation.file_name)),
  );
  if (known) return { status: "answered", content: known.content, citations: known.citations };

  // Anything else: quote the best passage word for word, or say it was not found.
  const [best] = rank(question, visible.passages.filter((passage) => passage.row === null));
  if (best && best.hits >= 2 && best.score >= 0.6) {
    const file = visible.files.find((item) => item.id === best.passage.file_id);
    if (file) {
      return {
        status: "partial",
        content: `The closest passage says: “${best.passage.text}” [1]`,
        citations: [{ file_name: file.file_name, quote: best.passage.text }],
      };
    }
  }
  return { status: "not_found", content: NOT_FOUND };
}

export function visibleTo(user: User, library: Library): Library {
  const files = library.files.filter(
    (file) => file.customer_id === user.customer_id && user.access_groups.includes(file.access_group),
  );
  const ids = new Set(files.map((file) => file.id));
  return { files, passages: library.passages.filter((passage) => ids.has(passage.file_id)) };
}

function toSource(id: number, citation: Citation, library: Library): AnswerSource | null {
  const file = library.files.find((item) => item.file_name === citation.file_name);
  const passage =
    file &&
    library.passages.find((item) => item.file_id === file.id && item.text.includes(citation.quote));
  if (!file || !passage) return null;
  return {
    id,
    file_id: file.id,
    file: file.file_name,
    sha256: file.sha256,
    page: passage.row === null ? passage.page : null,
    sheet: passage.sheet,
    row: passage.row,
    section: passage.section,
    quote: citation.quote,
    open_url: `/api/files/${file.id}/view?page=${passage.page}${passage.row === null ? "" : `&row=${passage.row}`}`,
    checked: true,
  };
}

export function answerQuestion(
  question: string,
  earlier: string[],
  user: User,
  library: Library,
): EngineAnswer {
  const visible = visibleTo(user, library);
  const draft = writeDraft(question, earlier, visible);
  const citations = draft.citations ?? [];
  const sources = citations.map((citation, index) => toSource(index + 1, citation, visible));
  const verified = sources.filter((source) => source !== null);

  // One unsupported quote is enough to withhold the whole answer.
  const allSupported = verified.length === citations.length;
  const needsSource = draft.status === "answered" || draft.status === "partial";
  const withheld = needsSource && (!allSupported || verified.length === 0);

  const cited = new Set(verified.map((source) => `${source.file_id}:${source.page ?? source.row}`));
  const retrieved = rank(question, visible.passages)
    .slice(0, 5)
    .map(({ passage, score }) => ({
      file: visible.files.find((file) => file.id === passage.file_id)?.file_name ?? "",
      location: passage.row === null ? `Page ${passage.page}` : `Row ${passage.row}`,
      score: Math.round(score * 100) / 100,
      used: cited.has(`${passage.file_id}:${passage.row ?? passage.page}`),
    }));

  return {
    status: withheld ? "not_found" : draft.status,
    content: withheld ? NOT_FOUND : draft.content,
    sources: withheld ? [] : verified,
    helper_calls: withheld ? [] : (draft.helper_calls ?? []),
    retrieved,
    checks: [
      {
        name: "Customer and access group filter",
        passed: true,
        detail: `Searched ${visible.files.length} files this user may open`,
      },
      {
        name: "Quotes exist in the source",
        passed: allSupported,
        detail: citations.length ? `${verified.length} of ${citations.length} quotes matched` : "No quotes needed",
      },
      {
        name: "Numbers come from code",
        passed: true,
        detail: draft.helper_calls?.length ? "calculate_emissions was used" : "No calculation in this answer",
      },
    ],
  };
}
