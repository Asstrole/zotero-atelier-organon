"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const oCore = require("../addon/content/organon-core.js");
const bpCore = require("../addon/content/blueprint-core.js");

test("shared organon-core exposes Gemini 3.5+, Helium, Neon, and 19 AGY CLI models", () => {
  assert.equal(oCore.PROVIDERS.gemini.defaultModel, "gemini-3.5-flash-lite");
  assert.ok(oCore.PROVIDERS.gemini.models.includes("gemini-3.5-flash-lite"));
  assert.ok(oCore.PROVIDERS.gemini.models.includes("gemini-helium"));
  assert.ok(oCore.PROVIDERS.gemini.models.includes("gemini-4-neon"));
  assert.equal(oCore.migrateDeprecatedModelSlug("gemini-2.5-flash"), "gemini-3.5-flash-lite");
  assert.equal(oCore.PROVIDERS["cli-agy"].models.length, 19);
  assert.ok(oCore.PROVIDERS["cli-agy"].models.includes("gemini-helium-medium"));
  assert.ok(oCore.PROVIDERS["cli-agy"].models.includes("gemini-4-neon-high"));
});

test("shared organon-core auto-tier routing and 2-phase prompt builders work", () => {
  const settings = {
    defaultProvider: "gemini",
    defaultModel: "gemini-3.5-flash-lite",
    fastProvider: "gemini",
    fastModel: "gemini-3.5-flash-lite",
    frontierProvider: "anthropic",
    frontierModel: "claude-sonnet-5-5",
  };
  const fastRes = oCore.resolveExecutionTarget({
    tier: "auto",
    settings,
    prompt: "Define aporia",
    hasZoteroContext: true,
    objectiveCount: 12,
  });
  assert.equal(fastRes.resolvedTier, "fast");
  assert.equal(fastRes.providerId, "gemini");

  const frontierRes = oCore.resolveExecutionTarget({
    tier: "auto",
    settings,
    prompt: "Synthesize and compare these two qualitative papers against my methodology",
    hasZoteroContext: true,
    objectiveCount: 3,
  });
  assert.equal(frontierRes.resolvedTier, "frontier");
  assert.equal(frontierRes.providerId, "anthropic");

  const planPrompt = oCore.buildOrchestratorPlanPrompt({ prompt: "Compare A and B", mode: "plan" });
  assert.match(planPrompt, /Frontier Architect Plan/);
  const execPrompt = oCore.buildOrchestratorExecutePrompt({ prompt: "Compare A and B", planText: "1. Build matrix" });
  assert.match(execPrompt, /1\. Build matrix/);
});

test("shared blueprint-core exports and re-imports ao-blueprint-pack-v1 packs", () => {
  const bp = bpCore.createEmptyBlueprint({ cmd: "/zotero-test", title: "Zotero Test" });
  const pack = bpCore.exportBlueprintPack([bp], { name: "Test Pack" });
  assert.equal(pack.schema, "ao-blueprint-pack-v1");
  const imported = bpCore.importBlueprintPack(JSON.stringify(pack));
  assert.equal(imported.ok, true);
  assert.equal(imported.blueprints.length, 1);
  assert.equal(imported.blueprints[0].cmd, "/zotero-test");

  // W1-SK-14 wrong-file guards
  assert.equal(bpCore.importBlueprintPack("PK\u0003\u0004binaryzip").ok, false);
  assert.match(bpCore.importBlueprintPack("PK\u0003\u0004binaryzip").error, /ZIP archive/i);
  assert.equal(bpCore.importBlueprintPack("%PDF-1.7\n...").ok, false);
  assert.match(bpCore.importBlueprintPack("%PDF-1.7\n...").error, /PDF document/i);
  assert.equal(bpCore.importBlueprintPack("<!-- AA_CHRONICLE_START -->").ok, false);
  assert.match(bpCore.importBlueprintPack("<!-- AA_CHRONICLE_START -->").error, /Study Chronicle/i);
});

