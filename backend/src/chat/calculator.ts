import type { HelperCall, User } from "@contract";
import type { Db } from "../db";
import { findRows, type Passage } from "./search";

/**
 * All arithmetic on emissions happens here. Activity amounts and factors are read
 * from the customer's own spreadsheet rows, so every number has a row to cite.
 */

export interface Calculated {
  status: "answered" | "needs_clarification" | "not_found";
  content: string;
  citations: { passage: Passage; quote: string }[];
  call?: { activity: string; activitySource: number | null; factor: string; factorSource: number; result: string };
  /** Used instead of `call` when there are more than two inputs. */
  helper?: HelperCall;
}

const MONTHS = ["january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december"];

const FUELS = {
  GRID_ELEC: { column: "electricity_kwh", unit: "kWh", label: "location-based Scope 2 emissions", region: "IN" },
  DIESEL: { column: "diesel_litres", unit: "litres", label: "Scope 1 emissions from diesel", region: "GLOBAL" },
  PETROL: { column: "petrol_litres", unit: "litres", label: "Scope 1 emissions from petrol", region: "GLOBAL" },
  LPG: { column: "lpg_litres", unit: "litres", label: "Scope 1 emissions from LPG", region: "GLOBAL" },
} as const;
type Fuel = keyof typeof FUELS;

export const CLARIFY =
  "Which country, year and unit do you need? For example: “the 2025 diesel factor in kgCO2e per litre”.";

export const toTonnes = (activity: number, factor: number) => Math.round((activity * factor) / 10) / 100;

/** Turns "key value | key value" back into columns. */
export function fields(text: string): Record<string, string> {
  return Object.fromEntries(
    text.split(" | ").map((part) => {
      const space = part.indexOf(" ");
      return space < 0 ? [part, ""] : [part.slice(0, space), part.slice(space + 1)];
    }),
  );
}

export function fuelIn(text: string): Fuel | null {
  if (/diesel/i.test(text)) return "DIESEL";
  if (/petrol/i.test(text)) return "PETROL";
  if (/\blpg\b/i.test(text)) return "LPG";
  if (/electricity|grid|scope 2|kwh|mwh/i.test(text)) return "GRID_ELEC";
  if (/scope 1\b/i.test(text)) return "DIESEL";
  return null;
}

export function monthIn(text: string) {
  const found = text.match(new RegExp(`\\b(${MONTHS.join("|")})\\s+(20\\d\\d)\\b`, "i"));
  if (!found) return null;
  const number = String(MONTHS.indexOf(found[1].toLowerCase()) + 1).padStart(2, "0");
  const name = found[1][0].toUpperCase() + found[1].slice(1).toLowerCase();
  return { key: `${found[2]}-${number}`, year: Number(found[2]), label: `${name} ${found[2]}` };
}

export function amountIn(text: string) {
  const found = text.match(/(\d[\d,]*(?:\.\d+)?)\s*(kwh|mwh|lit(?:re|er)s?)\b/i);
  if (!found) return null;
  const value = Number(found[1].replaceAll(",", ""));
  const unit = found[2].toLowerCase();
  return { value: unit === "mwh" ? value * 1000 : value, electric: unit.endsWith("wh") };
}

/** Every month named, in order. "April to June 2025" gives the year to April as well. */
export function monthsIn(text: string) {
  const found = [...text.matchAll(new RegExp(`\\b(${MONTHS.join("|")})\\b(?:\\s+(20\\d\\d))?`, "gi"))];
  let year = 0;
  return found
    .reverse()
    .map((match) => {
      year = Number(match[2]) || year;
      const index = MONTHS.indexOf(match[1].toLowerCase());
      const name = MONTHS[index][0].toUpperCase() + MONTHS[index].slice(1);
      return { key: `${year}-${String(index + 1).padStart(2, "0")}`, year, index, label: `${name} ${year}` };
    })
    .reverse()
    .filter((month) => month.year);
}

export const percentChange = (from: number, to: number) => Math.round(((to - from) / from) * 1000) / 10;

/** All months from the first to the last, at most a year. */
function span(first: { year: number; index: number }, last: { year: number; index: number }) {
  const count = Math.min(12, (last.year - first.year) * 12 + last.index - first.index + 1);
  return Array.from({ length: Math.max(0, count) }, (_, i) => {
    const index = (first.index + i) % 12;
    const year = first.year + Math.floor((first.index + i) / 12);
    return `${year}-${String(index + 1).padStart(2, "0")}`;
  });
}

