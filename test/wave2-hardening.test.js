"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const organonCore = require("../addon/content/organon-core.js");
const bpCore = require("../addon/content/blueprint-core.js");
const zCore = require("../addon/content/zotero-organon-core.js");
const organonAdapter = require("../addon/content/zotero-organon.js");
const manifest = require("../addon/manifest.json");

const PUBLIC_REPOS_DIR = path.resolve(__dirname, "../..");

function loadBootstrapHarness({ loadSubScriptImpl, reason = 1 }) {
  const src = fs.readFileSync(path.join(__dirname, "../addon/bootstrap.js"), "utf8");
  let destructCount = 0;
  const ctx = {
    ADDON_UPGRADE: 6,
    ADDON_INSTALL: 5,
    ADDON_DOWNGRADE: 7,
    APP_SHUTDOWN: 2,
    Zotero: {
      initializationPromise: Promise.resolve(),
      logError() {},
    },
    Services: {
      obs: { notifyObservers() {} },
      io: { newURI: (u) => ({ spec: u }) },
      scriptloader: { loadSubScript: loadSubScriptImpl },
    },
    Components: {
      classes: {
        "@mozilla.org/addons/addon-manager-startup;1": {
          getService() {
            return {
              registerChrome() {
                return {
                  destruct() {
                    destructCount++;
                  },
                };
              },
            };
          },
        },
      },
      interfaces: { amIAddonManagerStartup: {} },
    },
  };
  vm.runInNewContext(src, ctx);
  return {
    run: () => ctx.startup({ id: "zotero-atelier-organon@asstrole", version: "1.1.0", rootURI: "jar:file:///ao.xpi!/" }, reason),
    getDestructCount: () => destructCount,
  };
}

test("W2-FA-60: DEFAULT_VERSION matches addon/manifest.json (1.1.0)", () => {
  assert.equal(organonAdapter.DEFAULT_VERSION, "1.1.11");
  assert.equal(organonAdapter.DEFAULT_VERSION, manifest.version);
});

test("W2-ZP-08: organon-window.css .zao-demo-chip uses theme CSS variables with Light Mode parity", () => {
  const css = fs.readFileSync(path.join(__dirname, "../addon/content/organon-window.css"), "utf8");
  const chipMatch = /\.zao-demo-chip\s*\{([^}]*)\}/.exec(css);
  assert.ok(chipMatch, ".zao-demo-chip selector must exist");
  assert.doesNotMatch(chipMatch[1], /rgba\(\s*15\s*,\s*23\s*,\s*42/, ".zao-demo-chip must not hardcode dark rgba(15,23,42,...) background");
  assert.match(chipMatch[1], /var\(--zao-demo-chip-bg\)/);
  assert.match(css, /\.zao-root\[data-theme="light"\][\s\S]*?--zao-demo-chip-bg:/);
  assert.match(css, /@media\s*\(prefers-color-scheme:\s*light\)[\s\S]*?--zao-demo-chip-bg:/);
});

test("W2-FA-69: bootstrap.js loadFresh retries ONLY on URI errors and destructs chromeHandle on error", async () => {
  let calls = 0;
  const h = loadBootstrapHarness({
    loadSubScriptImpl() {
      calls++;
      throw new ReferenceError("init fail");
    },
  });
  await assert.rejects(() => h.run(), ReferenceError);
  assert.equal(calls, 1);
  assert.equal(h.getDestructCount(), 1);
});

