# Security

Status: **Done** (built and, where noted, tested), **Partial**, **Planned**.

## What protects customer data

- Every query filters by customer and access group; Postgres row-level security is a second line.
- Passages are filtered before search, so the model never sees text the user may not open.
- A customer's model is trained only on its own examples plus the shared public data. Restricted files
  are never used for training. Versions are visible only to their organisation.
- Deleting a file removes its passages and examples, redacts answers that quoted it, retires every
  version trained on it and cancels running jobs.
- The platform team sees counts, job metadata and actions, not files, data set names or questions.
- Tests: [backend/test](backend/test) covers cross-organisation access, the Finance memo, planted
  instructions, masked contacts and deletion.

## OWASP Top 10 for LLM Applications (2025)

| Risk | Status | How |
|---|---|---|
| LLM01 Prompt injection | Partial | Known instruction patterns removed at upload; sources marked as data; the model has no tools; output must pass citation and number checks. Pattern filtering can be evaded |
| LLM02 Sensitive information disclosure | Partial | Masking before storage and training; access filtering; refusal of contact questions. Names in running text are not masked |
| LLM03 Supply chain | Partial | Pinned versions; `npm audit` reports 0; `pip-audit` reports one advisory (below); model files checked by SHA-256; base model trusted from Hugging Face |
| LLM04 Data and model poisoning | Partial | Examples need review and can be removed; tests and quality gate before publishing. Wrong facts in uploads are not detected |
| LLM05 Improper output handling | Done | Answers rendered as text, never as HTML or code |
| LLM06 Excessive agency | Done | The model only writes text; calculations and lookups are chosen by code |
| LLM07 System prompt leakage | Done | The prompt holds no secrets |
| LLM08 Vector and embedding weaknesses | Not applicable | No embeddings yet |
| LLM09 Misinformation | Partial | Quote and number checks, "not found". A correct quote can still be misread by the model |
| LLM10 Unbounded consumption | Done | Rate limits per user and customer, size and length limits, timeouts, training quota |

## OWASP API Security Top 10 (2023)

| Risk | Status | How |
|---|---|---|
| API1 Object level authorisation | Done, tested | Customer filter and row-level security on every object |
| API2 Authentication | Partial | scrypt password hashes, lock after 5 failures, signed HttpOnly SameSite=Strict cookie ended on the server at sign-out. No multi-factor or OIDC |
| API3 Object property level authorisation | Done | Responses built field by field; updates accept named fields only |
| API4 Resource consumption | Done | Limits above; upload type, count and size limits |
| API5 Function level authorisation | Done, tested | Admin and platform checks on each route |
| API6 Sensitive business flows | Done | Training quota and idempotency key |
| API7 SSRF | Done | The server never fetches an address a user supplies |
| API8 Misconfiguration | Partial | Security headers on API and web, generic errors. No HTTPS or CSP in the local setup |
| API9 Inventory | Done | [docs/API.md](docs/API.md) |
| API10 Unsafe consumption of APIs | Done | Only the local model server is called, with a timeout; its output is checked |

## Uploads, secrets, logs

Type and size checked; stored under generated names; never executed; parsed in a separate process that
receives no secrets. Secrets come from environment variables, and `.env` is ignored by git. Request
logs hold path, status and customer, not bodies or questions. The activity log is append only for the
application role.

## Dependency scan (24 December 2026)

`npm audit --omit=dev`: no known vulnerabilities in backend or frontend. `pip-audit` on the Python
environment: one advisory, CVE-2026-137940 in Pillow 13.0.0, the newest release at the time. Pillow comes
in through pdfplumber for page images, which the reader does not render. Upgrade when a fix is released.

## Not done

Virus scanning, encryption at rest, HTTPS, OIDC, secret manager, automatic scanning in CI, penetration
test. Database passwords in `compose.yaml` are development defaults and must be replaced.
