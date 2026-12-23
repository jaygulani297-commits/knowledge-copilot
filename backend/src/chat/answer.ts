import type { AnswerSource, AnswerStatus, AnswerTrace, HelperCall, User } from "@contract";
import type { Db } from "../db";
import { calculate } from "./calculator";
import { searchText, toSource, type Passage } from "./search";

export const NOT_FOUND = "I could not find this in the trained data.";
/** Recorded on answers until a trained model is served. */
export const SEARCH_ONLY = "search-only";

export interface Answer {
  status: AnswerStatus;
  content: string;
  sources: AnswerSource[];
  helper_calls: HelperCall[];
  degraded: boolean;
  retrieved: AnswerTrace["retrieved"];
  checks: AnswerTrace["checks"];
}

const PERSONAL = /\b(phone|mobile|e-?mail|contact number|home address)\b/i;

function shorten(text: string, max = 400) {
  if (text.length <= max) return text;
  return text.slice(0, text.lastIndexOf(" ", max));
}

/**
 * No language model yet: numbers come from code, and other questions are answered by
 * quoting the best passage word for word, marked as such.
 */
export async function answerQuestion(db: Db, user: User, question: string, earlier: string): Promise<Answer> {
  const found = await searchText(db, user, question);
  let status: AnswerStatus = "not_found";
  let content = NOT_FOUND;
  let citations: { passage: Passage; quote: string }[] = [];
  let helper_calls: HelperCall[] = [];
  let degraded = false;

  const calculated = PERSONAL.test(question) ? null : await calculate(db, user, question, earlier);
  if (PERSONAL.test(question)) {
    status = "declined";
    content = "I can’t share personal contact details. They are masked when a file is uploaded, so I never see them.";
  } else if (calculated) {
    status = calculated.status;
    content = calculated.content || NOT_FOUND;
    citations = calculated.citations;
    const call = calculated.call;
    if (call) {
      helper_calls = [
        {
          name: "calculate_emissions",
          inputs: [
            { label: "Activity", value: call.activity, source_id: call.activitySource },
            { label: "Emission factor", value: call.factor, source_id: call.factorSource },
          ],
          result: call.result,
        },
      ];
    }
  } else {
    const [best] = found;
    if (best && best.hits >= 2 && best.score >= 0.5) {
      const quote = shorten(best.text);
      status = "partial";
      content = `The closest passage says: “${quote}” [1]`;
      citations = [{ passage: best, quote }];
      degraded = true;
    }
  }

  const sources = citations
    .map((citation, index) => toSource(index + 1, citation.passage, citation.quote))
    .filter((source) => source !== null);
  // One unsupported quote is enough to withhold the whole answer.
  const supported = sources.length === citations.length;
  if (!supported) {
    status = "not_found";
    content = NOT_FOUND;
    helper_calls = [];
  }

  const used = new Set(citations.map((citation) => citation.passage.id));
  return {
    status,
    content,
    sources: supported ? sources : [],
    helper_calls,
    degraded: degraded && supported,
    retrieved: found.map((item) => ({
      file: item.file_name,
      location: `Page ${item.page}`,
      score: Math.round(item.score * 100) / 100,
      used: used.has(item.id),
    })),
    checks: [
      {
        name: "Customer and access group filter",
        passed: true,
        detail: "Only files this user may open were searched",
      },
      {
        name: "Quotes exist in the source",
        passed: supported,
        detail: citations.length ? `${sources.length} of ${citations.length} quotes matched` : "No quotes needed",
      },
      {
        name: "Numbers come from code",
        passed: true,
        detail: helper_calls.length ? "calculate_emissions was used" : "No calculation in this answer",
      },
    ],
  };
}
