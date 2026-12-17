#!/usr/bin/env node
/**
 * Exports the LendLoop workflows from the running n8n container back into
 * n8n/workflows/ (the source of truth that provisioning imports), normalised
 * for clean diffs, then runs the secret check.
 *
 *   npm run n8n:export      # after editing workflows in the n8n UI
 *
 * n8n exports reference credentials by { id, name } only; secrets stay in its
 * encrypted credential store.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = {
  lendloopNotify01: "request-notification.json",
  lendloopRemind01: "overdue-reminders.json",
  lendloopErrors01: "error-handler.json",
};
// Instance-specific or volatile fields that would only add noise to diffs.
const DROP_KEYS = [
  "createdAt",
  "updatedAt",
  "versionId",
  "activeVersionId",
  "activeVersion",
  "versionCounter",
  "triggerCount",
  "shared",
  "isArchived",
  "parentFolder",
  "parentFolderId",
  "description",
];

const compose = ["compose", "-f", join(root, "n8n", "docker-compose.yml")];
const inN8n = (...args) => execFileSync("docker", [...compose, "exec", "-T", "n8n", ...args], { encoding: "utf8" });

const tmp = "/tmp/lendloop-export";
inN8n("rm", "-rf", tmp);
inN8n("n8n", "export:workflow", "--all", "--separate", "--pretty", `--output=${tmp}/`);
const exported = inN8n("sh", "-c", `ls ${tmp}`).trim().split("\n").filter(Boolean);

let written = 0;
for (const file of exported) {
  const workflow = JSON.parse(inN8n("cat", `${tmp}/${file}`));
  const target = FILES[workflow.id];
  if (!target) continue;
  for (const key of DROP_KEYS) delete workflow[key];
  // Runtime state (e.g. the schedule trigger's recurrence bookkeeping) is not source.
  delete workflow.staticData;
  delete workflow.versionMetadata;
  if (workflow.meta) delete workflow.meta.instanceId;
  for (const key of ["meta", "sourceWorkflowId", "nodeGroups"]) {
    const value = workflow[key];
    const empty =
      value === null ||
      value === undefined ||
      (Array.isArray(value) && value.length === 0) ||
      (typeof value === "object" && Object.keys(value).length === 0);
    if (empty) delete workflow[key];
  }
  workflow.active = false; // provisioning publishes them; the flag is instance state
  workflow.pinData = {}; // pinned data could contain personal information
  writeFileSync(join(root, "n8n", "workflows", target), JSON.stringify(workflow, null, 2) + "\n");
  console.log(`✓ ${workflow.name} → n8n/workflows/${target}`);
  written++;
}
inN8n("rm", "-rf", tmp);

if (written !== Object.keys(FILES).length) {
  console.error(`✗ Expected ${Object.keys(FILES).length} LendLoop workflows, exported ${written}.`);
  process.exit(1);
}
execFileSync(process.execPath, [join(root, "scripts", "check-n8n-workflows.mjs")], { stdio: "inherit" });
