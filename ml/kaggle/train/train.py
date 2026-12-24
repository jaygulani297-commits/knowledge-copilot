"""Kaggle script: trains a LoRA add-on for the shared ESG model and compares it with the base.

Output in /kaggle/working: adapter/ and report.json (settings, time, GPU, loss, scores, samples).
"""

import hashlib
import json
import os
import re
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path

os.environ["CUDA_VISIBLE_DEVICES"] = "0"
os.environ["PYTORCH_CUDA_ALLOC_CONF"] = "expandable_segments:True"
# Kaggle ships an old torchao that peft refuses to load with. It is not used here.
subprocess.run([sys.executable, "-m", "pip", "uninstall", "-y", "-q", "torchao"], check=True)

import torch
from peft import LoraConfig, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer, Trainer, TrainingArguments, set_seed

BASE = "Qwen/Qwen2.5-1.5B-Instruct"
SETTINGS = {"epochs": 2, "learning_rate": 2e-4, "lora_rank": 16, "batch_size": 4, "accumulation_steps": 2, "max_tokens": 1024, "seed": 7}
NOT_FOUND = "I could not find this in the trained data."
WORK = Path("/kaggle/working")


def read(name: str) -> list[dict]:
    path = next(Path("/kaggle/input").rglob(name))
    return [json.loads(line) for line in path.read_text().splitlines()]