test("shared organon-core Suite Doctor scrubs secrets/paths/IDs, routes 16 repos, and diagnoses Zotero offline faults", () => {
  assert.equal(oCore.SUITE_REPO_CATALOG.length, 18);
  assert.equal(oCore.resolveSuiteRepoForPlugin("zotero-library-sentinel@asstrole", "zotero").repo, "zotero-library-sentinel");
  assert.equal(oCore.resolveSuiteRepoForPlugin("qualitative-studio-workspace", "obsidian").repo, "obsidian-qualitative-studio");

  const fakeAtomic = ["", "var", "home", "researcher", "SampleVault", "note.md"].join("/");
  const fakeDrive = ["N:", "SampleVault", "PrivateFolder", "draft.md"].join("\\");
  const scrubbed = oCore.scrubDiagnosticText(
    `gsk_fakeGroqSecretKey0123456789abcd ${fakeAtomic} ${fakeDrive} zotero://select/groups/7654321/items/ABCD1234 [p. 4 | @caelli2003]`
  );
  assert.equal(scrubbed.text.includes("gsk_"), false);
  assert.equal(scrubbed.text.includes("researcher"), false);
  assert.equal(scrubbed.text.includes("PrivateFolder"), false);
  assert.equal(scrubbed.text.includes("7654321"), false);
  assert.equal(scrubbed.text.includes("@caelli2003"), true);

  const zDiag = oCore.runOfflineSuiteDoctor(
    {
      platform: "zotero",
      hostVersion: "10.0",
      sourcePluginId: "zotero-atelier-organon@asstrole",
      sourcePluginName: "Atelier Organon (Zotero)",
      liveSync: { localPort: 23119, localApiEnabled: true, zoteroLocalOnline: true, writeBridgeOnline: false, pendingCount: 0 },
    },
    "Why is write bridge offline?"
  );
  assert.ok(zDiag.suggestedActions.some((a) => a.action === "open-command-center"));

  // B2-W3-RG-02: extractDoctorActions & stripDoctorActionBlocks parity across organon-suite-action / json / bare fences
  const sampleMd = [
    "Enable the local endpoint:",
    "```json",
    '{"action":"enable-zotero-local-api","label":"Enable Local API","pluginId":"zotero-taxonomy-triage@asstrole"}',
    "```",
    "```",
    '{"action":"open-command-center","label":"Open Command Center","pluginId":"zotero-taxonomy-triage@asstrole","tab":"cockpit"}',
    "```",
    "Example payload:",
    "```json",
    '{"port":23119}',
    "```",
  ].join("\n");
  const acts = oCore.extractDoctorActions(sampleMd);
  assert.equal(acts.length, 2);
  assert.equal(acts[0].action, "enable-zotero-local-api");
  assert.equal(acts[1].action, "open-command-center");
  const cleaned = oCore.stripDoctorActionBlocks(sampleMd);
  assert.equal(cleaned.includes("enable-zotero-local-api"), false);
  assert.equal(cleaned.includes("open-command-center"), false);
  assert.ok(cleaned.includes('{"port":23119}'));

  // 41-component & workspace mode routing parity (Strictly in-suite L0 -> L5 modules; excludes out-of-suite Context Cockpit)
  const pipeCore = require("../addon/content/pipeline-guide-core.js");
  assert.equal(pipeCore.SUITE_COMPONENT_VISUAL_CATALOG.length, 41);
  assert.equal(pipeCore.SUITE_COMPONENT_VISUAL_CATALOG.some((c) => c.id === "context-cockpit"), false);
  assert.equal(pipeCore.resolveComponentVisualSpec("obsidian-living-frontier", "dark").repo, "obsidian-taxonomy-zotero-sync");
  assert.equal(pipeCore.resolveComponentVisualSpec("zotero-living-frontier", "dark").repo, "zotero-library-sentinel");
  assert.equal(pipeCore.resolveComponentVisualSpec("zotero-synthesis-matrix", "dark").repo, "zotero-taxonomy-constellation");
  assert.equal(pipeCore.resolveComponentVisualSpec("zotero-taxonomy-constellation", "dark").id, "zotero-taxonomy-constellation@asstrole");
  const zMatrixDraft = oCore.buildRedactedGitHubIssueDraft({
    issueType: "bug",
    sourcePluginId: "zotero-synthesis-matrix",
    summary: "Scope switch check",
    snapshot: {
      platform: "zotero",
      hostVersion: "11.0",
      osFamily: "Linux",
      installedPlugins: [{ id: "zotero-taxonomy-constellation@asstrole", name: "Taxonomy Constellation", version: "1.6.10", enabled: true }],
    },
  });
  assert.equal(zMatrixDraft.repo, "zotero-taxonomy-constellation");
  assert.match(zMatrixDraft.title, /\[Synthesis Matrix \(Zotero\)\]/);
  assert.match(zMatrixDraft.body, /v1\.6\.10/);
});
