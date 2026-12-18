/** JSONL events for the demo terminal (readable steps like Grok Build streaming-json). */
export function term(event: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify({ at: Date.now(), ...event })}\n`);
}