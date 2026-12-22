import { emissionFactors, monthlyData, type EmissionFactor } from "./fixtures/facility-data";

export interface Calculation {
  label: string;
  activity: number;
  activityUnit: string;
  activityRow: number | null;
  factor: EmissionFactor;
  tonnes: number;
}

const FACILITIES: [RegExp, code: string, name: string][] = [
  [/\bpune\b/i, "FAC-PUNE", "Pune Plant"],
  [/\bchennai\b/i, "FAC-CHN", "Chennai Plant"],
  [/\bdelhi\b/i, "FAC-DEL", "Delhi Office"],
];
const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

type Fuel = "GRID_ELEC" | "DIESEL";

function findFactor(code: Fuel, year = 2025) {
  const factor = emissionFactors.find((item) => item.code === code && item.year === year);
  if (!factor) throw new Error(`No ${code} factor for ${year}`);
  return factor;
}

/** kg to tonnes, rounded to two decimals. */
export function toTonnes(activity: number, factor: number) {
  return Math.round((activity * factor) / 10) / 100;
}

export function parseFacilityMonth(text: string) {
  const facility = FACILITIES.find(([pattern]) => pattern.test(text));
  const month = text.match(new RegExp(`\\b(${MONTHS.join("|")})\\s+(20\\d\\d)\\b`, "i"));
  if (!facility || !month) return null;
  const number = String(MONTHS.indexOf(month[1].toLowerCase()) + 1).padStart(2, "0");
  return {
    code: facility[1],
    name: facility[2],
    month: `${month[2]}-${number}`,
    label: `${month[1][0].toUpperCase()}${month[1].slice(1).toLowerCase()} ${month[2]}`,
  };
}

export function calculateForFacility(text: string, fuel: Fuel): Calculation | null {
  const target = parseFacilityMonth(text);
  const entry =
    target &&
    monthlyData.find((row) => row.facility_code === target.code && row.month === target.month);
  if (!entry) return null;

  const factor = findFactor(fuel);
  const activity = fuel === "DIESEL" ? entry.diesel_litres : entry.electricity_kwh;
  return {
    label: `${target.name}, ${target.label}`,
    activity,
    activityUnit: fuel === "DIESEL" ? "litres" : "kWh",
    activityRow: entry.row,
    factor,
    tonnes: toTonnes(activity, factor.value),
  };
}

/** Handles questions that state the amount, such as "50,000 kWh in India". */
export function calculateForAmount(text: string): Calculation | null {
  const match = text.match(/([\d,]+(?:\.\d+)?)\s*(kwh|lit(?:re|er)s?(?:\s+of\s+diesel))/i);
  if (!match) return null;
  const isElectricity = /kwh/i.test(match[2]);
  if (isElectricity && !/\bindia\b/i.test(text)) return null;

  const activity = Number(match[1].replaceAll(",", ""));
  if (!Number.isFinite(activity)) return null;
  const factor = findFactor(isElectricity ? "GRID_ELEC" : "DIESEL");
  return {
    label: isElectricity ? "Electricity in India" : "Diesel",
    activity,
    activityUnit: isElectricity ? "kWh" : "litres",
    activityRow: null,
    factor,
    tonnes: toTonnes(activity, factor.value),
  };
}