test("W2-FA-14, W2-FA-42, W2-FA-64: Windows PATH/env, cli-custom safe allowlist, and Flatpak --env-fd=0 secret delivery", () => {
  // 1. Windows PATH uses ';' and preserves C:\ drive letters
  const winPath = organonAdapter.buildDynamicPathEnv({
    isWin: true,
    basePath: "C:\\Windows\\System32;C:\\Program Files\\nodejs",
    homeDir: "C:\\Users\\Scholar",
    appData: "C:\\Users\\Scholar\\AppData\\Roaming",
    localAppData: "C:\\Users\\Scholar\\AppData\\Local",
  });
  assert.ok(winPath.includes("C:\\Windows\\System32"), "Must not corrupt C:\\ on colons");
  assert.ok(winPath.includes("C:\\Users\\Scholar\\.gemini\\bin"));
  assert.ok(winPath.includes("C:\\Users\\Scholar\\AppData\\Roaming\\npm"));
  assert.ok(winPath.split(";").length >= 5);

  // 2. Windows runtime env vars copied; cli-custom strips host secrets!
  const parentEnv = {
    HOME: "/tmp/mock-scholar-home",
    USER: "scholar",
    LANG: "en_US.UTF-8",
    TERM: "xterm-256color",
    APPDATA: "C:\\Users\\Scholar\\AppData\\Roaming",
    LOCALAPPDATA: "C:\\Users\\Scholar\\AppData\\Local",
    USERPROFILE: "C:\\Users\\Scholar",
    SYSTEMROOT: "C:\\Windows",
    COMSPEC: "C:\\Windows\\System32\\cmd.exe",
    PATHEXT: ".COM;.EXE;.BAT;.CMD",
    TEMP: "C:\\Temp",
    TMP: "C:\\Temp",
    ANTHROPIC_API_KEY: "sk-ant-host-secret",
    OPENAI_API_KEY: "sk-openai-host-secret",
    GEMINI_API_KEY: "AIzaHostSecret",
    AWS_SECRET_ACCESS_KEY: "aws-secret",
    GITHUB_TOKEN: "ghp_secret",
  };
  const customEnv = organonAdapter.buildAugmentedEnvPure({
    isWin: true,
    providerId: "cli-custom",
    pathValue: winPath,
    getEnv: (k) => parentEnv[k] || "",
    envPatch: { CUSTOM_SAFE_FLAG: "1" },
  });
  assert.equal(customEnv.APPDATA, parentEnv.APPDATA);
  assert.equal(customEnv.SYSTEMROOT, parentEnv.SYSTEMROOT);
  assert.equal(customEnv.PATHEXT, parentEnv.PATHEXT);
  assert.equal(customEnv.CUSTOM_SAFE_FLAG, "1");
  assert.equal(customEnv.ANTHROPIC_API_KEY, undefined, "cli-custom must not inherit ANTHROPIC_API_KEY");
  assert.equal(customEnv.OPENAI_API_KEY, undefined, "cli-custom must not inherit OPENAI_API_KEY");
  assert.equal(customEnv.GEMINI_API_KEY, undefined, "cli-custom must not inherit GEMINI_API_KEY");
  assert.equal(customEnv.AWS_SECRET_ACCESS_KEY, undefined, "cli-custom must not inherit AWS_SECRET_ACCESS_KEY");
  assert.equal(customEnv.GITHUB_TOKEN, undefined, "cli-custom must not inherit GITHUB_TOKEN");

  // 3. Flatpak --env-fd=0 keeps GEMINI_API_KEY out of argv and encodes NUL-delimited stdin payload
  const spawnSpec = organonCore.buildCliSpawnSpec({
    providerId: "cli-gemini",
    binaryPath: "gemini",
    model: "gemini-2.5-flash",
    mode: "plan",
    prompt: "Summarize findings.",
    useFlatpakHost: true,
    apiKey: "AIzaSecretUnitTestKey999",
  });
  const prepared = organonAdapter.prepareFlatpakSubprocessSpec(spawnSpec);
  assert.equal(prepared.bin, "flatpak-spawn");
  assert.equal(prepared.useStdinPipe, true);
  assert.ok(prepared.args.includes("--env-fd=0"), "flatpak-spawn must pass --env-fd=0");
  assert.ok(prepared.args.indexOf("--env-fd=0") < prepared.args.indexOf("env"), "--env-fd=0 must precede env command");
  assert.equal(
    prepared.args.some((a) => String(a).includes("AIzaSecretUnitTestKey999")),
    false,
    "Secret API key must NEVER appear in flatpak-spawn argv"
  );
  assert.equal(prepared.envFdStdinPayload, "GEMINI_API_KEY=AIzaSecretUnitTestKey999\0");
});

