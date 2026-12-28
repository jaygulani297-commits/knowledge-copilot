import type { Passage } from "./search";

const numbers = (text: string) => (text.replace(/(\d),(?=\d{2,3}\b)/g, "$1").match(/\d+(\.\d+)?/g) ?? []);
const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);

/** Numbers in the answer that neither the source nor the question contains. */
export function unsupportedNumbers(answer: string, source: string, question: string) {
  const known = new Set([...numbers(source), ...numbers(question)]);
  return numbers(answer).filter((value) => !known.has(value));
}

const PERIOD = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(working\s+)?(day|week|month|quarter|year)s?\b/gi;
// Formats and codes such as YYYYMMDD or FAC-PUNE.
const CODE = /\b[A-Z][A-Za-z]*[A-Z]{3,}[A-Za-z]*\b|\b[A-Z]{4,}\b/g;

/**
 * Spelled-out periods and codes in the answer that neither the source nor the question
 * contains. A model that makes one up is as wrong as one that makes up a number.
 */
export function unsupportedTerms(answer: string, source: string, question: string) {
  const known = `${source} ${question}`.toLowerCase().replace(/\s+/g, " ");
  const claimed = [...(answer.match(PERIOD) ?? []), ...(answer.match(CODE) ?? [])];
  return claimed.filter((term) => !known.includes(term.toLowerCase().replace(/\s+/g, " ").replace(/s$/, "")));
}

const COMMON = new Set(
  "the and are for from with that this they them must can will shall should have has had was were been being all any not its our their per each which who what when how why where than then into over under also does did may might would could such".split(" "),
);
const stems = (text: string) =>
  new Set((text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.slice(0, 5)));

/** The share of the answer's meaningful words that the source also uses. */
export function wordOverlap(answer: string, source: string) {
  const said = [...stems(answer)];
  const known = stems(source);
  return said.length ? said.filter((word) => known.has(word)).length / said.length : 1;
}

/**
 * Whether to hold an answer back: the judge says the source contradicts it, or does not
 * support it and most of its words are not in the source either. A low support score alone
 * is not enough, because the judge gives one to many correct answers. The limits were set
 * on the test questions and a few made-up false answers.
 */
export function unbacked(scores: { entailment: number; contradiction: number }, answer: string, source: string) {
  return scores.contradiction >= 0.65 || (scores.entailment < 0.2 && wordOverlap(answer, source) < 0.6);
}

/** The sentences of a passage that best back the answer, copied word for word. */
export function bestQuote(passage: Passage, answer: string) {
  const wanted = words(answer);
  const sentences = passage.text.match(/[^\n.!?]+(?:[.!?](?!\s|$)[^\n.!?]*)*[.!?]?/g) ?? [passage.text];
  let best = { quote: "", score: 0 };
  for (let i = 0; i < sentences.length; i++) {
    for (const size of [1, 2, 3]) {
      const quote = sentences.slice(i, i + size).join("").trim();
      // Joining across a line break would no longer be word for word.
      if (!quote || quote.length > 500 || !passage.text.includes(quote)) continue;
      const found = [...words(quote)].filter((word) => wanted.has(word)).length;
      const score = found / Math.sqrt(words(quote).size + 4);
      if (score > best.score) best = { quote, score };
    }
  }
  return best.quote;
}
