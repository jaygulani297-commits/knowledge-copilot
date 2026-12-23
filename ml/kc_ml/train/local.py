"""Continues a LoRA add-on on this machine (Apple GPU, CUDA or CPU) and reports progress.

Prints one JSON object per line: start, step, eval, checkpoint, done.
A checkpoint is kept in <out>/checkpoint, so running the same command again resumes.
"""

import argparse
import hashlib
import json
import math
import os
import random
import shutil
from pathlib import Path

import torch
from peft import LoraConfig, PeftModel, get_peft_model
from transformers import AutoModelForCausalLM, AutoTokenizer

from kc_ml.serve import BASE
from kc_ml.train.prompts import SYSTEM

MAX_TOKENS = 768


def emit(kind: str, **data) -> None:
    print(json.dumps({"type": kind, **data}), flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True, help="folder with train.jsonl and val.jsonl")
    parser.add_argument("--out", required=True)
    parser.add_argument("--init", help="adapter folder to continue from")
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--learning-rate", type=float, default=1e-4)
    parser.add_argument("--lora-rank", type=int, default=16)
    parser.add_argument("--batch-size", type=int, default=2)
    args = parser.parse_args()

    torch.manual_seed(7)
    data, out = Path(args.data), Path(args.out)
    checkpoint = out / "checkpoint"
    read = lambda name: [json.loads(line) for line in (data / name).read_text().splitlines() if line]
    train, val = read("train.jsonl"), read("val.jsonl")
    device = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
    tokenizer = AutoTokenizer.from_pretrained(BASE)

    def encode(row: dict) -> tuple[list[int], list[int]]:
        if row["kind"] == "text":
            ids = tokenizer(row["answer"] + tokenizer.eos_token)["input_ids"][:MAX_TOKENS]
            return ids, ids
        prompt = tokenizer.apply_chat_template(
            [{"role": "system", "content": SYSTEM}, {"role": "user", "content": row["user"]}],
            tokenize=False, add_generation_prompt=True)
        start = tokenizer(prompt, add_special_tokens=False)["input_ids"]
        answer = tokenizer(row["answer"] + "<|im_end|>", add_special_tokens=False)["input_ids"]
        # Loss only on the answer, not on the question and sources.
        return (start + answer)[:MAX_TOKENS], ([-100] * len(start) + answer)[:MAX_TOKENS]

    def batch(rows: list[dict]) -> dict:
        items = [encode(row) for row in rows]
        width = max(len(ids) for ids, _ in items)
        pad = lambda values, fill: values + [fill] * (width - len(values))
        return {
            "input_ids": torch.tensor([pad(i, tokenizer.eos_token_id) for i, _ in items], device=device),
            "attention_mask": torch.tensor([pad([1] * len(i), 0) for i, _ in items], device=device),
            "labels": torch.tensor([pad(labels, -100) for _, labels in items], device=device),
        }

    model = AutoModelForCausalLM.from_pretrained(
        BASE, dtype=torch.float32 if device == "cpu" else torch.bfloat16).to(device)
    model.config.use_cache = False
    model.enable_input_require_grads()
    source = checkpoint if (checkpoint / "adapter_config.json").exists() else Path(args.init) if args.init else None
    if source:
        model = PeftModel.from_pretrained(model, source, is_trainable=True)
    else:
        model = get_peft_model(model, LoraConfig(
            r=args.lora_rank, lora_alpha=2 * args.lora_rank, lora_dropout=0.05, task_type="CAUSAL_LM",
            target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]))
    weights = [p for p in model.parameters() if p.requires_grad]
    for p in weights:
        p.data = p.data.float()
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
    model.train()
    optimizer = torch.optim.AdamW(weights, lr=args.learning_rate)

    per_epoch = math.ceil(len(train) / args.batch_size)
    total = per_epoch * args.epochs
    every = max(5, min(50, total // 5))
    done = 0
    if (checkpoint / "state.pt").exists():
        state = torch.load(checkpoint / "state.pt", map_location="cpu", weights_only=True)
        optimizer.load_state_dict(state["optimizer"])
        done = state["step"]
    emit("start", total_steps=total, resumed_from=done, device=device, examples=len(train))

    def save_checkpoint(step: int) -> None:
        fresh = out / "checkpoint.new"
        model.save_pretrained(fresh)
        torch.save({"step": step, "optimizer": optimizer.state_dict()}, fresh / "state.pt")
        shutil.rmtree(checkpoint, ignore_errors=True)  # Replaced whole, so it is never half written.
        os.replace(fresh, checkpoint)

    def validation_loss() -> float | None:
        if not val:
            return None
        model.eval()
        with torch.inference_mode():
            losses = [model(**batch(val[i:i + 1])).loss.item() for i in range(min(len(val), 30))]
        model.train()
        return sum(losses) / len(losses)

    step, window = 0, []
    for epoch in range(args.epochs):
        order = list(range(len(train)))
        random.Random(7 + epoch).shuffle(order)  # Same order every run, so a resume continues it.
        for i in range(0, len(order), args.batch_size):
            step += 1
            if step <= done:
                continue
            loss = model(**batch([train[j] for j in order[i:i + args.batch_size]])).loss
            loss.backward()
            torch.nn.utils.clip_grad_norm_(weights, 1.0)
            optimizer.step()
            optimizer.zero_grad()
            window.append(loss.item())
            if step % 5 == 0 or step == total:
                emit("step", step=step, loss=round(sum(window) / len(window), 4))
                window = []
            if step % every == 0 or step == total:
                value = validation_loss()
                if value is not None:
                    emit("eval", step=step, eval_loss=round(value, 4))
                save_checkpoint(step)
                emit("checkpoint", step=step)

    model.save_pretrained(out / "adapter")
    digest = hashlib.sha256((out / "adapter" / "adapter_model.safetensors").read_bytes()).hexdigest()
    emit("done", sha256=digest)


if __name__ == "__main__":
    main()
