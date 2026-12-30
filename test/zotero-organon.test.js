"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const bpCore = require("../addon/content/blueprint-core.js");
const zCore = require("../addon/content/zotero-organon-core.js");
const adapter = require("../addon/content/zotero-organon.js");

test("ZOTERO_BLUEPRINTS defines all 6 Zotero-native blueprints cleanly", () => {
  const cmds = zCore.ZOTERO_BLUEPRINTS.map((b) => b.cmd);
  assert.deepEqual(cmds, [
    "/explain-paper",
    "/compare-selected",
    "/extract-methods",
    "/draft-annotated-bib",
    "/suggest-tags",
    "/qa-with-pages",
  ]);
  const qa = zCore.ZOTERO_BLUEPRINTS.find((b) => b.cmd === "/qa-with-pages");
  assert.ok(bpCore.extractVariablesFromBlueprint(qa).includes("question"));
  const merged = zCore.mergeBlueprints([{ id: "cust-1", cmd: "/my-note", title: "My Note", blocks: [] }], bpCore);
  assert.ok(merged.some((b) => b.cmd === "/explain-paper"));
  assert.ok(merged.some((b) => b.cmd === "/my-note"));
  assert.ok(merged.some((b) => b.cmd === "/add-term"));
});

test("buildZoteroItemUris builds personal and group library URIs", () => {
  const personal = zCore.buildZoteroItemUris({
    itemKey: "abcd1234",
    attachmentKey: "pdfk9876",
    pageLabel: "14",
    annotationKey: "ann00011",
  });
  assert.equal(personal.selectUri, "zotero://select/library/items/ABCD1234");
  assert.equal(personal.pdfUri, "zotero://open-pdf/library/items/PDFK9876");
  assert.equal(personal.pageUri, "zotero://open-pdf/library/items/PDFK9876?page=14&annotation=ANN00011");

  const grp = zCore.buildZoteroItemUris({
    itemKey: "ITEM0001",
    attachmentKey: "ATT00002",
    groupID: 55123,
    pageLabel: "iv",
  });
  assert.equal(grp.libPath, "groups/55123");
  assert.equal(grp.selectUri, "zotero://select/groups/55123/items/ITEM0001");
  assert.equal(grp.pageUri, "zotero://open-pdf/groups/55123/items/ATT00002?page=iv");
});

test("stripHtmlToReadableText strips tags, scripts, and decodes entities", () => {
  const out = zCore.stripHtmlToReadableText(
    "<div><script>alert(1)</script><p>First &amp; <strong>second</strong></p><ul><li>Item &quot;A&quot;</li></ul></div>"
  );
  assert.ok(!out.includes("<script"));
  assert.ok(!out.includes("alert(1)"));
  assert.match(out, /First & second/);
  assert.match(out, /- Item "A"/);
});

test("formatZoteroItemsContext builds page-anchored quotes and respects budgets", () => {
  const res = zCore.formatZoteroItemsContext(
    [
      {
        key: "ITEM1111",
        attachmentKey: "PDF11111",
        title: "Digital Provenance Study",
        creators: "Smith, Lee",
        year: "2024",
        doi: "10.1000/xyz",
        citekey: "smith2024",
        tags: ["provenance"],
        annotations: [
          { key: "ANN1", pageLabel: "7", color: "#ffd400", text: "Provenance cues shape trust.", comment: "Key claim" },
        ],
        notes: [{ html: "<p>Reader memo about <em>trust</em>.</p>" }],
        fulltext: "[Page 1]\n" + "A".repeat(4000),
      },
    ],
    { maxCharsPerItem: 1800 }
  );
  assert.equal(res.stats.itemCount, 1);
  assert.equal(res.stats.annotationCount, 1);
  assert.equal(res.stats.noteCount, 1);
  assert.equal(res.stats.truncated, true);
  assert.match(res.text, /\[p\. 7\]\(zotero:\/\/open-pdf\/library\/items\/PDF11111\?page=7&annotation=ANN1\)/);
  assert.match(res.text, /Reader memo about trust/);
});

