#!/usr/bin/env node
/**
 * Guards the exported n8n workflow JSON (n8n/workflows/*.json):
 *  - no secrets: none of the local secret values, and nothing secret-shaped
 *    (64-char hex keys, API keys, bearer tokens, PEM blocks, bcrypt hashes),
 *  - credentials referenced by { id, name } only,
 *  - no pinned execution data (it could contain personal data),
 *  - every LendLoop workflow except the error handler routes failures to it.
 * Runs in CI and as part of `npm run verify`.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "n8n", "workflows");
const ERROR_WORKFLOW_ID = "lendloopErrors01";

const SECRET_PATTERNS = [
  { name: "64-char hex key", re: /\b[0-9a-f]{64}\b/i },
  { name: "Clerk/Stripe-style secret key", re: /\b(sk|rk)_(live|test)_[A-Za-z0-9]{10,}/ },
  { name: "bearer token", re: /Bearer\s+[A-Za-z0-9._~+/-]{20,}/ },
  { name: "PEM block", re: /-----BEGIN [A-Z ]+-----/ },
  { name: "bcrypt hash", re: /\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/ },
];

function localSecretValues() {
  const values = [];
  for (const file of [join(root, "n8n", ".env"), join(root, ".env.convex.local"), join(root, ".env.local")]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*'?(.*?)'?\s*$/.exec(line);
      if (match && /SECRET|KEY|PASSWORD|HASH|TOKEN/.test(match[1]) && match[2].length >= 12) {
        values.push({ key: match[1], value: match[2] });
      }
    }
  }
  return values;
}

const problems = [];
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
if (files.length === 0) problems.push("no workflow files found in n8n/workflows");

const secrets = localSecretValues();
for (const file of files) {
  const raw = readFileSync(join(dir, file), "utf8");
  let workflow;
  try {
    workflow = JSON.parse(raw);
  } catch (error) {
    problems.push(`${file}: invalid JSON (${error.message})`);
    continue;
  }

  for (const { key, value } of secrets) {
    if (raw.includes(value)) problems.push(`${file}: contains the value of ${key}`);
  }
  for (const { name, re } of SECRET_PATTERNS) {
    if (re.test(raw)) problems.push(`${file}: contains something that looks like a ${name}`);
  }

  for (const node of workflow.nodes ?? []) {
    for (const [type, ref] of Object.entries(node.credentials ?? {})) {
      const keys = Object.keys(ref ?? {}).sort().join(",");
      if (keys !== "id,name") {
        problems.push(`${file}: node "${node.name}" credential "${type}" must be { id, name } only`);
      }
    }
  }

  if (workflow.pinData && Object.keys(workflow.pinData).length > 0) {
    problems.push(`${file}: contains pinned execution data`);
  }

  const isErrorHandler = workflow.id === ERROR_WORKFLOW_ID;
  if (!isErrorHandler && workflow.settings?.errorWorkflow !== ERROR_WORKFLOW_ID) {
    problems.push(`${file}: settings.errorWorkflow must be "${ERROR_WORKFLOW_ID}"`);
  }
}

if (problems.length > 0) {
  console.error("✗ n8n workflow check failed:");
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(`✓ ${files.length} n8n workflows checked: no secrets, credentials by reference, error workflow wired.`);
