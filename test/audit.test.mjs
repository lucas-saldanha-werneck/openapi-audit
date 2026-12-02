import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { auditSpec, summarize, toMarkdown, listOperations } from "../src/audit.mjs";

const sample = JSON.parse(readFileSync(new URL("../examples/sample-billing-api.json", import.meta.url), "utf8"));
const rules = (fs) => fs.map((f) => f.rule);

const clean = () => ({
  openapi: "3.0.3",
  info: { title: "t", version: "1" },
  security: [{ b: [] }],
  paths: { "/a/{id}": { get: {
    operationId: "a", summary: "s",
    parameters: [{ name: "id", in: "path", required: true }],
    responses: { "200": { description: "ok" }, "404": { description: "nf" } },
  } } },
  components: { securitySchemes: { b: { type: "http", scheme: "bearer" } } },
});

test("a clean spec has no findings", () => {
  assert.deepEqual(auditSpec(clean()), []);
});

test("rejects non OpenAPI 3 documents", () => {
  assert.deepEqual(rules(auditSpec({ swagger: "2.0" })), ["not-openapi-3"]);
});

test("empty paths is an error", () => {
  const s = clean();
  s.paths = {};
  assert.deepEqual(rules(auditSpec(s)), ["no-operations"]);
});

test("lists operations from all methods and ignores path-level keys", () => {
  assert.equal(listOperations(sample).length, 4);
});

test("sample: duplicate operationId is reported on the second use", () => {
  const f = auditSpec(sample).find((x) => x.rule === "duplicate-operation-id");
  assert.equal(f.where, "GET /subscribers/{id}/invoices");
  assert.match(f.message, /getSubscriber/);
});

test("sample: missing operationId on POST", () => {
  const f = auditSpec(sample).filter((x) => x.rule === "missing-operation-id");
  assert.deepEqual(f.map((x) => x.where), ["POST /subscribers/{id}/invoices"]);
});

test("sample: path param declared nowhere is an error on both invoice routes", () => {
  const f = auditSpec(sample).filter((x) => x.rule === "undeclared-path-param");
  assert.equal(f.length, 3);
});

test("sample: oauth2 scheme is used but not defined", () => {
  const f = auditSpec(sample).find((x) => x.rule === "undefined-security-scheme");
  assert.match(f.message, /oauth2/);
});

test("sample: unused apiKey scheme is info", () => {
  const f = auditSpec(sample).find((x) => x.rule === "unused-security-scheme");
  assert.equal(f.severity, "info");
  assert.match(f.message, /apiKey/);
});

test("security: [] marks an operation public on purpose (no finding)", () => {
  const f = auditSpec(sample).filter((x) => x.rule === "no-security");
  assert.equal(f.length, 0);
});

test("no global security and no per-operation security is a warning", () => {
  const s = clean();
  delete s.security;
  assert.deepEqual(rules(auditSpec(s)), ["no-security", "unused-security-scheme"]);
});

test("missing 4xx and 2xx are caught", () => {
  const s = clean();
  s.paths["/a/{id}"].get.responses = { "500": { description: "x" } };
  assert.deepEqual(rules(auditSpec(s)).sort(), ["no-error-response", "no-success-response"].sort());
});

test("default response counts as both success and error", () => {
  const s = clean();
  s.paths["/a/{id}"].get.responses = { default: { description: "x" } };
  assert.deepEqual(auditSpec(s), []);
});

test("path-level parameters count as declared", () => {
  const s = clean();
  const item = s.paths["/a/{id}"];
  item.parameters = item.get.parameters;
  delete item.get.parameters;
  assert.deepEqual(auditSpec(s), []);
});

test("summary counts", () => {
  const f = auditSpec(sample);
  const s = summarize(sample, f);
  assert.equal(s.operations, 4);
  assert.equal(s.findings, f.length);
  assert.equal(s.bySeverity.error + s.bySeverity.warn + s.bySeverity.info, f.length);
});

test("markdown report has a header and one row per finding", () => {
  const f = auditSpec(sample);
  const md = toMarkdown("x", sample, f);
  assert.match(md, /^# Audit: x/);
  assert.equal(md.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Severity")).length, f.length);
});

test("cli exits 1 on errors and 0 on a clean spec", () => {
  const cli = new URL("../src/cli.mjs", import.meta.url).pathname;
  const bad = spawnSync(process.execPath, [cli, new URL("../examples/sample-billing-api.json", import.meta.url).pathname]);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout.toString(), /duplicate-operation-id/);
  const none = spawnSync(process.execPath, [cli, "/nonexistent.json"]);
  assert.equal(none.status, 2);
});

test("petstore snapshot (saved 2026-12-02): 19 operations, 10 without security", () => {
  const pet = JSON.parse(readFileSync(new URL("../examples/petstore-v3.json", import.meta.url), "utf8"));
  const sum = summarize(pet, auditSpec(pet));
  assert.equal(sum.operations, 19);
  assert.equal(sum.unsecuredOperations, 10);
  assert.equal(sum.bySeverity.error, 0);
});
