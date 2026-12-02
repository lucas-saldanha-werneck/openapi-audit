#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { auditSpec, summarize, toMarkdown } from "./audit.mjs";

const args = process.argv.slice(2);
const json = args.includes("--json");
const file = args.find((a) => !a.startsWith("--"));

if (!file) {
  console.error("usage: node src/cli.mjs <openapi.json> [--json]");
  process.exit(2);
}

let spec;
try {
  spec = JSON.parse(readFileSync(file, "utf8"));
} catch (e) {
  console.error(`cannot read ${file} as JSON: ${e.message}`);
  process.exit(2);
}

const findings = auditSpec(spec);
if (json) {
  console.log(JSON.stringify({ summary: summarize(spec, findings), findings }, null, 2));
} else {
  process.stdout.write(toMarkdown(spec.info?.title ?? file, spec, findings));
}
// exit 1 when there is at least one error-level finding, so CI can gate on it
process.exit(findings.some((f) => f.severity === "error") ? 1 : 0);