/** Totals over a period and percentage change between two months, from the facility's own rows. */
async function acrossMonths(db: Db, user: User, question: string, context: string): Promise<Calculated | null> {
  const isChange = /percent|%|\bchange|increase|decrease|compar/i.test(context);
  const isTotal = /\btotal\b|\bsum\b|altogether|combined/i.test(context);
  const months = monthsIn(monthsIn(question).length >= 2 ? question : context);
  if ((!isChange && !isTotal) || months.length < 2) return null;
  const facility = await facilityIn(db, user, context);
  const fuel = fuelIn(question) ?? fuelIn(context) ?? (/emission/i.test(context) ? "GRID_ELEC" : null);
  if (!facility || !fuel) return clarify("Which facility and which of electricity, diesel, petrol or LPG do you mean?");

  const [first, last] = [...months.slice(0, 2)].sort((a, b) => a.key.localeCompare(b.key));
  const keys = isChange ? [first.key, last.key] : span(first, last);
  const emissionsAsked = /emission|tco2e|co2/i.test(context);
  const { column, unit } = FUELS[fuel];
  const factors = emissionsAsked ? await factorsFor(db, user, fuel) : [];
  const rows: { passage: Passage; value: number; amount: number }[] = [];
  for (const key of keys) {
    const [row] = await findRows(db, user, `facility_code ${facility.facility_code} |`, `month ${key} |`);
    const amount = Number(row && fields(row.text)[column]);
    const factor = emissionsAsked ? factorForYear(factors, Number(key.slice(0, 4))) : null;
    // A total with a month missing would be wrong, so there is no answer at all.
    if (!row || !Number.isFinite(amount) || (emissionsAsked && !factor)) return missing;
    rows.push({ passage: row, amount, value: factor ? toTonnes(amount, Number(factor.value)) : amount });
  }

  const measure = emissionsAsked ? "tCO2e" : unit;
  const show = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const citations = rows.map((row) => ({ passage: row.passage, quote: `${column} ${fields(row.passage.text)[column]}` }));
  if (emissionsAsked) {
    const factor = factorForYear(factors, first.year)!;
    citations.push({ passage: factor.passage, quote: factor.passage.text });
  }
  const marks = citations.map((_, i) => `[${i + 1}]`).join(" ");
  const what = emissionsAsked ? FUELS[fuel].label : fuel === "GRID_ELEC" ? "electricity use" : `${fuel.toLowerCase()} use`;

  let content: string;
  let result: string;
  if (isChange) {
    const [from, to] = rows;
    if (!from.value) return missing;
    const change = percentChange(from.value, to.value);
    result = `${change > 0 ? "+" : ""}${change}%`;
    content = `${facility.name}: ${what} went from ${show(from.value)} ${measure} in ${first.label} to ${show(to.value)} ${measure} in ${last.label}, a change of ${result} ${marks}.`;
  } else {
    const total = Math.round(rows.reduce((sum, row) => sum + row.value, 0) * 100) / 100;
    result = `${show(total)} ${measure}`;
    content = `${facility.name}: total ${what} from ${first.label} to ${last.label} was ${result}, over ${rows.length} months ${marks}.`;
  }
  return {
    status: "answered",
    content,
    citations,
    helper: {
      name: isChange ? "percent_change" : "sum_over_months",
      inputs: rows.map((row, i) => ({ label: keys[i], value: `${show(row.amount)} ${unit}`, source_id: i + 1 })),
      result,
    },
  };
}

async function factorsFor(db: Db, user: User, fuel: Fuel) {
  const rows = await findRows(db, user, `factor_code ${fuel} |`, `region ${FUELS[fuel].region} |`);
  // Newest upload first from the query, then newest year first.
  return rows
    .map((passage) => ({ passage, ...fields(passage.text) }) as { passage: Passage; year: string; value: string; unit: string })
    .sort((a, b) => Number(b.year) - Number(a.year));
}

type Factor = Awaited<ReturnType<typeof factorsFor>>[number];

/** The factor for the activity's year, or else the newest earlier one. */
const factorForYear = (factors: Factor[], year?: number) =>
  (year && factors.find((item) => Number(item.year) <= year)) || factors[0];

async function facilityIn(db: Db, user: User, question: string) {
  const rows = await findRows(db, user, "facility_code ", "| name ");
  return rows
    .map((passage) => ({ passage, ...fields(passage.text) }) as Record<string, string> & { passage: Passage })
    .find((facility) =>
      [facility.facility_code, facility.name, facility.city].some(
        (word) => word && question.toLowerCase().includes(word.toLowerCase()),
      ),
    );
}

const clarify = (content = CLARIFY): Calculated => ({ status: "needs_clarification", content, citations: [] });
const missing: Calculated = { status: "not_found", content: "", citations: [] };

