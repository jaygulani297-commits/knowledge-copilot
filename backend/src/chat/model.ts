import { config } from "../config";

/** A plain instruction to the untrained base model, used to draft training examples. */
export async function complete(prompt: string) {
  const response = await fetch(`${config.modelUrl}/complete`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ prompt }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok) throw new Error(`model server answered ${response.status}`);
  return ((await response.json()) as { text: string }).text;
}

/** Turns texts into vectors that are close together when their meanings are. */
export async function embed(texts: string[], kind: "query" | "passage") {
  const response = await fetch(`${config.modelUrl}/embed`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ texts, query: kind === "query" }),
    signal: AbortSignal.timeout(kind === "query" ? 10_000 : 120_000),
  });
  if (!response.ok) throw new Error(`model server answered ${response.status}`);
  // pgvector reads a vector written as "[1,2,3]".
  return ((await response.json()) as { vectors: number[][] }).vectors.map((vector) => JSON.stringify(vector));
}

/** A second model's view of whether a source says what an answer says. Each score is 0 to 1. */
export async function support(source: string, answer: string) {
  const response = await fetch(`${config.modelUrl}/support`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ source, answer }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`model server answered ${response.status}`);
  const scores = (await response.json()) as { entailment: number; contradiction: number };
  if (typeof scores.entailment !== "number" || typeof scores.contradiction !== "number") {
    throw new Error("model server sent no scores");
  }
  return scores;
}

/** A registered model version: its folder and the checksum its file must match. */
export interface Adapter {
  id: string;
  sha256: string;
}

// After three failures in a row the model is left alone for a while, so a slow or dead
// model server does not make every question wait for the timeout.
const breaker = { failures: 0, openUntil: 0 };

/** null asks the untrained base model. */
export async function generate(question: string, sources: string[], adapter: Adapter | null) {
  if (Date.now() < breaker.openUntil) throw new Error("model circuit is open");
  try {
    const response = await fetch(`${config.modelUrl}/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, sources, adapter: adapter?.id ?? null, sha256: adapter?.sha256 }),
      signal: AbortSignal.timeout(config.modelTimeoutMs),
    });
    if (!response.ok) throw new Error(`model server answered ${response.status}`);
    const { text } = (await response.json()) as { text: string };
    breaker.failures = 0;
    return text;
  } catch (error) {
    if (++breaker.failures >= 3) Object.assign(breaker, { failures: 0, openUntil: Date.now() + 30_000 });
    throw error;
  }
}
