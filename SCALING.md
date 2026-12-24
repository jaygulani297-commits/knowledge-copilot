# Scaling

## Load test

[loadtest/load.mjs](loadtest/load.mjs), 15 seconds per row, on an Apple M4 laptop (16 GB) with API,
database and model on the same machine. Rate limits raised with `RATE_LIMIT_SCALE`.

| Scenario | Concurrent | Requests | Per second | p50 ms | p95 ms | Errors |
|---|---|---|---|---|---|---|
| Health (no database) | 50 | 234,618 | 15,535 | 3 | 6 | 0 |
| List conversations (database) | 10 | 29,089 | 1,937 | 5 | 7 | 0 |
| List conversations | 50 | 38,425 | 2,556 | 19 | 26 | 0 |
| Chat: calculation | 1 | 42 | 2.8 | 362 | 369 | 0 |
| Chat: calculation | 50 | 812 | 51.7 | 949 | 1,116 | 0 |
| Chat: model answer | 1 | 14 | 0.9 | 1,033 | 1,836 | 0 |
| Chat: model answer | 10 | 25 | 1.1 | 9,075 | 9,321 | 0 |
| Chat: model answer | 50 | 65 | **1.1** | **30,778** | **45,762** | 0 |

Each chat request also creates a conversation, and words are streamed 12 ms apart.

**What broke first: the model.** It answers one question at a time, so throughput stays near 1 per
second and waiting time grows with the queue. At 50 users the p95 is far over the 10 s target.
The database and API had large headroom. The first fix is batched serving.

## Production design (targets: 200 questions/s peak, first words in 2 s, p95 under 10 s, 99.9%)

| Area | Design |
|---|---|
| API | Stateless (session is a signed cookie) behind a load balancer. Move rate-limit counters to Redis |
| Model serving | vLLM with continuous batching; one base model per GPU, customer LoRA add-ons loaded on demand and kept in an LRU cache; route a customer to GPUs that already hold its add-on |
| Capacity | Assume ~10 answers/s per GPU with batching (to be measured): 200/s needs about 20 GPUs plus spare |
| Limits and failure | Per user and per customer limits; 60 s timeout; circuit breaker after 3 failures (built); then "AI unavailable" mode that quotes sources (built); a second model pool as fallback |
| Document processing | Queue with retries, dead-letter state and idempotency keys (built); more workers as needed; object storage for files |
| Database | Indexes on `customer_id` (built); partition `passages`, `messages`, `activity` by customer hash and month; read replicas; PgBouncer; cursor pagination (built for examples) |
| Source library | Partitioned per customer; pgvector HNSW or a search service; build a new index beside the old one and switch |
| Caching | Retrieval results keyed `(customer_id, access groups, data version, question)`; cleared when the data version changes. Never without the customer ID. Not built |
| Training | One queue, per-customer quota (built: 10 a month), fair ordering (built), priorities, checkpoints and resume (built), cheaper interruptible GPUs, checkpoints in object storage |
| 200 runs a day | At 15–30 minutes each, 3 to 5 GPUs busy all day; size for peaks |
| Monitoring | One request ID in logs (built); add traces (OpenTelemetry) through API, queue and model; alerts on p95, error rate, "not found" rate, queue age, GPU memory |
| Updates | Migrations backward compatible; new model versions warmed before they receive traffic |

## Dashboards and alerts (planned)

| Dashboard | Alert when |
|---|---|
| Chat: requests, p95, errors, "not found" rate, thumbs down | p95 over 10 s or errors over 1% for 5 minutes |
| Model servers: queue length, tokens per second, GPU memory, add-on cache hits | circuit breaker open, GPU memory over 90% |
| Jobs: queue age, retries, dead letters | a job waits over 10 minutes or is dead-lettered |
| Training: runs, duration, cost, quota use | a run has no progress for 15 minutes |
| Database: connections, slow queries, replica lag | pool over 80% used |

## Rough cost per 1,000 questions

Assumptions, not measurements: a GPU at $1.00 per hour serving 10 answers per second gives 36,000
answers per hour, so **about $0.03 per 1,000 questions** at full use, several times more at real use
levels. Biggest costs: idle serving GPUs, then training GPUs, then database and storage.
