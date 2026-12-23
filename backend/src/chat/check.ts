import type { Passage } from "./search";

const numbers = (text: string) => (text.replace(/(\d),(?=\d{2,3}\b)/g, "$1").match(/\d+(\.\d+)?/g) ?? []);
const words = (text: string) => new Set(text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);

/** Numbers in the answer that neither the source nor the question contains. */
export function unsupportedNumbers(answer: string, source: string, question: string) {
  const known = new Set([...numbers(source), ...numbers(question)]);
  return numbers(answer).filter((value) => !known.has(value));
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
