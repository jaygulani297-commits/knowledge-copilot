# Architecture

```mermaid
flowchart LR
  U[Browser] --> W[Next.js web]
  W -->|/api| A[Express API]
  A --> D[(Postgres: data, passages, queue, registry)]
  A --> F[(File storage per customer)]
  A --> M[Model server: base model + LoRA add-ons]
  K[File worker] --> D
  K --> P[Python reader: clean, mask, split]
  K --> M
  T[Training worker] --> D
  T --> R[Trainer process, GPU]
  R --> X[(Model files + checksum)]
  M --> X
```

## How a question is answered

1. Emission questions go to tested code that reads activity and factor rows and calculates.
2. Questions that are not about ESG reporting are declined.
3. Passages are filtered by customer and access group **before** search.
4. The model sees at most two passages and must cite one.
5. The answer is shown only if the citation exists, every number is in that passage, and a quote can be
   copied from it word for word. Otherwise the passage is quoted, or the reply is "not found".

## Training

Upload → read and mask → passages (searchable at once) → draft examples → review → **Train** → queue →
trainer (progress, checkpoints) → test base, current and new → draft version → **Publish** (quality gate).

A customer version continues from the shared add-on, using the customer's own examples and a small
sample of the shared data. Only the add-on (81 MB) differs between versions.

## Decisions, and what was rejected

| Decision | Why | Rejected |
|---|---|---|
| Qwen2.5-1.5B-Instruct + LoRA | Apache 2.0, no sign-in, fits a free GPU and a 16 GB laptop | Larger models: too slow to serve locally |
| Model writes, code checks | A small model cannot be trusted with numbers or page references | Letting the model produce citations unchecked |
| Postgres for data and queue (`SKIP LOCKED`) | One thing to run, transactional with the data | Redis or a broker: not needed at this size |
| Row-level security plus query filters | A missed filter still returns nothing | Filters alone |
| Separate Python reader process | Untrusted files are parsed without any secret in its environment | Parsing inside the API |
| Keyword and meaning search (bge-small, pgvector) | Exact terms keep their place; reworded questions still find passages | Keywords only: declined or missed differently worded questions |
| Model server and trainer on the host | Containers on macOS have no GPU access | Running them in Docker on CPU |
| Kaggle for the shared model | Free GPU, as the brief asks | Training it on the laptop |

## Data model

`customers`, `users`, `datasets`, `dataset_versions`, `source_files`, `passages`, `training_examples`,
`jobs`, `training_jobs`, `model_versions`, `conversations`, `messages`, `feedback`, `activity`.
Full definitions: [backend/sql](backend/sql). Every customer table has `customer_id` and row-level
security. Test results are stored on the model version (`scores`, `comparison`); answer sources and
checks are stored on the message.