def main() -> None:
    set_seed(SETTINGS["seed"])
    system = next(Path("/kaggle/input").rglob("system.txt")).read_text().strip()
    train_rows, val_rows = read("train.jsonl"), read("val.jsonl")
    tokenizer = AutoTokenizer.from_pretrained(BASE)

    def chat(row: dict) -> list[dict]:
        return [{"role": "system", "content": system}, {"role": "user", "content": row["user"]}]

    def encode(row: dict) -> dict:
        if row["kind"] == "text":
            ids = tokenizer(row["answer"] + tokenizer.eos_token, truncation=True, max_length=SETTINGS["max_tokens"])["input_ids"]
            return {"input_ids": ids, "labels": list(ids)}
        prompt = tokenizer.apply_chat_template(chat(row), tokenize=False, add_generation_prompt=True)
        start = tokenizer(prompt, add_special_tokens=False)["input_ids"]
        answer = tokenizer(row["answer"] + "<|im_end|>", add_special_tokens=False)["input_ids"]
        ids = (start + answer)[: SETTINGS["max_tokens"]]
        # Loss only on the answer, not on the question and sources.
        return {"input_ids": ids, "labels": ([-100] * len(start) + answer)[: SETTINGS["max_tokens"]]}

    def collate(batch: list[dict]) -> dict:
        width = max(len(item["input_ids"]) for item in batch)
        pad = lambda values, fill: values + [fill] * (width - len(values))
        return {
            "input_ids": torch.tensor([pad(i["input_ids"], tokenizer.pad_token_id) for i in batch]),
            "attention_mask": torch.tensor([pad([1] * len(i["input_ids"]), 0) for i in batch]),
            "labels": torch.tensor([pad(i["labels"], -100) for i in batch]),
        }

    model = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.float16).to("cuda")

    # ---- Scores, on passages the model never trains on.

    def words(text: str) -> list[str]:
        return re.findall(r"[a-z0-9]+", re.sub(r"\[\d+\]", "", text.lower()))

    def f1(answer: str, expected: str) -> float:
        a, e = Counter(words(answer)), Counter(words(expected))
        same = sum((a & e).values())
        return 2 * same / (sum(a.values()) + sum(e.values())) if same else 0.0

    def generate(rows: list[dict]) -> list[str]:
        tokenizer.padding_side = "left"
        replies = []
        model.eval()
        for i in range(0, len(rows), 8):
            prompts = [tokenizer.apply_chat_template(chat(r), tokenize=False, add_generation_prompt=True) for r in rows[i : i + 8]]
            inputs = tokenizer(prompts, return_tensors="pt", padding=True, add_special_tokens=False).to("cuda")
            with torch.inference_mode(), torch.autocast("cuda", dtype=torch.float16):
                out = model.generate(**inputs, max_new_tokens=200, do_sample=False, pad_token_id=tokenizer.pad_token_id)
            replies += tokenizer.batch_decode(out[:, inputs["input_ids"].shape[1] :], skip_special_tokens=True)
        return replies

    def evaluate() -> dict:
        replies = generate(val_rows)
        by_kind: dict[str, list] = {}
        for row, reply in zip(val_rows, replies):
            by_kind.setdefault(row["kind"], []).append((row, reply.strip()))
        share = lambda items, test: round(100 * sum(map(test, items)) / len(items), 1) if items else None
        refused = lambda item: NOT_FOUND.lower()[:-1] in item[1].lower()
        answers = by_kind.get("answer", [])
        return {
            "counts": {kind: len(items) for kind, items in by_kind.items()},
            "answer_word_overlap": share(answers, lambda i: f1(i[1], i[0]["answer"])),
            "answer_cites_right_source": share(answers, lambda i: re.findall(r"\[\d+\]", i[0]["answer"])[-1] in i[1]),
            "answer_wrongly_not_found": share(answers, refused),
            "knowledge_word_overlap": share(by_kind.get("knowledge", []), lambda i: f1(i[1], i[0]["answer"])),
            "not_found_correct": share(by_kind.get("not_found", []), refused),
            "asks_to_clarify": share(by_kind.get("clarify", []), lambda i: "?" in i[1]),
            "samples": [{"kind": r["kind"], "question": r["user"].split("Question: ")[-1], "expected": r["answer"], "got": g}
                        for r, g in zip(val_rows[:25], replies[:25])],
        }

    report = {"base_model": BASE, "settings": SETTINGS, "gpu": torch.cuda.get_device_name(0),
              "train_examples": len(train_rows), "validation_examples": len(val_rows)}
    report["base"] = evaluate()
    print("base", {k: v for k, v in report["base"].items() if k != "samples"}, flush=True)

    model = get_peft_model(model, LoraConfig(
        r=SETTINGS["lora_rank"], lora_alpha=2 * SETTINGS["lora_rank"], lora_dropout=0.05, task_type="CAUSAL_LM",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]))
    for parameter in model.parameters():
        if parameter.requires_grad:
            parameter.data = parameter.data.float()  # Mixed precision needs full precision weights to update.

    tokenizer.padding_side = "right"
    # Recompute activations on the backward pass instead of holding them all in GPU memory.
    model.config.use_cache = False
    model.enable_input_require_grads()
    torch.cuda.empty_cache()
    print(f"GPU memory before training: {torch.cuda.memory_allocated() / 1e9:.1f} GB", flush=True)
    args = TrainingArguments(
        output_dir=str(WORK / "checkpoints"), num_train_epochs=SETTINGS["epochs"],
        learning_rate=SETTINGS["learning_rate"], per_device_train_batch_size=SETTINGS["batch_size"],
        per_device_eval_batch_size=SETTINGS["batch_size"], fp16=True,
        gradient_accumulation_steps=SETTINGS["accumulation_steps"], gradient_checkpointing=True,
        gradient_checkpointing_kwargs={"use_reentrant": False}, prediction_loss_only=True, warmup_steps=50,
        lr_scheduler_type="cosine", logging_steps=20, eval_strategy="steps", eval_steps=100,
        save_steps=100, save_total_limit=1,
        load_best_model_at_end=True, metric_for_best_model="eval_loss", greater_is_better=False, report_to=[], seed=SETTINGS["seed"], remove_unused_columns=False)
    trainer = Trainer(model=model, args=args, data_collator=collate,
                      train_dataset=[encode(r) for r in train_rows], eval_dataset=[encode(r) for r in val_rows])
    started = time.time()
    trainer.train()
    report["training_minutes"] = round((time.time() - started) / 60, 1)
    report["loss"] = trainer.state.log_history
    report["best_checkpoint"] = trainer.state.best_model_checkpoint
    model.save_pretrained(WORK / "adapter")
    report["adapter_sha256"] = hashlib.sha256((WORK / "adapter" / "adapter_model.safetensors").read_bytes()).hexdigest()

    tokenizer.padding_side = "left"
    model.config.use_cache = True
    model.gradient_checkpointing_disable()
    torch.cuda.empty_cache()
    report["trained"] = evaluate()
    print("trained", {k: v for k, v in report["trained"].items() if k != "samples"}, flush=True)
    (WORK / "report.json").write_text(json.dumps(report, indent=2))


main()
