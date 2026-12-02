// OpenAPI 3.x contract audit. JSON input only, no dependencies.
// Each rule returns findings: { rule, severity, where, message }.

export const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];

export function listOperations(spec) {
  const ops = [];
  for (const [path, item] of Object.entries(spec.paths ?? {})) {
    for (const method of METHODS) {
      if (item && typeof item[method] === "object") {
        ops.push({ path, method, op: item[method], pathItem: item });
      }
    }
  }
  return ops;
}

const where = (o) => `${o.method.toUpperCase()} ${o.path}`;

function declaredParams(o) {
  return [...(o.pathItem.parameters ?? []), ...(o.op.parameters ?? [])];
}

export function auditSpec(spec) {
  const findings = [];
  const add = (rule, severity, o, message) =>
    findings.push({ rule, severity, where: o ? where(o) : "(document)", message });

  if (!spec || typeof spec.openapi !== "string" || !spec.openapi.startsWith("3.")) {
    add("not-openapi-3", "error", null, "Document has no OpenAPI 3.x version field.");
    return findings;
  }

  const ops = listOperations(spec);
  const schemes = spec.components?.securitySchemes ?? {};
  const globalSecurity = Array.isArray(spec.security) && spec.security.length > 0;
  const seenIds = new Map();

  if (ops.length === 0) add("no-operations", "error", null, "The spec declares no operations.");

  for (const o of ops) {
    const { op } = o;

    if (!op.operationId) {
      add("missing-operation-id", "warn", o, "No operationId. Generated clients get unstable names.");
    } else if (seenIds.has(op.operationId)) {
      add("duplicate-operation-id", "error", o,
        `operationId "${op.operationId}" is also used by ${seenIds.get(op.operationId)}.`);
    } else {
      seenIds.set(op.operationId, where(o));
    }

    if (!op.summary && !op.description) {
      add("missing-summary", "info", o, "No summary or description.");
    }

    // security: an explicit empty array on the operation means "public on purpose".
    const hasOwn = Array.isArray(op.security);
    const secured = hasOwn ? op.security.length > 0 : globalSecurity;
    if (!secured && !hasOwn) {
      add("no-security", "warn", o,
        "No security requirement (global or per operation). Add one, or set security: [] to mark it public.");
    }
    for (const req of hasOwn ? op.security : []) {
      for (const name of Object.keys(req)) {
        if (!schemes[name]) add("undefined-security-scheme", "error", o, `Security scheme "${name}" is not defined.`);
      }
    }

    const codes = Object.keys(op.responses ?? {});
    if (codes.length === 0) {
      add("no-responses", "error", o, "No responses declared.");
    } else {
      if (!codes.some((c) => /^2/.test(c) || c === "default")) {
        add("no-success-response", "warn", o, "No 2xx response declared.");
      }
      if (!codes.some((c) => /^4/.test(c) || c === "default")) {
        add("no-error-response", "warn", o, "No 4xx or default response. Clients cannot see the error shape.");
      }
    }

    const names = new Set(declaredParams(o).filter((p) => p.in === "path").map((p) => p.name));
    for (const m of o.path.matchAll(/\{([^}]+)\}/g)) {
      if (!names.has(m[1])) {
        add("undeclared-path-param", "error", o, `Path parameter {${m[1]}} is not declared.`);
      }
    }
  }

  // a defined scheme that nothing references is dead config
  const used = new Set();
  for (const r of spec.security ?? []) Object.keys(r).forEach((k) => used.add(k));
  for (const o of ops) for (const r of o.op.security ?? []) Object.keys(r).forEach((k) => used.add(k));
  for (const name of Object.keys(schemes)) {
    if (!used.has(name)) add("unused-security-scheme", "info", null, `Security scheme "${name}" is never used.`);
  }

  return findings;
}

export function summarize(spec, findings) {
  const ops = listOperations(spec);
  const bySeverity = { error: 0, warn: 0, info: 0 };
  const byRule = {};
  for (const f of findings) {
    bySeverity[f.severity] += 1;
    byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
  }
  const noSecurity = new Set(findings.filter((f) => f.rule === "no-security").map((f) => f.where));
  return { operations: ops.length, findings: findings.length, bySeverity, byRule, unsecuredOperations: noSecurity.size };
}

export function toMarkdown(title, spec, findings) {
  const s = summarize(spec, findings);
  const lines = [
    `# Audit: ${title}`,
    "",
    `- Operations: ${s.operations}`,
    `- Findings: ${s.findings} (${s.bySeverity.error} error, ${s.bySeverity.warn} warn, ${s.bySeverity.info} info)`,
    `- Operations with no security requirement: ${s.unsecuredOperations}`,
    "",
    "| Severity | Rule | Where | Message |",
    "|---|---|---|---|",
  ];
  for (const f of findings) lines.push(`| ${f.severity} | ${f.rule} | \`${f.where}\` | ${f.message} |`);
  return lines.join("\n") + "\n";
}
