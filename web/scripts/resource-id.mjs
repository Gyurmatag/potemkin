// Reads cf CLI output on stdin and prints the UUID of the resource whose name is argv[2].
// Accepts the JSON the CLI prints for agents and scripts; falls back to the first UUID in the text.
import { readFileSync } from "node:fs";

const name = process.argv[2];
const text = readFileSync(0, "utf8");
const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
function walk(value) {
  if (Array.isArray(value)) return value.map(walk).find(Boolean);
  if (value && typeof value === "object") {
    const id = value.uuid ?? value.id;
    if ((value.name === name || value.name === undefined) && typeof id === "string" && uuid.test(id)) return id;
    return Object.values(value).map(walk).find(Boolean);
  }
  return undefined;
}
let found;
try {
  found = walk(JSON.parse(text));
} catch {
  found = uuid.exec(text)?.[0];
}
if (found) console.log(found);
else process.exit(1);
