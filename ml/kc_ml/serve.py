"""Local model server: the base model plus one LoRA add-on per published version.

POST /generate {"question", "sources": [str], "adapter": "<name>" | null} -> {"text", "ms"}
A null adapter answers with the untrained base model, for before/after comparison.
POST /embed {"texts": [str], "query": bool} -> {"vectors": [[float]]}, used to search by meaning.
POST /support {"source", "answer"} -> {"entailment", "contradiction"}, whether a source backs an answer.
Run from ml/:  .venv/bin/python -m kc_ml.serve
"""

import hashlib
import json
import os
import re
import threading
import time
from contextlib import nullcontext
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import torch
from peft import PeftModel
from transformers import AutoModel, AutoModelForCausalLM, AutoModelForSequenceClassification, AutoTokenizer

from kc_ml.train.prompts import SYSTEM, user_message

BASE = "Qwen/Qwen2.5-1.5B-Instruct"
MODELS = Path(os.environ.get("MODELS_DIR", Path(__file__).parents[2] / "data" / "models"))
PORT = int(os.environ.get("MODEL_PORT", 8001))
MAX_BODY = 100_000
EMBEDDER = "BAAI/bge-small-en-v1.5"
# The model's authors advise this prefix on questions, not on passages.
QUERY_PREFIX = "Represent this sentence for searching relevant passages: "
MAX_EMBED_BODY = 1_000_000
# A second, much smaller model that only judges whether one text supports another.
JUDGE = "cross-encoder/nli-MiniLM2-L6-H768"
NAME = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


class Embedder:
    """Runs on the CPU, so it never waits for, or disturbs, the language model on the GPU."""

    def __init__(self) -> None:
        self.tokenizer = AutoTokenizer.from_pretrained(EMBEDDER)
        self.model = AutoModel.from_pretrained(EMBEDDER).eval()
        self.lock = threading.Lock()

    def embed(self, texts: list[str], query: bool) -> list[list[float]]:
        if query:
            texts = [QUERY_PREFIX + text for text in texts]
        with self.lock, torch.inference_mode():
            inputs = self.tokenizer(texts, padding=True, truncation=True, max_length=512, return_tensors="pt")
            first = self.model(**inputs).last_hidden_state[:, 0]
            return torch.nn.functional.normalize(first, dim=1).tolist()


class Judge:
    """Checks the language model's answer against its source. Runs on the CPU."""

    def __init__(self) -> None:
        self.tokenizer = AutoTokenizer.from_pretrained(JUDGE)
        self.model = AutoModelForSequenceClassification.from_pretrained(JUDGE, use_safetensors=True).eval()
        self.labels = {label.lower(): index for index, label in self.model.config.id2label.items()}
        self.lock = threading.Lock()

    def support(self, source: str, answer: str) -> dict[str, float]:
        # A long source dilutes the match, so each sentence is also tried on its own.
        parts = [source] + [s for s in re.split(r"(?<=[.!?])\s+|\n", source) if len(s) > 20][:20]
        with self.lock, torch.inference_mode():
            inputs = self.tokenizer(parts, [answer] * len(parts), padding=True, truncation=True,
                                    max_length=512, return_tensors="pt")
            scores = self.model(**inputs).logits.softmax(-1)
        return {"entailment": float(scores[:, self.labels["entailment"]].max()),
                "contradiction": float(scores[0, self.labels["contradiction"]])}


