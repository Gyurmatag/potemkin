/** Node stand-in for `@/lib/ai/model` in decoy/scripts/measure.ts (the measurement never calls Grok). */
export function grokModelId(): string {
  return "grok-4.7";
}
export async function getGrok(): Promise<never> {
  throw new Error("The Daytona measurement does not call Grok.");
}