test("formatSuiteObjectivesContext, formatSuitePaletteContext, and resolveEffectiveApiKey", () => {
  const objText = zCore.formatSuiteObjectivesContext([
    { name: "Obj A", description: "Examine provenance cues", enabled: true },
    { name: "Old Obj", description: "Archived", archived: true },
  ]);
  assert.match(objText, /1\. Obj A/);
  assert.ok(!objText.includes("Old Obj"));

  const palText = zCore.formatSuitePaletteContext([
    { num: 1, name: "Evidence", label: "Empirical quotes", hex: "#FFD400", enabled: true },
    { num: 2, name: "Off", label: "Disabled", hex: "#000000", enabled: false },
  ]);
  assert.match(palText, /#1 Evidence/);
  assert.ok(!palText.includes("Disabled"));

  const own = zCore.resolveEffectiveApiKey("gemini", { gemini: "own-key" }, { gemini: "triage-key" });
  assert.deepEqual(own, { apiKey: "own-key", source: "organon" });
  const fb = zCore.resolveEffectiveApiKey("gemini", { gemini: "" }, { gemini: "triage-key" });
  assert.deepEqual(fb, { apiKey: "triage-key", source: "taxonomy-triage" });
  const noFb = zCore.resolveEffectiveApiKey("openrouter", { openrouter: "" }, { openrouter: "should-not-share" });
  assert.deepEqual(noFb, { apiKey: "", source: "none" });
});

test("extractSuggestedTags parses organon-tags JSON and deduplicates", () => {
  const md = [
    "Here are proposed tags:",
    "```organon-tags",
    '["#Digital-Art", "provenance", "Digital-Art", "Qualitative Methods", ""]',
    "```",
  ].join("\n");
  assert.deepEqual(zCore.extractSuggestedTags(md), ["digital-art", "provenance", "qualitative methods"]);
});

test("sanitizeHref and markdownToSafeZoteroNoteHtml prevent XSS and keep zotero:// links clickable", () => {
  assert.equal(zCore.sanitizeHref("javascript:alert(1)"), "");
  assert.equal(zCore.sanitizeHref("data:text/html,<script>alert(1)</script>"), "");
  assert.equal(zCore.sanitizeHref("zotero://open-pdf/library/items/PDFKEY12?page=4"), "zotero://open-pdf/library/items/PDFKEY12?page=4");
  assert.equal(zCore.sanitizeHref("https://example.org/paper"), "https://example.org/paper");

  const html = zCore.markdownToSafeZoteroNoteHtml(
    [
      "## Summary",
      'Raw <script>alert("x")</script> stays escaped.',
      "See [p. 4](zotero://open-pdf/library/items/PDFKEY12?page=4) and [bad](javascript:alert(2)).",
      "| Col | Val |",
      "| --- | --- |",
      "| A | **B** |",
    ].join("\n"),
    { title: "Test <Note>", providerId: "gemini", model: "gemini-3.5-flash-lite", timestamp: "2026-12-21", itemTitles: ["Paper One"] }
  );
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes("&lt;Note&gt;"));
  assert.ok(html.includes('<a href="zotero://open-pdf/library/items/PDFKEY12?page=4">p. 4</a>'));
  assert.ok(!html.includes("javascript:"));
  assert.ok(html.includes("<strong>B</strong>"));
  assert.ok(html.includes("<table><thead><tr><th>Col</th><th>Val</th></tr></thead>"));
});

test("zotero-organon pure helpers normalize items and build note payload", () => {
  const fakeItem = {
    id: 99,
    key: "ITEM9999",
    libraryID: 1,
    itemType: "journalArticle",
    fields: {
      title: "Authenticity Signals in Digital Markets",
      date: "2025-03-10",
      DOI: "10.1000/auth25",
      abstractNote: "An empirical study.",
      extra: "Citation Key: doe2025signals",
    },
    getField(k) { return this.fields[k] || ""; },
    getCreators() { return [{ lastName: "Doe" }, { lastName: "Roe" }]; },
    getTags() { return [{ tag: "authenticity" }]; },
    getNotes() { return [101, 102]; },
  };
  const norm = adapter.normalizeZoteroItem(fakeItem);
  assert.equal(norm.citekey, "doe2025signals");
  assert.equal(norm.year, "2025");
  assert.equal(norm.creators, "Doe, Roe");
  assert.equal(norm.noteCount, 2);
  assert.deepEqual(norm.tags, ["authenticity"]);

  const payload = adapter.buildZoteroNotePayload("Short finding.", {
    title: "Quick Explain",
    blueprintCmd: "/explain-paper",
    providerId: "gemini",
    model: "gemini-3.5-flash-lite",
  });
  assert.deepEqual(payload.tags, ["#atelier-organon", "#organon-explain-paper"]);
  assert.match(payload.html, /Atelier Organon/);
});

test("normalizeZoteroItem skips linked-URL attachments that throw on getAnnotations()", () => {
  const linkedUrlAtt = {
    id: 201,
    key: "URL20100",
    isFileAttachment: () => false,
    isPDFAttachment: () => false,
    getAnnotations() {
      throw new Error("getAnnotations() can only be called on file attachments");
    },
  };
  const pdfAtt = {
    id: 202,
    key: "PDF20200",
    isFileAttachment: () => true,
    isPDFAttachment: () => true,
    getAnnotations: () => [{ key: "ANN1", annotationText: "Quote" }],
  };
  const item = {
    id: 200,
    key: "ITEM2000",
    libraryID: 1,
    itemType: "journalArticle",
    getField: (k) => (k === "title" ? "Mixed Attachments Study" : ""),
    getCreators: () => [{ lastName: "Tester" }],
    getAttachments: () => [201, 202],
  };
  const fakeZotero = {
    Items: {
      get: (id) => (id === 201 ? linkedUrlAtt : id === 202 ? pdfAtt : null),
    },
  };
  const norm = adapter.normalizeZoteroItem(item, fakeZotero);
  assert.equal(norm.hasPdf, true);
  assert.equal(norm.attachmentKey, "PDF20200");
  assert.equal(norm.annotationCount, 1);
});

test("B5-ORG-01: organon-window.js and zotero-organon.js include $0.00 offline 🧪 Sample synthesis thread grounded with @newman2019 & @lincoln1985", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const winSrc = fs.readFileSync(path.join(__dirname, "../addon/content/organon-window.js"), "utf8");
  const paneSrc = fs.readFileSync(path.join(__dirname, "../addon/content/zotero-organon.js"), "utf8");
  assert.match(winSrc, /loadSampleSynthesisThread/);
  assert.match(winSrc, /\[p\. 14 \| @newman2019\]/);
  assert.match(winSrc, /\[p\. 8 \| @lincoln1985\]/);
  assert.match(paneSrc, /\[p\. 14 \| @newman2019\]/);
  assert.match(paneSrc, /🧪 Sample/);
});
