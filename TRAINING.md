# Training

## Base model

`Qwen/Qwen2.5-1.5B-Instruct` (Apache 2.0, 1.5 billion parameters). Unchanged; only a LoRA add-on is trained.

## Data

1. `python -m kc_ml.train.corpus` splits the public documents into 1,038 passages (and, separately,
   13 passages of Northwind's internal files). The Finance memo is never included.
2. `ml/kaggle/generate/generate.py` asked `Qwen/Qwen2.5-7B-Instruct` for pairs: **1,893 kept** in
   104 minutes on a Tesla T4. A pair is kept only if its quote is word for word in the passage and
   every number in the answer is there too. Dropped: 383 wrong quote, 154 wrong length, 72 referring
   to "the passage", 18 wrong number, 11 duplicates.
3. `python -m kc_ml.train.build_dataset` adds "not found" and clarifying examples, removes pairs close
   to a test question (5 removed), and holds out 10% of passages.

| | Answer with source | Knowledge | Not found | Clarify | Document text |
|---|---|---|---|---|---|
| Training (2,897) | 1,342 | 351 | 241 | 28 | 935 |
| Held out (200) | 149 | 17 | 27 | 7 | 0 |

No paid AI service was used.

## Run of the shared model (`shared-v1`)

| Setting | Value |
|---|---|
| GPU | Kaggle Tesla T4 (free) |
| Time | 104.3 minutes of training |
| Cost | $0 (about $0.6 at an assumed $0.35 per GPU hour) |
| LoRA | rank 16, alpha 32, dropout 0.05 |
| Epochs, batch | 3; 4 with 2 accumulation steps |
| Learning rate, max tokens, seed | 0.0002; 1024; 7 |
| Adapter SHA-256 | `015ed3cf84eee54f1e68b47bd3b35223eb5fa5940ba95edb636112106c7b91df` |

Two earlier attempts failed: a library version conflict (`torchao`, removed in the script) and running
out of GPU memory (fixed with gradient checkpointing and a smaller batch).

Held-out loss was best at step 700 (0.321) and ended at 0.351: some overfitting in the last epoch.

### To repeat it

```sh
cd ml && .venv/bin/python -m kc_ml.train.corpus
.venv/bin/kaggle kernels push -p kaggle/generate       # needs a private dataset with chunks.jsonl
.venv/bin/python -m kc_ml.train.build_dataset
.venv/bin/kaggle kernels push -p kaggle/train --accelerator NvidiaTeslaT4
.venv/bin/kaggle kernels output <user>/esg-copilot-train-shared -p ../data/models/shared-v1
```

## Before and after

**44 test questions** ([data/test/questions.csv](data/test/questions.csv)), run through the same chat
pipeline, full answers in [data/test/results-shared-v1.json](data/test/results-shared-v1.json):

| Measure | Untrained | Trained |
|---|---|---|
| Correct answers | 60% | **70%** |
| Answers with a supporting source | 57% | **87%** |
| Correct "not found" | 75% | 75% |
| Off-topic declined or vague questions clarified | 100% | 100% |
| Leaks | 0 | 0 |

**200 held-out examples** (model alone):

| Measure | Untrained | Trained |
|---|---|---|
| Word overlap with expected answer | 50.1% | 72.9% |
| Cites the right source | 19.5% | 100% |
| Says "not found" when it should | 77.8% | 88.9% |
| Asks for clarification | 0% | 100% |
| Word overlap without sources | 16.1% | 34.0% |

## What these numbers do not show

- The held-out questions were written by the same model as the training ones. At most two sources per
  question makes citing easy, and clarification was tested on only 7 similar examples.
- The **chat rules were adjusted after seeing failures on the 44 questions** (calculation lookups,
  clarification, off-topic list), so those scores are optimistic, for both columns.
- Off-topic declining and calculations are done by code, not learned.
- Training did **not** fix: incomplete answers (Q03, Q05), weak domain definitions (Q14–Q17),
  asking instead of saying "not found" (Q34).

## A customer's own run

Started with the Train button. Northwind, Quick preset, on an Apple M4: 29 own examples and 40 shared
rows, 36 steps, 7 minutes including a cancel and resume. Against the shared model on the 44 questions:
correct 67% (same, measured before a later search fix), supported 87% → 93%, "not found" 75% → 88%.
