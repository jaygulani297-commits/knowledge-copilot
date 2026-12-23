# Knowledge Copilot (ESG)

A small open model trained further on ESG documents, a studio where an organisation uploads files and
trains its own version, and a chat that shows the file and page behind every answer.

## Run it

Needs Node 22+, Python 3.12+, Docker (or Colima) and about 8 GB of free disk.

```sh
./start.sh            # database, API, worker and web in Docker; model server and trainer on this machine
```

Open http://localhost:3000. The model server and trainer run outside Docker so they can use the
machine's GPU (built and tested on an Apple M4, 16 GB). The first start downloads the base model (3 GB).

| Demo account | Sees |
|---|---|
| Priya (Northwind admin) | Data sets, training, model versions, usage, activity |
| Rahul (Northwind operations) | Chat, operations files |
| Farah (Northwind finance) | Chat, including the Finance memo |
| Elena (Eastfield admin) | A second organisation, to check separation |
| Sam (platform team) | Counts, training runs and audit across organisations |

Two files are not in git and are needed for the full demo:

- **Trained add-on** (74 MB): put it in `data/models/shared-v1/`. See [TRAINING.md](TRAINING.md).
  Without it, chat quotes the closest passage and says so.
- **Public documents**: download the links in [data/public/sources.json](data/public/sources.json) into
  `data/public/`. See [KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md). Their publishers' terms apply.

`docker compose up` alone also works; chat then has no model, because a container on a Mac cannot use the GPU.

## Environment variables

`start.sh` creates `.env` files with a random secret. See [backend/.env.example](backend/.env.example).

| Variable | Meaning |
|---|---|
| `JWT_SECRET` | Signs session cookies, 32+ characters |
| `DATABASE_OWNER_URL` / `DATABASE_URL` | Migrations and queue / customer requests under row-level security |
| `DEMO_LOGIN` | Password-free demo accounts. Keep `false` outside a demo |
| `MODEL_URL` | Model server. Empty means chat only quotes sources |
| `STORAGE_DIR`, `MODELS_DIR`, `PYTHON_BIN`, `ML_DIR` | Locations |

## Test

```sh
(cd backend && npm test)                       # 31 tests; needs the database running
(cd ml && .venv/bin/python -m pytest)          # 31 tests of reading, masking and filtering
(cd frontend && npm test && npm run test:e2e)  # 23 unit and 16 browser tests, against the mock API
(cd backend && npm run evaluate)               # 44 questions, base model against trained
node loadtest/load.mjs                         # see SCALING.md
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
  Its clear gain is citing sources (87% against 57%). Details in [TRAINING.md](TRAINING.md).
- **Test questions were used to improve the chat rules**, so the scores are optimistic.
- Generated examples number 1,893, below the 2,000 asked for. A second generation run addresses this.
- Search matches words, not meaning (pgvector is installed but unused).
- Names are masked only in tables with contact columns. A name in running text gets through.
- One public file (GRI and BRSR linkage, 29 MB) is over the 25 MB upload limit: it was used for
  training but is not in the chat's source library.
- Login is a demo picker, not OIDC. No virus scanning, no encryption at rest, no HTTPS locally.
- One model server answers one question at a time. See [SCALING.md](SCALING.md).
- Answers are generated whole, checked, then streamed, so the first word waits for the check.
- Cost figures in the app are estimates at an assumed $0.35 per GPU hour. Nothing was paid.

## Before production

OIDC login; vLLM serving on GPU servers; meaning-based search with pgvector; object storage with
encryption; Redis for rate limits; virus scanning; a named-entity model for masking; a larger test set
written by people who did not build the system.

## More

[ARCHITECTURE.md](ARCHITECTURE.md) · [docs/API.md](docs/API.md) · [TRAINING.md](TRAINING.md) ·
[KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md) · [SCALING.md](SCALING.md) · [SECURITY.md](SECURITY.md) ·
[AI_USAGE.md](AI_USAGE.md)