class Model:
    def __init__(self) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
        self.tokenizer = AutoTokenizer.from_pretrained(BASE)
        dtype = torch.float32 if self.device == "cpu" else torch.float16
        self.model = AutoModelForCausalLM.from_pretrained(BASE, dtype=dtype).to(self.device).eval()
        self.lock = threading.Lock()  # One generation at a time on one GPU.
        self.checked: dict[str, str] = {}

    def _use(self, name: str, sha256: str) -> None:
        folder = MODELS / name / "adapter"
        if self.checked.get(name) != sha256:
            # Only a file that matches the registry is ever loaded.
            if hashlib.sha256((folder / "adapter_model.safetensors").read_bytes()).hexdigest() != sha256:
                raise PermissionError(name)
            self.checked[name] = sha256
        if not isinstance(self.model, PeftModel):
            self.model = PeftModel.from_pretrained(self.model, folder, adapter_name=name).eval()
        elif name not in self.model.peft_config:
            self.model.load_adapter(folder, adapter_name=name)
        self.model.set_adapter(name)

    def complete(self, prompt: str, max_new_tokens: int = 700) -> str:
        """A plain instruction to the untrained base model, used to draft training examples."""
        with self.lock:
            off = self.model.disable_adapter() if isinstance(self.model, PeftModel) else nullcontext()
            text = self.tokenizer.apply_chat_template(
                [{"role": "user", "content": prompt}], tokenize=False, add_generation_prompt=True)
            inputs = self.tokenizer(text, return_tensors="pt", add_special_tokens=False).to(self.device)
            with off, torch.inference_mode():
                out = self.model.generate(**inputs, max_new_tokens=max_new_tokens, do_sample=False,
                                          pad_token_id=self.tokenizer.eos_token_id)
            return self.tokenizer.decode(out[0, inputs["input_ids"].shape[1]:], skip_special_tokens=True).strip()

    def generate(self, question: str, sources: list[str], adapter: str | None, sha256: str = "",
                 max_new_tokens: int = 220) -> str:
        with self.lock:
            if adapter:
                self._use(adapter, sha256)
            off = self.model.disable_adapter() if not adapter and isinstance(self.model, PeftModel) else nullcontext()
            prompt = self.tokenizer.apply_chat_template(
                [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user_message(question, sources)}],
                tokenize=False, add_generation_prompt=True,
            )
            inputs = self.tokenizer(prompt, return_tensors="pt", add_special_tokens=False).to(self.device)
            with off, torch.inference_mode():
                out = self.model.generate(**inputs, max_new_tokens=max_new_tokens, do_sample=False,
                                          pad_token_id=self.tokenizer.eos_token_id)
            return self.tokenizer.decode(out[0, inputs["input_ids"].shape[1]:], skip_special_tokens=True).strip()


def handler(model: Model, embedder: Embedder, judge: Judge):
    class Handler(BaseHTTPRequestHandler):
        def reply(self, status: int, body: dict) -> None:
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            self.reply(200, {"ok": True, "base_model": BASE, "device": model.device})

        def do_POST(self) -> None:
            try:
                length = int(self.headers.get("Content-Length", 0))
                limit = MAX_EMBED_BODY if self.path == "/embed" else MAX_BODY
                if self.path not in ("/generate", "/complete", "/embed", "/support") or not 0 < length <= limit:
                    return self.reply(400, {"error": "bad request"})
                body = json.loads(self.rfile.read(length))
                if self.path == "/embed":
                    texts = [str(t)[:4000] for t in body["texts"]][:32]
                    return self.reply(200, {"vectors": embedder.embed(texts, bool(body.get("query")))})
                if self.path == "/support":
                    return self.reply(200, judge.support(str(body["source"])[:4000], str(body["answer"])[:2000]))
                if self.path == "/complete":
                    return self.reply(200, {"text": model.complete(str(body["prompt"]))})
                adapter = body.get("adapter")
                if adapter is not None and not (NAME.match(adapter) and (MODELS / adapter / "adapter").is_dir()):
                    return self.reply(404, {"error": "unknown model"})
                started = time.time()
                text = model.generate(str(body["question"]), [str(s) for s in body.get("sources", [])][:3], adapter,
                                      str(body.get("sha256", "")))
                self.reply(200, {"text": text, "ms": round((time.time() - started) * 1000)})
            except PermissionError:
                self.reply(409, {"error": "checksum does not match the registry"})
            except (ValueError, KeyError, TypeError):
                self.reply(400, {"error": "bad request"})

        def log_message(self, *args) -> None:  # Questions are not written to the console.
            pass

    return Handler


def main() -> None:
    model = Model()
    embedder = Embedder()
    address = (os.environ.get("MODEL_HOST", "127.0.0.1"), PORT)
    server = ThreadingHTTPServer(address, handler(model, embedder, Judge()))
    print(f"model server ready on port {PORT} ({model.device})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
