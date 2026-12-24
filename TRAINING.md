# Training

## Base model

`Qwen/Qwen2.5-1.5B-Instruct` (Apache 2.0, 1.5 billion parameters). Unchanged; only a LoRA add-on is trained.

## Data

1. `python -m kc_ml.train.corpus` splits the public documents into 1,038 passages (and, separately,
   13 passages of Northwind's internal files). The Finance memo is never included.
2. `Qwen/Qwen2.5-7B-Instruct` wrote the pairs on a Kaggle Tesla T4, in two passes:

   | Pass | Script | Kept | Minutes |
   |---|---|---|---|
   | 1 | `ml/kaggle/generate` | 1,893 | 104 |
   | 2, asking for how, why and condition questions | `ml/kaggle/generate_more` | 1,841 | 103 |

   A pair is kept only if its quote is word for word in the passage and every number in the answer is
   there too.
3. `python -m kc_ml.train.build_dataset` merges both passes (**3,529 distinct pairs**), removes 8 that
   are close to a test question, adds "not found" and clarifying examples, and holds out 10% of passages.

| | Answer with source | Knowledge | Not found | Clarify | Document text |
|---|---|---|---|---|---|
| Training (4,616) | 2,552 | 651 | 450 | 28 | 935 |
| Held out (377) | 263 | 55 | 52 | 7 | 0 |

No paid AI service was used.

## Run of the shared model (`shared-v2`, published)

| Setting | Value |
|---|---|
| GPU | Kaggle Tesla T4 (free) |
| Time | 105 minutes of training |
| Cost | $0 (about $0.6 at an assumed $0.35 per GPU hour) |
| LoRA | rank 16, alpha 32, dropout 0.05 |
| Epochs, batch | 2; 4 with 2 accumulation steps; best checkpoint kept (step 1100) |
| Learning rate, max tokens, seed | 0.0002; 1024; 7 |
| Adapter SHA-256 | `3200ce732436a8882e3a2cd921b954d6287d8c56f32ebbe2500c0b2c8a1f303d` |

Held-out loss fell from 0.49 at step 100 to 0.403 at step 1154.

### Earlier runs

| Run | Result |
|---|---|
| 1 | Failed: library version conflict (`torchao`, now removed in the script) |
| 2 | Failed: out of GPU memory (fixed with gradient checkpointing and a smaller batch) |
| 3 (`shared-v1`) | 1,893 pairs, 3 epochs, 104 minutes. Held-out loss rose after step 700 (overfitting), which led to 2 epochs and keeping the best checkpoint |

`shared-v1` stays in the registry, so it can be rolled back to.

### To repeat it

```sh
cd ml && .venv/bin/python -m kc_ml.train.corpus
.venv/bin/kaggle kernels push -p kaggle/generate        # needs a private dataset with chunks.jsonl
.venv/bin/kaggle kernels push -p kaggle/generate_more
# download both outputs into data/training/generated/ as pairs.jsonl and pairs-more.jsonl
.venv/bin/python -m kc_ml.train.build_dataset
.venv/bin/kaggle kernels push -p kaggle/train -t 18000   # dataset: train.jsonl, val.jsonl, system.txt
.venv/bin/kaggle kernels output <user>/esg-copilot-train-shared -p ../data/models/shared-v2
```

## Before and after

**44 test questions**, run through the same chat pipeline. Every answer is in
[docs/TEST_RESULTS.md](docs/TEST_RESULTS.md).

| Measure | Untrained | Search only, no model | shared-v1 | shared-v2 |
|---|---|---|---|---|
| Correct answers | 60% | 60% | 70% | **70%** |
| Answers with a supporting source | 57% | 30% | 87% | **93%** |
| Correct "not found" | 75% | 50% | 75% | 75% |
| Off-topic declined or vague questions clarified | 100% | 100% | 100% | 100% |
| Leaks | 0 | 0 | 0 | 0 |

**377 held-out examples** (model alone):

| Measure | Untrained | shared-v2 |
|---|---|---|
| Word overlap with expected answer | 49.8% | 74.1% |
| Cites the right source | 16.0% | 100% |
| Says "not found" when it should | 78.8% | 98.1% |
| Wrongly says "not found" | 0.8% | 0% |
| Asks for clarification | 0% | 100% |
| Word overlap without sources | 11.2% | 33.9% |

## When is training better than search alone?

Search alone is enough to find a passage, and it cannot invent anything. The trained model turns the
passage into a direct answer with a citation (93% of answerable questions against 30%). On correctness the gain is smaller: ten points over both the
untrained model and search alone.

## What these numbers do not show

- The held-out questions were written by the same model as the training ones. At most two sources per
  question makes citing easy, and clarification was tested on only 7 similar examples.
- The **chat rules were adjusted after seeing failures on the 44 questions** (calculation lookups,
  clarification, off-topic list), so those scores are optimistic, for every column.
- Off-topic declining and calculations are done by code, not learned.
- Training did **not** fix: incomplete or wrong answers (Q03, Q05, Q23), weak domain definitions
  (Q11, Q14, Q16), asking instead of saying "not found" (Q34), trusting a vendor note (Q38).

## A customer's own run

Started with the Train button, on top of `shared-v1`. Northwind, Quick preset, on an Apple M4: 29 own examples and 40 shared
rows, 36 steps, 7 minutes including a cancel and resume. Against the shared model on the 44 questions:
correct 67% (same, measured before a later search fix), supported 87% → 93%, "not found" 75% → 88%.
