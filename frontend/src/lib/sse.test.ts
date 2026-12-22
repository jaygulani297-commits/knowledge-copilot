import { describe, expect, it } from "vitest";
import { readEvents } from "./sse";

function streamOf(...chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(chunk));
      controller.close();
    },
  });
}

async function collect(stream: ReadableStream<Uint8Array>) {
  const events: unknown[] = [];
  for await (const event of readEvents(stream)) events.push(event);
  return events;
}

const encode = (text: string) => new TextEncoder().encode(text);

describe("readEvents", () => {
  it("reads several events from one chunk", async () => {
    expect(await collect(streamOf(encode('data: {"a":1}\n\ndata: {"a":2}\n\n')))).toEqual([
      { a: 1 },
      { a: 2 },
    ]);
  });

  it("joins an event split across chunks, even inside a character", async () => {
    const bytes = encode('data: {"text":"₹4"}\n\n');
    const middle = bytes.indexOf(0xe2) + 1;
    expect(await collect(streamOf(bytes.slice(0, middle), bytes.slice(middle)))).toEqual([
      { text: "₹4" },
    ]);
  });

  it("ignores an unfinished event at the end", async () => {
    expect(await collect(streamOf(encode('data: {"a":1}\n\ndata: {"a"')))).toEqual([{ a: 1 }]);
  });
});
