// Small load test with no extra tools: node loadtest/load.mjs [base] [seconds]
// Start the API with RATE_LIMIT_SCALE=10000, or this only measures the rate limiter.
const base = process.argv[2] ?? "http://localhost:4000";
const seconds = Number(process.argv[3] ?? 20);

const login = await fetch(`${base}/api/session`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ user_id: "u_priya" }),
});
const cookie = login.headers.get("set-cookie").split(";")[0];
const call = (path, body) =>
  fetch(`${base}/api${path}`, {
    method: body ? "POST" : "GET",
    headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });

async function ask(question) {
  const conversation = await (await call("/conversations", {})).json();
  return call(`/conversations/${conversation.id}/messages`, { content: question });
}

const scenarios = [
  ["health (no database)", () => call("/health")],
  ["list conversations (database read)", () => call("/conversations")],
  ["chat: calculation (database and code)", () => ask("What were Pune Plant's Scope 2 emissions in April 2025?")],
  ["chat: model answer (search, model, checks)", () => ask("By when must monthly ESG data be entered?")],
];

async function run(name, send, users) {
  const times = [];
  const statuses = {};
  const end = Date.now() + seconds * 1000;
  const started = Date.now();
  await Promise.all(
    Array.from({ length: users }, async () => {
      while (Date.now() < end) {
        const at = performance.now();
        try {
          const response = await send();
          await response.text();
          statuses[response.status] = (statuses[response.status] ?? 0) + 1;
        } catch (error) {
          statuses[error.name] = (statuses[error.name] ?? 0) + 1;
        }
        times.push(performance.now() - at);
      }
    }),
  );
  times.sort((a, b) => a - b);
  const at = (share) => Math.round(times[Math.min(times.length - 1, Math.floor(share * times.length))]);
  const perSecond = (times.length / ((Date.now() - started) / 1000)).toFixed(1);
  console.log(`| ${name} | ${users} | ${times.length} | ${perSecond} | ${at(0.5)} | ${at(0.95)} | ${JSON.stringify(statuses)} |`);
}

console.log("| Scenario | Concurrent | Requests | Per second | p50 ms | p95 ms | Status codes |\n|---|---|---|---|---|---|---|");
for (const [name, send] of scenarios) {
  for (const users of [1, 10, 50]) await run(name, send, users);
}