test("W2-FA-42 & W2-FA-44: read-only guards, cross-library collection check, subprocess kill and #zao-pane-style cleanup on shutdown", async () => {
  const src = fs.readFileSync(path.join(__dirname, "../addon/content/zotero-organon.js"), "utf8");
  const savedNotes = [];
  let styleRemoved = false;
  let roItemSaved = 0;
  let rwItemSaved = 0;

  function MockItem(type) {
    this.type = type;
    this.tags = [];
    this.cols = [];
  }
  MockItem.prototype.setNote = function (h) { this.html = h; };
  MockItem.prototype.addTag = function (t) { this.tags.push(t); };
  MockItem.prototype.addToCollection = function (c) { this.cols.push(c); };
  MockItem.prototype.saveTx = async function () { savedNotes.push(this); };

  const roItem = {
    id: 101,
    libraryID: 2,
    hasTag: () => false,
    addTag() { roItemSaved++; },
    async saveTx() { roItemSaved++; },
  };
  const rwItem = {
    id: 102,
    libraryID: 1,
    hasTag: () => false,
    addTag() {},
    async saveTx() { rwItemSaved++; },
  };

  const fakeWin = {
    document: {
      getElementById: (id) => (id === "zao-pane-style" ? { remove() { styleRemoved = true; } } : null),
    },
    MozXULElement: { insertFTLIfNeeded() {} },
  };

  const zotero = {
    isWin: false,
    Item: MockItem,
    Prefs: { get: () => undefined, set() {} },
    Libraries: {
      userLibraryID: 1,
      get(id) {
        if (id === 2) return { libraryID: 2, editable: false, libraryType: "group" };
        return { libraryID: 1, editable: true, libraryType: "user" };
      },
    },
    Items: {
      getAsync: async (id) => (id === 101 ? roItem : id === 102 ? rwItem : null),
    },
    Collections: {
      // Cross-library collection belonging to library 2 (different from note.libraryID = 1)
      getAsync: async (id) => (id === 500 ? { id: 500, libraryID: 2 } : { id: 501, libraryID: 1 }),
    },
    getMainWindows: () => [fakeWin],
    getMainWindow: () => fakeWin,
    logError() {},
  };

  let killedProcs = 0;
  let resolveHangProc = null;
  const hangingProc = {
    stdout: { readString: () => new Promise((r) => { resolveHangProc = () => r(""); }) },
    stderr: { readString: async () => "" },
    wait: () => new Promise((r) => {
      const orig = resolveHangProc;
      resolveHangProc = () => {
        if (orig) orig();
        r({ exitCode: 1 });
      };
    }),
    kill() {
      killedProcs++;
      if (resolveHangProc) resolveHangProc();
    },
  };

  const ctx = {
    Zotero: zotero,
    Services: {},
    Components: { classes: {}, interfaces: {} },
    ChromeUtils: {
      importESModule() {
        return {
          Subprocess: {
            pathSearch: async (b) => "/usr/bin/" + b,
            call: async () => hangingProc,
          },
        };
      },
    },
    OrganonCore: organonCore,
    OrganonBlueprintCore: bpCore,
    ZoteroOrganonCore: zCore,
    rootURI: "chrome://atelier-organon/",
    addonID: "zotero-atelier-organon@asstrole",
    addonVersion: "1.1.0",
    console,
    Promise,
    Map,
    Set,
  };
  vm.runInNewContext(src, ctx);

  // Start an in-flight CLI subprocess (loadAgyUsage) so we verify onShutdown() kills it
  const inFlight = zotero.AtelierOrganon.loadAgyUsage();
  await new Promise((r) => setTimeout(r, 10));

  // 1. Read-only group falls back to personal library as standalone note and refuses cross-library collection
  const noteRes = await zotero.AtelierOrganon.saveOutputAsZoteroNote({
    markdown: "Synthesis finding.",
    items: [{ itemID: 101, libraryID: 2, title: "RO Group Paper" }],
    collectionID: 500, // belongs to library 2!
  });
  assert.equal(noteRes.ok, true);
  assert.equal(noteRes.fellBackToPersonal, true);
  assert.equal(savedNotes[0].libraryID, 1);
  assert.equal(savedNotes[0].parentID, undefined, "Must not attach parentID across libraries");
  assert.deepEqual(savedNotes[0].cols, [], "Must not attach collection from another library");

  // Same-library collection IS attached
  await zotero.AtelierOrganon.saveOutputAsZoteroNote({
    markdown: "Standalone synthesis.",
    items: [],
    collectionID: 501,
  });
  assert.deepEqual(savedNotes[1].cols, [501]);

  // 2. applyTagsToItems skips read-only group items
  const tagRes = await zotero.AtelierOrganon.applyTagsToItems([101, 102], ["epistemology"]);
  assert.equal(tagRes.updatedItems, 1);
  assert.equal(tagRes.skippedReadOnly, 1);
  assert.equal(roItemSaved, 0);
  assert.equal(rwItemSaved, 1);

  // 3. onShutdown kills active subprocess AND removes #zao-pane-style
  await zotero.AtelierOrganon.hooks.onShutdown();
  await inFlight;
  assert.equal(killedProcs, 1, "onShutdown must kill active Subprocess handles");
  assert.equal(styleRemoved, true, "onShutdown must remove #zao-pane-style");
});

