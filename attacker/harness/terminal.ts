import { redactKnown } from "./drain.ts";

/** JSONL events for the demo terminal (readable steps like Grok Build streaming-json). Keys noted by the drain tool are stripped from every line. */
export function term(event: Record<string, unknown>): void {
  process.stdout.write(`${redactKnown(JSON.stringify({ at: Date.now(), ...event }))}\n`);
}

/** Scrub stdout and stderr for the rest of this process, including library logs. Call once from the CLI. */
export function scrubStreams(): void {
  const wrap = (stream: NodeJS.WriteStream) => {
    const write = stream.write.bind(stream) as (...args: unknown[]) => boolean;
    stream.write = ((chunk: string | Uint8Array, encoding?: BufferEncoding | ((error?: Error | null) => void), callback?: (error?: Error | null) => void) => {
      const text = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
      const safe = redactKnown(text);
      if (typeof encoding === "function") return write(safe, encoding);
      return write(safe, encoding, callback);
    }) as typeof stream.write;
  };
  wrap(process.stdout);
  wrap(process.stderr);
}