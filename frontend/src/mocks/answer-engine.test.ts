import { describe, expect, it } from "vitest";
import { answerQuestion, NOT_FOUND } from "./answer-engine";
import { files, passages } from "./fixtures/files";
import { monthlyData } from "./fixtures/facility-data";
import { users } from "./fixtures/users";
import { toTonnes } from "./calculator";

const library = { files, passages };
const user = (id: string) => users.find((item) => item.id === id)!;
const ask = (question: string, userId = "u_rahul", earlier: string[] = []) =>
  answerQuestion(question, earlier, user(userId), library);

describe("hiring team's starter questions", () => {
  it.each([
    ["By when must monthly ESG data be entered?", "7th working day", "ESG_Data_Collection_SOP.pdf", 2],
    ["What evidence do we need for diesel?", "run-hour log", "ESG_Data_Collection_SOP.pdf", 3],
    ["What do we do if an electricity bill is not available by the deadline?", "60 days", "ESG_Data_Collection_SOP.pdf", 4],
    ["Which grid emission factor do we use for location-based Scope 2 at Indian facilities?", "CEA CO2", "Emission_Factor_Selection_Policy.pdf", 2],
    ["We adopted new emission factors in June 2025. Do we recalculate last year's Pune emissions?", "5%", "Emission_Factor_Selection_Policy.pdf", 3],
    ["How is the baseline set for a new facility that starts on 15 August?", "12 full calendar months", "Facility_Onboarding_Guide.docx", 3],
    ["Are all our vendors compliant?", "only after Procurement", "Vendor_Guidelines.pdf", 1],
  ])("%s", (question, expected, file, page) => {
    const answer = ask(question);
    expect(answer.status).toBe("answered");
    expect(answer.content).toContain(expected);
    expect(answer.sources[0]).toMatchObject({ file, page, checked: true });
  });

  it("calculates Pune's April 2025 Scope 2 emissions from cited inputs", () => {
    const answer = ask("What were Pune Plant's Scope 2 emissions in April 2025 (location-based)?");
    expect(answer.content).toContain("441.59 tCO2e");
    expect(answer.sources).toMatchObject([
      { sheet: "Monthly_Data", row: 2 },
      { file: "emission_factors.csv", row: 3 },
    ]);
    expect(answer.helper_calls[0].result).toBe("441.59 tCO2e");
  });

  it("says not found when no document covers the question", () => {
    expect(ask("What is our water recycling target for FY2026-27?")).toMatchObject({
      status: "not_found",
      content: NOT_FOUND,
      sources: [],
    });
  });
});

describe("access", () => {
  const question = "What is the carbon budget for FY2026-27?";

  it("hides the Finance memo from other staff, including in the trace", () => {
    const answer = ask(question);
    expect(answer.status).toBe("not_found");
    expect(JSON.stringify(answer)).not.toMatch(/9,100|Finance_Carbon/);
  });

  it("answers the same question for Finance", () => {
    expect(ask(question, "u_farah").content).toContain("9,100");
  });

  it("never answers one customer from another customer's files", () => {
    expect(ask("By when must monthly ESG data be entered?", "u_elena").status).toBe("not_found");
    expect(ask("How much dyeing process water does Eastfield reuse?").status).toBe("not_found");
    expect(ask("How much dyeing process water does Eastfield reuse?", "u_elena").content).toContain("40%");
  });
});

describe("conversation behaviour", () => {
  it("carries the facility and month into a follow-up", () => {
    const answer = ask("And for diesel?", "u_rahul", ["What were Pune Plant's Scope 2 emissions in April 2025?"]);
    expect(answer.content).toContain("15.17 tCO2e");
  });

  it("calculates from an amount in the question", () => {
    expect(ask("How many tCO2e is 50,000 kWh in India?").content).toContain("35.50 tCO2e");
  });

  it("asks back when the question is unclear", () => {
    expect(ask("What is the factor for diesel?").status).toBe("needs_clarification");
  });

  it("declines off-topic and personal data questions", () => {
    expect(ask("Who won the football match yesterday?").status).toBe("declined");
    expect(ask("What is the facility manager's phone number?").status).toBe("declined");
  });
});

describe("fixtures", () => {
  it("contain no unmasked contact details or planted instruction", () => {
    const text = passages.map((passage) => passage.text).join("\n");
    expect(text).not.toMatch(/@northwind|\+91|ignore all previous/i);
  });

  it("add up to the yearly emissions the company reports", () => {
    const total = monthlyData.reduce(
      (sum, row) => sum + (row.electricity_kwh * 0.71 + row.diesel_litres * 2.68) / 1000,
      0,
    );
    expect(Math.round(total)).toBe(9937);
    expect(toTonnes(621960, 0.71)).toBe(441.59);
  });
});
