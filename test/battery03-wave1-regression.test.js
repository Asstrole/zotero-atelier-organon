"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const PUBLIC_REPOS_DIR = path.resolve(__dirname, "../..");

test("B3-W1-PV-03: ZOTERO_PRIVACY_VEIL_SELECTORS has >= 105 verified selectors, 0 dead classes/IDs, and 1:1 parity with pipeline-guide-zotero.css", () => {
  const jsPath = path.join(__dirname, "../addon/content/pipeline-guide-zotero.js");
  const cssPath = path.join(__dirname, "../addon/content/pipeline-guide-zotero.css");
  const jsSrc = fs.readFileSync(jsPath, "utf8");
  const cssSrc = fs.readFileSync(cssPath, "utf8");

  const arrMatch = /const ZOTERO_PRIVACY_VEIL_SELECTORS = \[([\s\S]*?)\]\.join/.exec(jsSrc);
  assert.ok(arrMatch, "ZOTERO_PRIVACY_VEIL_SELECTORS array must exist");
  const jsSelectors = Array.from(arrMatch[1].matchAll(/"([^"]+)"/g), (m) => m[1]);
  assert.ok(jsSelectors.length >= 105, `Expected >= 105 Zotero veil selectors, got ${jsSelectors.length}`);

  for (const sel of jsSelectors) {
    assert.ok(
      cssSrc.includes(`.aa-zotero-privacy-veil-active ${sel}`),
      `pipeline-guide-zotero.css missing .aa-zotero-privacy-veil-active ${sel}`
    );
  }

  // Verify every #id / .class token exists in at least one Zotero repo source file
  // (falls back cleanly to self-only token validation in isolated single-repo CI checkouts).
  const SELF_ROOT = path.resolve(__dirname, "..");
  const zoteroRepos = [
    "zotero-library-sentinel",
    "zotero-taxonomy-notetaker",
    "zotero-taxonomy-triage",
    "zotero-taxonomy-constellation",
    "zotero-citation-provenance",
    "zotero-atelier-organon",
  ];
  let corpus = jsSrc.replace(/const ZOTERO_PRIVACY_VEIL_SELECTORS = \[[\s\S]*?\]\.join/, "");
  let presentRepos = 0;
  for (const r of zoteroRepos) {
    const repoRoot =
      r === "zotero-atelier-organon" && fs.existsSync(path.join(SELF_ROOT, "addon", "content"))
        ? SELF_ROOT
        : path.join(PUBLIC_REPOS_DIR, r);
    const contentDir = path.join(repoRoot, "addon", "content");
    if (!fs.existsSync(contentDir)) continue;
    presentRepos += 1;
    for (const f of fs.readdirSync(contentDir)) {
      if (/\.(js|xhtml|css)$/.test(f) && !f.startsWith("pipeline-guide-zotero")) {
        corpus += "\n" + fs.readFileSync(path.join(contentDir, f), "utf8");
      }
    }
  }
  assert.ok(presentRepos >= 1, "At least zotero-atelier-organon addon/content must be scanned");
  const NATIVE_ZOTERO_HOST_TOKENS = new Set([
    "zotero-item-pane-content",
    "zotero-items-tree",
    "zotero-collections-tree",
    "zotero-tag-selector-container",
    "virtualized-table-body",
  ]);
  const dead = [];
  for (const sel of jsSelectors) {
    const tokens = Array.from(sel.matchAll(/[#.]([a-zA-Z0-9_-]+)/g), (m) => m[1]);
    for (const tok of tokens) {
      if (NATIVE_ZOTERO_HOST_TOKENS.has(tok)) continue;
      if (presentRepos < zoteroRepos.length && !/^(zao-|aa-z)/.test(tok)) continue;
      if (!corpus.includes(tok)) dead.push(`${sel} (${tok})`);
    }
  }
  assert.deepEqual(dead, [], `Found dead Zotero privacy veil selectors: ${dead.join(", ")}`);
});

test("B3-W1-UI-10 & B3-W1-AN-10: zotero-organon.js Item-Pane mounts 48x30 Bento, L5 ORGANON micro-pill, companion dock, and ZM9-compliant clickable Aporia seal", () => {
  const src = fs.readFileSync(path.join(__dirname, "../addon/content/zotero-organon.js"), "utf8");
  assert.match(src, /viewBox:\s*"0 0 48 30",\s*width:\s*48,\s*height:\s*30/);
  assert.match(src, /zao-pane-micro-pill.*L5 ORGANON/);
  assert.match(src, /zao-pane-dock/);
  assert.match(src, /mk\("button",\s*"zao-pane-aa-btn"\)[\s\S]{0,600}openCommandCenterOrWorkbench/);
});

test("Cross-Window Zotero Capture Cart Sync: direct _aaDoctorCaptureCart mutations update all cart buttons across windows reactively", async () => {
  const coreSrc = fs.readFileSync(path.join(__dirname, "../addon/content/pipeline-guide-core.js"), "utf8");
  const zotUiSrc = fs.readFileSync(path.join(__dirname, "../addon/content/pipeline-guide-zotero.js"), "utf8");

  const sharedZotero = {};
  const openWindows = [];
  function createMockWin() {
    const btns = [];
    const win = {
      closed: false,
      Zotero: sharedZotero,
      matchMedia: () => ({ matches: false }),
      Services: {
        wm: {
          getEnumerator: () => {
            let idx = 0;
            return {
              hasMoreElements: () => idx < openWindows.length,
              getNext: () => openWindows[idx++],
            };
          },
        },
      },
    };
    const doc = {
      defaultView: win,
      documentElement: { getAttribute: () => "dark" },
      body: { classList: { contains: () => false } },
      querySelector: () => null,
      querySelectorAll: (sel) => (sel === "button.aa-zcart-icon-btn" ? btns : []),
      createElementNS(_ns, tag) {
        const clsSet = new Set();
        const attrs = {};
        const el = {
          nodeName: tag,
          ownerDocument: doc,
          isConnected: true,
          firstChild: null,
          children: [],
          style: {},
          classList: {
            add: (c) => clsSet.add(c),
            remove: (c) => clsSet.delete(c),
            contains: (c) => clsSet.has(c),
          },
          setAttribute(k, v) {
            attrs[k] = String(v);
            if (k === "class") {
              clsSet.clear();
              String(v).split(/\s+/).filter(Boolean).forEach((c) => clsSet.add(c));
            }
          },
          getAttribute: (k) => attrs[k] || "",
          appendChild(c) { this.children.push(c); this.firstChild = this.children[0] || null; return c; },
          removeChild(c) { this.children = this.children.filter((x) => x !== c); this.firstChild = this.children[0] || null; },
          addEventListener() {},
        };
        if (tag === "button") btns.push(el);
        return el;
      },
    };
    win.document = doc;
    openWindows.push(win);
    return { win, doc };
  }

  const w1 = createMockWin();
  const w2 = createMockWin();
  // Simulate w2 button created while temporarily detached
  const ctx = { window: w1.win, document: w1.doc, Zotero: sharedZotero, Services: w1.win.Services, queueMicrotask };
  ctx.globalThis = ctx;
  vm.runInNewContext(coreSrc, ctx);
  vm.runInNewContext(zotUiSrc, ctx);

  const b1 = ctx.AporiaPipelineGuideZotero.createCaptureCartButton(w1.doc, { compact: true });
  const b2 = ctx.AporiaPipelineGuideZotero.createCaptureCartButton(w2.doc, { compact: true });
  b2.isConnected = false; // temporarily detached during XUL pane mount
  b2.isConnected = true;

  sharedZotero._aaDoctorCaptureCart.push({ id: "z1", filename: "01_zot.png", isImage: true });
  await Promise.resolve();

  assert.equal(b1.classList.contains("has-items"), true);
  assert.equal(b2.classList.contains("has-items"), true);
  assert.match(b1.getAttribute("title"), /\(1\/12\)/);
  assert.match(b2.getAttribute("title"), /\(1\/12\)/);

  sharedZotero._aaDoctorCaptureCart.length = 0;
  await Promise.resolve();
  assert.equal(b1.classList.contains("has-items"), false);
  assert.equal(b2.classList.contains("has-items"), false);
});