function emissions(
  label: string,
  fuel: Fuel,
  activity: number,
  factor: Factor,
  row: Passage | null,
): Calculated {
  const { column, unit, label: scope } = FUELS[fuel];
  const tonnes = toTonnes(activity, Number(factor.value)).toFixed(2);
  const amount = `${activity.toLocaleString("en-US")} ${unit}`;
  const factorSource = row ? 2 : 1;
  const citations = [{ passage: factor.passage, quote: factor.passage.text }];
  if (row) citations.unshift({ passage: row, quote: `${column} ${fields(row.text)[column]}` });
  return {
    status: "answered",
    content: `${label}: ${scope} were ${tonnes} tCO2e. This uses ${amount}${row ? " [1]" : " from your question"} and a factor of ${factor.value} ${factor.unit} [${factorSource}].`,
    citations,
    call: {
      activity: amount,
      activitySource: row ? 1 : null,
      factor: `${factor.value} ${factor.unit}`,
      factorSource,
      result: `${tonnes} tCO2e`,
    },
  };
}

/** Returns null when the question is not about a number this code can produce. */
export async function calculate(db: Db, user: User, question: string, earlier: string): Promise<Calculated | null> {
  // "Do we recalculate last year's emissions?" asks about a rule, not for a number.
  if (/recalculat|policy|evidence|which|choos/i.test(question)) return null;

  const followUp = /^(and|what about|how about)\b/i.test(question.trim());
  const context = followUp ? `${question} ${earlier}` : question;
  const series = await acrossMonths(db, user, question, context);
  if (series) return series;
  const fuel = fuelIn(question) ?? fuelIn(context);
  const month = monthIn(context);
  const amount = amountIn(question);
  const wantsEmissions = /emission|tco2e|co2/i.test(context);

  // "How many emissions did we have?" cannot be answered until it says which.
  if (!amount && !month && /\b(how (much|many)|what (were|was|are|is))\b.*\b(our|we|my)\b|\bemissions did we\b/i.test(question)
      && /emission/i.test(question) && !/target|budget|factor|scope 3/i.test(question)) {
    return clarify("Which facility, month and scope do you mean? For example: “Pune Plant’s Scope 2 emissions in April 2025”.");
  }

  if (amount && wantsEmissions) {
    const chosen: Fuel | null = amount.electric ? "GRID_ELEC" : fuel === "GRID_ELEC" ? null : fuel;
    if (!chosen) return clarify("Which fuel was it: diesel, petrol or LPG?");
    if (amount.electric && !/\bindia\b/i.test(context)) {
      return clarify("In which country was the electricity used?");
    }
    const factor = factorForYear(await factorsFor(db, user, chosen), month?.year);
    return factor ? emissions("Your amount", chosen, amount.value, factor, null) : missing;
  }

  // "How many litres of diesel did Pune Plant use in April 2025?" is a row lookup, not for a model.
  const asksForUse = /how (many|much)\b.*\b(litres?|liters?|kwh|diesel|petrol|lpg|electricity)\b/i.test(question);
  if (asksForUse && month && fuel && !wantsEmissions) {
    const facility = await facilityIn(db, user, context);
    if (!facility) return null;
    const [row] = await findRows(db, user, `facility_code ${facility.facility_code} |`, `month ${month.key} |`);
    const { column, unit } = FUELS[fuel];
    const value = Number(row && fields(row.text)[column]);
    if (!row || !Number.isFinite(value)) return missing;
    return {
      status: "answered",
      content: `${facility.name} used ${value.toLocaleString("en-US")} ${unit} in ${month.label} [1].`,
      citations: [{ passage: row, quote: `${column} ${fields(row.text)[column]}` }],
    };
  }

  if (month && wantsEmissions) {
    const facility = await facilityIn(db, user, context);
    if (!facility) return null;
    const chosen = fuel ?? "GRID_ELEC";
    const [row] = await findRows(db, user, `facility_code ${facility.facility_code} |`, `month ${month.key} |`);
    const activity = Number(row && fields(row.text)[FUELS[chosen].column]);
    const factor = factorForYear(await factorsFor(db, user, chosen), month.year);
    if (!row || !Number.isFinite(activity) || !factor) return missing;
    return emissions(`${facility.name}, ${month.label}`, chosen, activity, factor, row);
  }

  const asksForFactor = /factor/i.test(context) && /what|value|how much|^and/i.test(question.trim()) && fuel;
  if (asksForFactor) {
    const year = Number(question.match(/\b20\d\d\b/)?.[0]) || null;
    const named = /\bindia\b/i.test(context);
    if (!year && !named) return clarify();
    const matches = (await factorsFor(db, user, fuel)).filter((item) => !year || Number(item.year) === year);
    if (matches.length === 0) return missing;
    return {
      status: "answered",
      content: matches
        .slice(0, 3)
        .map((item, index) => `The ${item.year} factor is ${item.value} ${item.unit} [${index + 1}].`)
        .join(" "),
      citations: matches.slice(0, 3).map((item) => ({ passage: item.passage, quote: item.passage.text })),
    };
  }
  return null;
}
