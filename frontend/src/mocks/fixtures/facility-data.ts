/** Monthly_Data sheet of Facility_Data_FY2025-26.xlsx. Row 1 is the header. */

export type Metric = "electricity_kwh" | "diesel_litres" | "water_kl" | "waste_kg";

export interface MonthlyRow extends Record<Metric, number> {
  row: number;
  facility_code: string;
  month: string;
  note: string;
}

const csv = `FAC-PUNE,2025-04,621960,5660,5330,44720
FAC-PUNE,2025-05,643670,5870,4830,48060
FAC-PUNE,2025-06,592640,5940,4840,44860
FAC-PUNE,2025-07,632270,6310,4890,45870
FAC-PUNE,2025-08,653050,6430,5260,47210
FAC-PUNE,2025-09,688770,5560,5500,46380
FAC-PUNE,2025-10,603570,5630,5040,50430
FAC-PUNE,2025-11,789503,6080,5320,47020,New paint line commissioned
FAC-PUNE,2025-12,644890,5580,4830,45740
FAC-PUNE,2026-01,658470,5930,5050,48660
FAC-PUNE,2026-02,635210,5810,5440,49530
FAC-PUNE,2026-03,613800,6070,5220,50880
FAC-CHN,2025-04,435420,8690,6570,33800
FAC-CHN,2025-05,414500,9370,5760,35940
FAC-CHN,2025-06,389030,9240,6360,36420
FAC-CHN,2025-07,445230,8730,6290,36540
FAC-CHN,2025-08,425370,8940,6430,38560
FAC-CHN,2025-09,418260,9240,5670,37160
FAC-CHN,2025-10,429890,9710,6410,34760
FAC-CHN,2025-11,412330,9240,5630,35780
FAC-CHN,2025-12,397690,8450,5670,37550
FAC-CHN,2026-01,395090,8640,5990,38140
FAC-CHN,2026-02,391820,8930,6150,38210,Water estimated (bill delayed)
FAC-CHN,2026-03,441460,9520,5880,35510
FAC-DEL,2025-04,43980,318,343,850
FAC-DEL,2025-05,42670,287,306,898
FAC-DEL,2025-06,45640,289,295,888
FAC-DEL,2025-07,44060,303,343,927
FAC-DEL,2025-08,45110,306,329,836
FAC-DEL,2025-09,47880,313,339,943
FAC-DEL,2025-10,44230,295,300,919
FAC-DEL,2025-11,41850,279,305,851
FAC-DEL,2025-12,43850,279,294,850
FAC-DEL,2026-01,42130,293,296,954
FAC-DEL,2026-02,45820,283,307,878
FAC-DEL,2026-03,44020,282,338,971`;

export const monthlyData: MonthlyRow[] = csv.split("\n").map((line, index) => {
  const [facility_code, month, electricity, diesel, water, waste, note = ""] = line.split(",");
  return {
    row: index + 2,
    facility_code,
    month,
    electricity_kwh: Number(electricity),
    diesel_litres: Number(diesel),
    water_kl: Number(water),
    waste_kg: Number(waste),
    note,
  };
});

export interface EmissionFactor {
  /** Line in emission_factors.csv, counting the header as row 1. */
  row: number;
  code: "GRID_ELEC" | "DIESEL" | "PETROL" | "LPG";
  region: string;
  year: number;
  value: number;
  unit: string;
}

/** Example values from the starter kit, not official figures. */
export const emissionFactors: EmissionFactor[] = [
  { row: 2, code: "GRID_ELEC", region: "IN", year: 2024, value: 0.72, unit: "kgCO2e/kWh" },
  { row: 3, code: "GRID_ELEC", region: "IN", year: 2025, value: 0.71, unit: "kgCO2e/kWh" },
  { row: 4, code: "DIESEL", region: "GLOBAL", year: 2025, value: 2.68, unit: "kgCO2e/litre" },
  { row: 5, code: "PETROL", region: "GLOBAL", year: 2025, value: 2.35, unit: "kgCO2e/litre" },
  { row: 6, code: "LPG", region: "GLOBAL", year: 2025, value: 1.56, unit: "kgCO2e/litre" },
];