test("W2-ZP-05 MULTI-ORDER PERMUTATION: Organon -> Triage -> Constellation -> Sentinel -> Note-Taker -> Provenance (and scrambled orders) preserve subscribe/onChange and ALL capabilities", () => {
  function loadOptionalSibling(relPath) {
    const full = path.join(PUBLIC_REPOS_DIR, relPath);
    return fs.existsSync(full) ? require(full) : null;
  }
  const fallbackBootstrap = (host) => organonAdapter.ensureResearcherSuiteRegistry(host, "ResearcherSuiteRegistry");
  const sentinelMod = loadOptionalSibling("zotero-library-sentinel/addon/content/zotero-sentinel.js");
  const notetakerMod = loadOptionalSibling("zotero-taxonomy-notetaker/addon/content/taxonomy-notetaker.js");
  const triageCCMod = loadOptionalSibling("zotero-taxonomy-triage/addon/content/command-center-core.js");
  const constellationHarvMod = loadOptionalSibling("zotero-taxonomy-constellation/addon/content/zotero-harvester.js");
  const provenanceMod = loadOptionalSibling("zotero-citation-provenance/addon/content/zotero-provenance.js");

  const capAuditLibrary = () => "sentinel-audit";
  const capOpenWindow = () => "sentinel-win";
  const capGetPalette = () => ({ slots: 9 });
  const capChronicleReport = () => ({ level: "L2" });
  const capGetEgoNeighbors = (key) => [{ key, rel: "co-coded" }];
  const capFocusPaper = (key) => "focused:" + key;
  const capAuditNoteItem = () => ({ score: 100 });
  const capIntegrityStatus = () => "pass";
  const capRunQuery = () => "organon-reply";

  const plugins = {
    organon: {
      bootstrap: (host) => organonAdapter.ensureResearcherSuiteRegistry(host, "ResearcherSuiteRegistry"),
      descriptor: { id: "zotero-atelier-organon", name: "Atelier Organon", layer: 5, version: "1.1.0", runQuery: capRunQuery, openWindow: capOpenWindow },
    },
    triage: {
      bootstrap: (host) =>
        triageCCMod ? triageCCMod.createSuiteRegistryAdapter(host, "ResearcherSuiteRegistry") : fallbackBootstrap(host),
      descriptor: { id: "zotero-taxonomy-triage", name: "Taxonomy Triage", layer: 2, version: "1.32.0", getChronicleLevelReport: capChronicleReport, assetFolders: ["_Triage"] },
    },
    constellation: {
      bootstrap: (host) =>
        constellationHarvMod ? constellationHarvMod.ensureResearcherSuiteRegistry(host, "ResearcherSuiteRegistry") : fallbackBootstrap(host),
      descriptor: { id: "zotero-taxonomy-constellation", name: "Taxonomy Constellation", layer: 3, version: "1.6.0", getEgoNeighbors: capGetEgoNeighbors, focusPaper: capFocusPaper },
    },
    sentinel: {
      bootstrap: (host) =>
        sentinelMod ? sentinelMod.ensureResearcherSuiteRegistry(host, "ResearcherSuiteRegistry") : fallbackBootstrap(host),
      descriptor: { id: "zotero-library-sentinel", name: "Library Sentinel", layer: 0, version: "1.3.0", auditLibrary: capAuditLibrary, openWindow: capOpenWindow },
    },
    notetaker: {
      bootstrap: (host) =>
        notetakerMod ? notetakerMod.ensureZoteroSuiteRegistry(host, "ResearcherSuiteRegistry") : fallbackBootstrap(host),
      descriptor: { id: "zotero-taxonomy-notetaker", name: "Taxonomy Note-Taker", layer: 1, version: "1.16.0", getPalette: capGetPalette },
    },
    provenance: {
      bootstrap: (host) =>
        provenanceMod ? provenanceMod.ensureResearcherSuiteRegistry(host, "ResearcherSuiteRegistry") : fallbackBootstrap(host),
      descriptor: { id: "zotero-citation-provenance", name: "Citation Provenance Auditor", layer: 4, version: "1.1.0", auditNoteItem: capAuditNoteItem, getItemIntegrityStatus: capIntegrityStatus, getAssetFolders: () => ["Provenance Reports"] },
    },
  };

  const orders = [
    // Real Gecko alphabetical order (zotero-atelier-organon loads FIRST!)
    ["organon", "triage", "constellation", "sentinel", "notetaker", "provenance"],
    // Reverse order
    ["provenance", "notetaker", "sentinel", "constellation", "triage", "organon"],
    // Sentinel first
    ["sentinel", "provenance", "notetaker", "organon", "constellation", "triage"],
    // Note-Taker first
    ["notetaker", "organon", "triage", "constellation", "sentinel", "provenance"],
    // Constellation first
    ["constellation", "sentinel", "organon", "notetaker", "provenance", "triage"],
    // Triage first
    ["triage", "organon", "sentinel", "constellation", "provenance", "notetaker"],
  ];

  for (const order of orders) {
    const label = order.join(" -> ");
    const host = {};
    const events = [];
    let unsub = null;

    for (let i = 0; i < order.length; i++) {
      const k = order[i];
      const reg = plugins[k].bootstrap(host);
      assert.equal(typeof reg.subscribe, "function", `${label}: subscribe missing after ${k}`);
      assert.equal(typeof reg.onChange, "function", `${label}: onChange missing after ${k}`);
      assert.equal(typeof reg.registerAssetFolder, "function", `${label}: registerAssetFolder missing after ${k}`);
      assert.equal(typeof reg.listAssetFolders, "function", `${label}: listAssetFolders missing after ${k}`);
      assert.equal(typeof reg.getEgoNeighbors, "function", `${label}: getEgoNeighbors missing after ${k}`);
      assert.equal(typeof reg.focusPaper, "function", `${label}: focusPaper missing after ${k}`);
      if (i === 0) {
        unsub = reg.onChange((ev, detail) => events.push([ev, detail && detail.id]));
      }
      reg.registerPlugin(plugins[k].descriptor);
    }

    const reg = host.ResearcherSuiteRegistry;
    assert.equal(reg.listPlugins().length, 6, `${label}: all 6 plugins must be registered`);
    assert.equal(events.filter(([ev]) => ev === "register").length, 6, `${label}: all 6 register events must fire`);

    // Every plugin's extra capabilities MUST survive intact!
    assert.equal(reg.getPlugin("zotero-atelier-organon").runQuery, capRunQuery, `${label}: organon.runQuery lost`);
    assert.equal(reg.getPlugin("zotero-taxonomy-triage").getChronicleLevelReport, capChronicleReport, `${label}: triage.getChronicleLevelReport lost`);
    assert.equal(reg.getPlugin("zotero-taxonomy-constellation").getEgoNeighbors, capGetEgoNeighbors, `${label}: constellation.getEgoNeighbors lost`);
    assert.equal(reg.getPlugin("zotero-library-sentinel").auditLibrary, capAuditLibrary, `${label}: sentinel.auditLibrary lost`);
    assert.equal(reg.getPlugin("zotero-library-sentinel").openWindow, capOpenWindow, `${label}: sentinel.openWindow lost`);
    assert.equal(reg.getPlugin("zotero-taxonomy-notetaker").getPalette, capGetPalette, `${label}: notetaker.getPalette lost`);
    assert.equal(reg.getPlugin("zotero-citation-provenance").auditNoteItem, capAuditNoteItem, `${label}: provenance.auditNoteItem lost`);
    assert.equal(reg.getPlugin("zotero-citation-provenance").getItemIntegrityStatus, capIntegrityStatus, `${label}: provenance.getItemIntegrityStatus lost`);

    // Delegated suite methods work cleanly
    assert.deepEqual(reg.getEgoNeighbors("ITEM1"), [{ key: "ITEM1", rel: "co-coded" }], `${label}: getEgoNeighbors delegation failed`);
    assert.equal(reg.focusPaper("ITEM1"), "focused:ITEM1", `${label}: focusPaper delegation failed`);
    reg.registerAssetFolder("_Shared_Assets", { category: "export" });
    const folders = reg.listAssetFolders().map((f) => f.path);
    assert.ok(folders.includes("_Shared_Assets"), `${label}: registerAssetFolder missing`);
    assert.ok(folders.includes("_Triage"), `${label}: plugin assetFolders missing`);
    assert.ok(folders.includes("Provenance Reports"), `${label}: plugin getAssetFolders() missing`);

    if (typeof unsub === "function") unsub();
  }
});
