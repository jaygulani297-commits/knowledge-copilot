import type { AnswerSource, AnswerStatus, AnswerTrace, HelperCall, User } from "@contract";
import type { Db } from "../db";
import { config } from "../config";
import { calculate } from "./calculator";
import { bestQuote, unbacked, unsupportedNumbers, unsupportedTerms } from "./check";
import { generate, support, type Adapter } from "./model";
import { RELEVANT, searchText, toSource, type Passage } from "./search";

export const NOT_FOUND = "I could not find this in the trained data.";
/** Recorded on answers when no model wrote them. */
export const SEARCH_ONLY = "search-only";

export interface Answer {
  status: AnswerStatus;
  content: string;
  sources: AnswerSource[];
  helper_calls: HelperCall[];
  degraded: boolean;
  retrieved: AnswerTrace["retrieved"];
  checks: AnswerTrace["checks"];
  /** The model that wrote the answer, or SEARCH_ONLY. */
  model: string;
}

// Words that mark a question as ESG even when nothing was found, so it is "not found" and not refused.
const ON_TOPIC =
  /emission|carbon|co2|ghg|scope|energy|fuel|diesel|petrol|coal|gas|electric|water|waste|esg|sustainab|report|disclos|brsr|gri|vendor|supplier|facility|plant|site|data|target|budget|baseline|factor|audit|polic|procedure|deadline|approv|evidence|invoice|renewable|solar|offset|climate|safety|employee|worker|training|governance|compliance|boundary|intensity|refrigerant|travel|commut|base year|monthly|explanation|protocol|standard|accounting|principle|inventory|turnover|rooftop|capacity|price|bill/i;
const OFF_TOPIC = "I can only help with ESG reporting and your organisation’s ESG documents.";

const GREETING = /^\s*(hi+|he+y+|hel+o+|good (morning|afternoon|evening)|thanks?|thank you)[\s!.,?]*$/i;
const HELLO = "Hello. Ask me about ESG reporting or your organisation’s documents, for example “By when must monthly ESG data be entered?”";

const PERSONAL = /\b(phone|mobile|e-?mail|contact number|home address)\b/i;

function shorten(text: string, max = 400) {
  if (text.length <= max) return text;
  return text.slice(0, text.lastIndexOf(" ", max));
}

/**
 * Numbers come from code. Other questions go to the model with the passages this user may
 * open, and its answer is shown only if the cited passage backs it. Without a model, the
 * best passage is quoted word for word and marked as such.
 *
 * `adapter` picks the model version: undefined for no model, null for the untrained base.
 */
export async function answerQuestion(
  db: Db,
  user: User,
  question: string,
  earlier: string,
  adapter?: Adapter | null,
): Promise<Answer> {
  // "And for May?" or "Who approves it?" only makes sense with the question before it.
  const followUp = earlier !== "" &&
    (/^\s*(and|also|what about|how about|then)\b/i.test(question) ||
      (question.split(/\s+/).length <= 8 && /\b(it|its|that|those|them|they|this|these|there)\b/i.test(question)));
  const asked = followUp ? `${earlier} ${question}` : question;
  const found = await searchText(db, user, asked);
  let status: AnswerStatus = "not_found";
  let content = NOT_FOUND;
  let citations: { passage: Passage; quote: string }[] = [];
  let helper_calls: HelperCall[] = [];
  let degraded = false;
  let model = SEARCH_ONLY;
  let grounded = "";

  const calculated = PERSONAL.test(question) ? null : await calculate(db, user, question, earlier);
  if (PERSONAL.test(question)) {
    status = "declined";
    content = "I can’t share personal contact details. They are masked when a file is uploaded, so I never see them.";
  } else if (calculated) {
    status = calculated.status;
    content = calculated.content || NOT_FOUND;
    citations = calculated.citations;
    const call = calculated.call;
    if (calculated.helper) {
      helper_calls = [calculated.helper];
    } else if (call) {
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
  } else if (GREETING.test(question)) {
    status = "needs_clarification";
    content = HELLO;
  } else if (!found.some((item) => item.similarity >= RELEVANT) && !ON_TOPIC.test(asked)) {
    status = "declined";
    content = OFF_TOPIC;
  } else {
    const [best] = found;
    const quoteBest = () => {
      if (!best || best.hits < 2 || best.score < 0.5) return;
      const quote = shorten(best.text);
      status = "partial";
      content = `The closest passage says: “${quote}” [1]`;
      citations = [{ passage: best, quote }];
      degraded = true;
    };
    const passages = found
      .filter((item) => (item.hits >= 1 && item.score >= 0.25) || item.similarity >= RELEVANT)
      .slice(0, 2);
    if (adapter === undefined || !config.modelUrl) {
      quoteBest();
    } else if (passages.length) {
      try {
        const text = await generate(asked, passages.map((item) => item.text.slice(0, 1800)), adapter);
        model = adapter?.id ?? "base";
        const cited = [...text.matchAll(/\[(\d+)\]/g)].map((match) => passages[Number(match[1]) - 1]);
        const passage = cited.at(-1);
        const body = text.replace(/\s*\[\d+\]/g, "").trim();
        if (text.includes(NOT_FOUND.slice(0, -1))) {
          grounded = "The model found no answer in the sources";
        } else if (!passage && body.endsWith("?") && question.split(/\s+/).length <= 7 && !/\d/.test(question)) {
          // Only a short, vague question earns a question back. The model asks too readily.
          status = "needs_clarification";
          content = body;
        } else if (!passage && body.endsWith("?")) {
          grounded = "The model asked a question back about a specific question, so it was treated as not found";
        } else {
          const quote = passage ? bestQuote(passage, body) : "";
          const missing = passage
            ? [...unsupportedNumbers(body, passage.text, asked), ...unsupportedTerms(body, passage.text, asked)]
            : [];
          // Without the judge the other checks still apply.
          const scores = passage && quote && !missing.length
            ? await support(passage.text.slice(0, 1800), body).catch(() => null)
            : null;
          const contradicted = scores !== null && unbacked(scores, body, passage!.text);
          if (passage && quote && !missing.length && !contradicted && !PERSONAL.test(body)) {
            status = "answered";
            content = `${body} [1]`;
            citations = [{ passage, quote }];
          } else {
            grounded = !passage
              ? "The model gave no valid citation, so its answer was withheld"
              : "The model's answer was not backed by its source, so it was withheld";
            quoteBest();
          }
        }
      } catch (error) {
        console.error("model unavailable:", (error as Error).message);
        grounded = "The model was unavailable, so a passage was quoted";
        quoteBest();
      }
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
    model,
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
      ...(grounded ? [{ name: "Model answer backed by its source", passed: false, detail: grounded }] : []),
      {
        name: "Numbers come from code",
        passed: true,
        detail: helper_calls.length ? "calculate_emissions was used" : "No calculation in this answer",
      },
    ],
  };
}
