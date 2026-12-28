# Knowledge Copilot (ESG)

A small open model trained further on ESG documents, a studio where an organisation uploads files and
trains its own version, and a chat that shows the file and page behind every answer.

## Run it

Needs Node 22+, Python 3.12+, Docker (or Colima) and about 8 GB of free disk.
With Colima, keep the repository inside your home folder: other folders are not shared with containers.

```sh
./start.sh            # database, API, worker and web in Docker; model server and trainer on this machine
```

Open http://localhost:3000. The model server and trainer run outside Docker so they can use the
machine's GPU (built and tested on an Apple M4, 16 GB). The first start downloads the base model (3 GB).

Sign in with an email below. `./start.sh` writes the first password to `SEED_PASSWORD` in `.env`; change it from the
key icon next to your name. Reset one, or unlock it, with `npm run set-password -- <email>` in `backend/`.

| Account | Sees |
|---|---|
| priya@northwind.example (admin) | Data sets, training, model versions, usage, activity |
| rahul@northwind.example (operations) | Chat, operations files |
| farah@northwind.example (finance) | Chat, including the Finance memo |
| elena@eastfield.example (admin, a second organisation) | A second organisation, to check separation |
| sam@platform.example (platform team) | Counts, training runs and audit across organisations |

Two things are not in git and are needed for the full demo:

- **Trained add-on and training data**: download from the [v1.0 release](https://github.com/jaygulani297-commits/knowledge-copilot/releases/tag/v1.0) and unzip both in the
  repository root. They land in `data/models/shared-v2/` and `data/training/`.
  Without the add-on, chat quotes the closest passage and says so.
- **Public documents**: download the links in [data/public/sources.json](data/public/sources.json) into
  `data/public/`. See [KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md). Their publishers' terms apply.

After `./start.sh` has run once, or with `JWT_SECRET` (32+ characters) set in `.env`, `docker compose up` also
works; chat then has no model, because a container on a Mac cannot use the GPU.

## Environment variables

`start.sh` creates `.env` files with a random secret. See [backend/.env.example](backend/.env.example).

| Variable | Meaning |
|---|---|
| `JWT_SECRET` | Signs session cookies, 32+ characters |
| `DATABASE_OWNER_URL` / `DATABASE_URL` | Migrations and queue / customer requests under row-level security |
| `DEMO_LOGIN` | `true` lets anyone choose an account without a password. Default `false` |
| `SEED_PASSWORD` | First password for the seeded accounts, 12+ characters |
| `MODEL_URL` | Model server. Empty means chat only quotes sources |
| `STORAGE_DIR`, `MODELS_DIR`, `PYTHON_BIN`, `ML_DIR` | Locations |

## Test

```sh
(cd backend && npm test)                       # 31 tests; needs the database running
(cd ml && .venv/bin/python -m pytest)          # 31 tests of reading, masking and filtering
(cd frontend && npm test && npm run test:e2e)  # 23 unit and 16 browser tests, against the mock API
(cd backend && npm run evaluate)               # 44 questions, base model against trained
(cd backend && npm run reworded)               # 12 of the same facts asked in other words
(cd backend && MODEL_URL= npm run report)      # writes docs/TEST_RESULTS.md
node loadtest/load.mjs                         # needs DEMO_LOGIN=true; see SCALING.md
```

## What is finished

- Upload of PDF, DOCX, XLSX, CSV, MD, TXT and JSONL: page and row kept, names (in tables), emails,
  phone numbers and secrets masked, planted instructions left out, versions, identical files skipped.
- Question and answer examples drafted automatically on upload, then reviewed, edited or added.
- Train button with queue, Quick and Standard presets, estimate and quota, progress, loss chart, logs,
  cancel, checkpoints and resume.
- Automatic testing of base, current and new version; quality gate; publish, roll back, retire.
- Chat with checked sources, calculations done in code, follow-ups, feedback to examples.
- Admin screens, activity log, deletion that retires affected model versions.

## Known limitations

Read these before judging the results.

- **The trained model is only a little more accurate**: 70% of the test questions against 60% untrained.
  Its clear gain is citing sources (93% against 57%). Search with no model also reaches 60%, but with a
  source on only 30%. Every answer is in [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md).
- **Test questions were used to improve the chat rules**, so the scores are optimistic.
- Some wrong answers still carry a citation: the quote check proves the quote exists, not that the
  answer follows from it. Example: "Who counts as a key supplier?".
- Follow-up questions are recognised by their wording ("And for diesel?"), so some phrasings are missed.
- Search matches words and meaning, but some reworded questions are still missed.
- Only training examples are paginated (cursor-based). Other lists return a fixed maximum: 100
  conversations, data sets and model versions, 200 messages per conversation, activity entries and
  feedback, and 50 training runs.
- Names are masked only in tables with contact columns. A name in running text gets through.
- One public file (GRI and BRSR linkage, 29 MB) is over the 25 MB upload limit: it was used for
  training but is not in the chat's source library.
- Login is email and password, without OIDC, multi-factor, sign-up or emailed reset. No virus scanning, no encryption at rest, no HTTPS locally.
- One model server answers one question at a time. See [SCALING.md](SCALING.md).
- Answers are generated whole, checked, then streamed, so the first word waits for the check.
- Cost figures in the app are estimates at an assumed $0.35 per GPU hour. Nothing was paid.

## Assumptions

- The company, people and figures in the starter files are fictional.
- "Admin" in the brief means a customer's admin; "our team" is the platform admin (Sam), who sees job
  and version records but no customer files or questions.
- A customer version continues from the shared add-on and uses that customer's examples plus a sample of
  the shared ones.
- Cost is estimated at $0.35 per GPU hour. Training on Kaggle and on the laptop cost nothing.
- Emission factors in the sample file are exercise values, not for real reporting.

## Sources used

Documents: [KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md). Models:
[Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct),
[Qwen2.5-7B-Instruct](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct). Method and security references:
[Hugging Face PEFT](https://huggingface.co/docs/peft),
[OWASP Top 10 for LLM Applications](https://genai.owasp.org/llm-top-10/),
[OWASP API Security Top 10](https://owasp.org/API-Security/),
[pgvector](https://github.com/pgvector/pgvector).

## Before production

OIDC login; vLLM serving on GPU servers; object storage with
encryption; Redis for rate limits; virus scanning; a named-entity model for masking; a larger test set
written by people who did not build the system.

## More

[ARCHITECTURE.md](ARCHITECTURE.md) · [docs/API.md](docs/API.md) · [docs/openapi.json](docs/openapi.json) ·
[docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) · [TRAINING.md](TRAINING.md) ·
[KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md) · [SCALING.md](SCALING.md) · [SECURITY.md](SECURITY.md) ·
[AI_USAGE.md](AI_USAGE.md)
