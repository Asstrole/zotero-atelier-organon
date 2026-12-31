/* Atelier Organon for Zotero 7–11 — Pure-JS Zotero Core (MIT)
 * Zero Zotero, DOM, or Node built-in dependencies.
 * Dual-export: CommonJS (Node tests) + globalThis.ZoteroOrganonCore (Zotero runtime).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.ZoteroOrganonCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function () {
  "use strict";

  const ZCORE_VERSION = "1.0.0";

  const ZOTERO_BLUEPRINTS = [
    {
      id: "zb-explain-paper",
      cmd: "/explain-paper",
      icon: "📖",
      title: "Explain Paper",
      desc: "Summarize thesis, research question, methodology, findings with exact page links, and limitations.",
      tags: ["zotero", "reading"],
      tier: "fast",
      mode: "plan",
      providerOverride: "",
      modelOverride: "",
      targetFolder: "",
      targetFilenameTemplate: "",
      zeroGhostLinks: true,
      builtInZotero: true,
      promptLead:
        "Explain the grounded Zotero paper(s) concisely using ONLY the provided metadata, fulltext, highlights, and notes. Cite exact pages as clickable links using the provided zotero://open-pdf base URL (for example `[p. 4](zotero://open-pdf/library/items/ATTKEY?page=4)`). Do not fabricate citations, DOIs, quotes, or page numbers.",
      blocks: [
        {
          id: "zb-ep-1",
          type: "freeform",
          title: "Thesis & Research Question",
          enabled: true,
          content: "State the core thesis, research question(s), and scholarly stakes in 2–4 clear sentences.",
        },
        {
          id: "zb-ep-2",
          type: "freeform",
          title: "Methodology & Evidence",
          enabled: true,
          content: "Outline research design, corpus/sample, analytical lens, and data sources.",
        },
        {
          id: "zb-ep-3",
          type: "freeform",
          title: "Key Findings (Page-Linked)",
          enabled: true,
          content: "List 4–6 core findings with short verbatim evidence snippets and clickable `[p. X](zotero://open-pdf/...)` links whenever a page is present in context.",
        },
        {
          id: "zb-ep-4",
          type: "freeform",
          title: "Limitations & Open Takeaways",
          enabled: true,
          content: "Note stated limitations, unexamined assumptions, and how this paper connects to active research objectives.",
        },
      ],
    },
    {
      id: "zb-compare-selected",
      cmd: "/compare-selected",
      icon: "⚖️",
      title: "Compare Selected",
      desc: "Build a grounded comparison matrix across multiple selected Zotero items.",
      tags: ["zotero", "synthesis"],
      tier: "frontier",
      mode: "plan",
      providerOverride: "",
      modelOverride: "",
      targetFolder: "",
      targetFilenameTemplate: "",
      zeroGhostLinks: true,
      builtInZotero: true,
      promptLead:
        "Compare the selected Zotero items strictly using the grounded context provided below. Attribute every claim to its item (author/year or citekey) and preserve exact `zotero://open-pdf/...` page links whenever present. Flag missing evidence explicitly rather than guessing.",
      blocks: [
        {
          id: "zb-cs-1",
          type: "table",
          title: "Comparison Matrix",
          enabled: true,
          content: "| Dimension | Paper A | Paper B | ... |\n| --- | --- | --- | --- |\n| Research Question | ... | ... | ... |\n| Methodology & Sample | ... | ... | ... |\n| Core Evidence | ... | ... | ... |\n| Key Findings | ... | ... | ... |",
        },
        {
          id: "zb-cs-2",
          type: "freeform",
          title: "Agreements, Tensions & Divergences",
          enabled: true,
          content: "Identify substantive convergences, methodological contradictions, and conceptual gaps between these sources.",
        },
      ],
    },
    {
      id: "zb-extract-methods",
      cmd: "/extract-methods",
      icon: "🔬",
      title: "Extract Methods",
      desc: "Pull research design, corpus/sample details, instruments, coding procedure, and verbatim quotes.",
      tags: ["zotero", "methods"],
      tier: "fast",
      mode: "plan",
      providerOverride: "",
      modelOverride: "",
      targetFolder: "",
      targetFilenameTemplate: "",
      zeroGhostLinks: true,
      builtInZotero: true,
      promptLead:
        "Extract the methodology details from the grounded Zotero source(s). Report only what appears explicitly in the provided text or annotations, using exact clickable `[p. X](zotero://open-pdf/...)` links for page-anchored quotes. Write `Not reported in provided excerpt` for absent fields.",
      blocks: [
        {
          id: "zb-em-1",
          type: "table",
          title: "Methodological Profile",
          enabled: true,
          content: "| Element | Details | Page Link |\n| --- | --- | --- |\n| Design / Approach | ... | ... |\n| Corpus / Sample | ... | ... |\n| Instruments / Data | ... | ... |\n| Analytical / Coding Method | ... | ... |\n| Trustworthiness / Validation | ... | ... |",
        },
        {
          id: "zb-em-2",
          type: "freeform",
          title: "Verbatim Method Quotes & Limitations",
          enabled: true,
          content: "Provide 2–4 short verbatim methodological quotes with clickable page links, followed by stated limitations.",
        },
      ],
    },
    {
      id: "zb-draft-annotated-bib",
      cmd: "/draft-annotated-bib",
      icon: "📚",
      title: "Draft Annotated Bib",
      desc: "Generate an APA 7 reference entry, concise summary, critical appraisal, and objective alignment.",
      tags: ["zotero", "writing"],
      tier: "frontier",
      mode: "plan",
      providerOverride: "",
      modelOverride: "",
      targetFolder: "",
      targetFilenameTemplate: "",
      zeroGhostLinks: true,
      builtInZotero: true,
      promptLead:
        "Draft an annotated bibliography entry using ONLY the provided Zotero item metadata and grounded text. Do not invent missing DOIs, page ranges, volumes, or publisher names; mark unavailable bibliographic elements explicitly.",
      blocks: [
        {
          id: "zb-ab-1",
          type: "freeform",
          title: "APA 7 Reference",
          enabled: true,
          content: "Format the reference line in APA 7 sentence case from the exact supplied metadata.",
        },
        {
          id: "zb-ab-2",
          type: "freeform",
          title: "Summary & Critical Appraisal",
          enabled: true,
          content: "Write one tight summary paragraph (aim, approach, findings) and one critical appraisal paragraph (strengths, blind spots, scope).",
        },
        {
          id: "zb-ab-3",
          type: "freeform",
          title: "Relevance to Research Objectives",
          enabled: true,
          content: "Explain how this item speaks to the armed research objectives (if supplied) or note general scholarly uses.",
        },
      ],
    },
    {
      id: "zb-suggest-tags",
      cmd: "/suggest-tags",
      icon: "🏷️",
      title: "Suggest Tags",
      desc: "Propose 5–8 clean lowercase Zotero tags inside an approvable organon-tags JSON block.",
      tags: ["zotero", "taxonomy"],
      tier: "fast",
      mode: "plan",
      providerOverride: "",
      modelOverride: "",
      targetFolder: "",
      targetFilenameTemplate: "",
      zeroGhostLinks: true,
      builtInZotero: true,
      promptLead:
        "Propose 5–8 concise, reusable lowercase Zotero tags grounded in the provided item(s). Avoid duplicating existing tags listed on the item. Output a fenced code block tagged `organon-tags` containing a JSON array of tag strings, followed by a brief bullet rationale.",
      blocks: [
        {
          id: "zb-st-1",
          type: "freeform",
          title: "Tag Proposal Format",
          enabled: true,
          content: "```organon-tags\n[\"tag-one\", \"tag-two\", \"tag-three\"]\n```\nThen give one short line explaining each tag.",
        },
      ],
    },
    {
      id: "zb-qa-with-pages",
      cmd: "/qa-with-pages",
      icon: "🎯",
      title: "Q&A with Pages",
      desc: "Answer a specific question using only provided PDF text, highlights, and notes with page links.",
      tags: ["zotero", "qa"],
      tier: "frontier",
      mode: "plan",
      providerOverride: "",
      modelOverride: "",
      targetFolder: "",
      targetFilenameTemplate: "",
      zeroGhostLinks: true,
      builtInZotero: true,
      promptLead:
        "Answer the question below using ONLY the grounded Zotero fulltext, annotations, and child notes. Cite every factual claim with a clickable `[p. X](zotero://open-pdf/...)` link when a page number is available. If the provided excerpt does not answer the question, state that directly.\n\nQuestion: {{question}}",
      blocks: [
        {
          id: "zb-qa-1",
          type: "freeform",
          title: "Direct Answer",
          enabled: true,
          content: "Provide a crisp, evidence-grounded answer with inline `[p. X](zotero://open-pdf/...)` citations.",
        },
        {
          id: "zb-qa-2",
          type: "freeform",
          title: "Supporting Verbatim Evidence",
          enabled: true,
          content: "Quote 1–4 short exact passages supporting the answer, each paired with its clickable page link.",
        },
      ],
    },
  ];

  function resolveLibPath(meta) {
    if (!meta) return "library";
    if (meta.libraryPath) {
      const cleaned = String(meta.libraryPath).replace(/^\/+|\/+$/g, "");
      if (cleaned === "library" || /^groups\/\d+$/.test(cleaned)) return cleaned;
    }
    const gid = Number(meta.groupID || 0);
    if (Number.isFinite(gid) && gid > 0) return "groups/" + Math.floor(gid);
    return "library";
  }

  function buildZoteroItemUris(meta) {
    const m = meta && typeof meta === "object" ? meta : {};
    const libPath = resolveLibPath(m);
    const itemKey = String(m.itemKey || m.key || "").trim().toUpperCase();
    const attKey = String(m.attachmentKey || m.pdfAttachmentKey || "").trim().toUpperCase();
    const pageRaw = m.pageLabel !== undefined && m.pageLabel !== null ? String(m.pageLabel).trim() : "";
    const annKey = String(m.annotationKey || "").trim().toUpperCase();

    const selectUri = itemKey ? "zotero://select/" + libPath + "/items/" + itemKey : "";
    const pdfUri = attKey ? "zotero://open-pdf/" + libPath + "/items/" + attKey : "";

    let pageUri = pdfUri;
    if (pdfUri && (pageRaw || annKey)) {
      const qs = [];
      if (pageRaw) qs.push("page=" + encodeURIComponent(pageRaw));
      if (annKey) qs.push("annotation=" + encodeURIComponent(annKey));
      pageUri = pdfUri + "?" + qs.join("&");
    }

    return { libPath, selectUri, pdfUri, pageUri };
  }

  function decodeHtmlEntities(str) {
    return String(str || "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&apos;|&#39;/gi, "'")
      .replace(/&mdash;/gi, "—")
      .replace(/&ndash;/gi, "–")
      .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
        const code = parseInt(hex, 16);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      })
      .replace(/&#(\d+);/g, (_m, num) => {
        const code = parseInt(num, 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
      });
  }

  function stripHtmlToReadableText(html) {
    let s = String(html || "");
    if (!s) return "";
    s = s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ");
    s = s.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
    s = s.replace(/<br\s*\/?>/gi, "\n");
    s = s.replace(/<li\b[^>]*>/gi, "\n- ");
    s = s.replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre)>/gi, "\n");
    s = s.replace(/<\/(td|th)>/gi, " | ");
    s = s.replace(/<[^>]+>/g, "");
    s = decodeHtmlEntities(s);
    s = s.replace(/\r\n?/g, "\n");
    s = s.replace(/[ \t]+\n/g, "\n");
    s = s.replace(/\n{3,}/g, "\n\n");
    return s.trim();
  }

  function escapeHtml(text) {
    return String(text || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeHref(rawUrl) {
    const u = String(rawUrl || "").trim();
    if (!u) return "";
    if (/[\u0000-\u001f\u007f\s]/.test(u)) return "";
    if (/^(zotero|https|http):\/\//i.test(u)) return u;
    if (/^mailto:[^\s@]+@[^\s@]+$/i.test(u)) return u;
    return "";
  }

  function formatZoteroItemsContext(items, opts) {
    const cfg = opts && typeof opts === "object" ? opts : {};
    const list = Array.isArray(items) ? items : [];
    const includeFulltext = cfg.includeFulltext !== false;
    const includeAnnotations = cfg.includeAnnotations !== false;
    const includeNotes = cfg.includeNotes !== false;
    const maxItems = Math.max(1, Number(cfg.maxItems) || 8);
    const maxCharsPerItem = Math.max(1200, Number(cfg.maxCharsPerItem) || 24000);
    const totalCharBudget = Math.max(maxCharsPerItem, Number(cfg.totalCharBudget) || maxCharsPerItem * 3);

    const sliced = list.slice(0, maxItems);
    const sections = [];
    let usedChars = 0;
    let pdfCount = 0;
    let annotationCount = 0;
    let noteCount = 0;
    let truncated = list.length > sliced.length;

    for (let i = 0; i < sliced.length; i++) {
      const it = sliced[i];
      if (!it || typeof it !== "object") continue;
      if (usedChars >= totalCharBudget) {
        truncated = true;
        break;
      }

      const uris = buildZoteroItemUris({
        itemKey: it.key || it.itemKey,
        attachmentKey: it.attachmentKey || it.pdfAttachmentKey,
        libraryPath: it.libraryPath,
        groupID: it.groupID,
      });

      const headerLines = [];
      headerLines.push("### Grounded Zotero Item " + (i + 1) + ": " + (it.title || "(Untitled)"));
      const metaBits = [];
      if (it.creators) metaBits.push("Authors: " + it.creators);
      if (it.year) metaBits.push("Year: " + it.year);
      if (it.publicationTitle) metaBits.push("Venue: " + it.publicationTitle);
      if (it.volume) metaBits.push("Vol: " + it.volume + (it.issue ? "(" + it.issue + ")" : ""));
      if (it.pages) metaBits.push("Pages: " + it.pages);
      if (it.doi) metaBits.push("DOI: " + it.doi);
      if (it.citekey) metaBits.push("Citekey: @" + it.citekey);
      if (it.itemType) metaBits.push("Type: " + it.itemType);
      if (metaBits.length) headerLines.push(metaBits.join(" | "));
      if (Array.isArray(it.tags) && it.tags.length) {
        headerLines.push("Existing Tags: " + it.tags.join(", "));
      }
      if (uris.selectUri) headerLines.push("Zotero Select URI: " + uris.selectUri);
      if (uris.pdfUri) headerLines.push("Zotero PDF Base URI: " + uris.pdfUri);
      if (it.abstract) {
        headerLines.push("Abstract: " + String(it.abstract).trim().slice(0, 2200));
      }

      let block = headerLines.join("\n");
      const itemBudget = Math.min(maxCharsPerItem, totalCharBudget - usedChars);

      if (includeAnnotations && Array.isArray(it.annotations) && it.annotations.length) {
        const annLines = ["\n#### Highlights & Annotations (" + it.annotations.length + ")"];
        for (let a = 0; a < it.annotations.length; a++) {
          const ann = it.annotations[a];
          if (!ann) continue;
          const txt = String(ann.text || "").trim();
          const cmt = String(ann.comment || "").trim();
          if (!txt && !cmt) continue;
          const annUris = buildZoteroItemUris({
            itemKey: it.key || it.itemKey,
            attachmentKey: ann.attachmentKey || it.attachmentKey || it.pdfAttachmentKey,
            libraryPath: it.libraryPath,
            groupID: it.groupID,
            pageLabel: ann.pageLabel || "",
            annotationKey: ann.key || ann.annotationKey || "",
          });
          const pTag = ann.pageLabel ? "p. " + ann.pageLabel : "quote";
          const link = annUris.pageUri ? "[" + pTag + "](" + annUris.pageUri + ")" : "[" + pTag + "]";
          const color = ann.color ? " {" + ann.color + "}" : "";
          let line = "- " + link + color + ": " + (txt ? '"' + txt + '"' : "(no quoted text)");
          if (cmt) line += " — Note: " + cmt;
          if (block.length + annLines.join("\n").length + line.length + 2 > itemBudget) {
            truncated = true;
            annLines.push("- ...(annotations truncated to fit context budget)");
            break;
          }
          annLines.push(line);
          annotationCount += 1;
        }
        if (annLines.length > 1) block += "\n" + annLines.join("\n");
      }

      if (includeNotes && Array.isArray(it.notes) && it.notes.length) {
        const noteLines = ["\n#### Child Notes (" + it.notes.length + ")"];
        for (let n = 0; n < it.notes.length; n++) {
          const rawNote = typeof it.notes[n] === "string" ? it.notes[n] : (it.notes[n] && (it.notes[n].text || it.notes[n].html)) || "";
          const clean = stripHtmlToReadableText(rawNote);
          if (!clean) continue;
          const rem = itemBudget - block.length - noteLines.join("\n").length - 40;
          if (rem <= 80) {
            truncated = true;
            noteLines.push("- ...(child notes truncated to fit context budget)");
            break;
          }
          const slice = clean.length > rem ? clean.slice(0, rem) + "…" : clean;
          if (clean.length > rem) truncated = true;
          noteLines.push("- Note " + (n + 1) + ": " + slice.replace(/\n+/g, "\n  "));
          noteCount += 1;
        }
        if (noteLines.length > 1) block += "\n" + noteLines.join("\n");
      }

      if (includeFulltext && it.fulltext) {
        const ftText = String(it.fulltext).trim();
        if (ftText) {
          pdfCount += 1;
          const rem = itemBudget - block.length - 48;
          if (rem > 120) {
            let excerpt = ftText;
            if (excerpt.length > rem) {
              excerpt = excerpt.slice(0, rem) + "\n...(fulltext truncated to fit context budget)";
              truncated = true;
            }
            block += "\n\n#### PDF Fulltext Excerpt\n" + excerpt;
          } else {
            truncated = true;
          }
        }
      } else if (uris.pdfUri) {
        pdfCount += 1;
      }

      if (block.length > itemBudget) {
        block = block.slice(0, itemBudget) + "\n...(truncated)";
        truncated = true;
      }
      sections.push(block);
      usedChars += block.length;
    }

    const text = sections.join("\n\n---\n\n");
    return {
      text,
      stats: {
        itemCount: sections.length,
        pdfCount,
        annotationCount,
        noteCount,
        charCount: text.length,
        truncated,
      },
    };
  }

  function formatSuiteObjectivesContext(profiles) {
    const list = Array.isArray(profiles) ? profiles : [];
    const active = list.filter((p) => p && !p.archived && p.enabled !== false);
    if (!active.length) return "";
    return active
      .map((p, idx) => {
        const name = String(p.name || p.title || "Objective " + (idx + 1)).trim();
        const desc = String(p.description || p.summary || p.question || p.lenses || p.brief || "").trim().slice(0, 320);
        return desc ? (idx + 1) + ". " + name + " — " + desc : (idx + 1) + ". " + name;
      })
      .join("\n");
  }

  function formatSuitePaletteContext(slots) {
    const list = Array.isArray(slots) ? slots : [];
    const active = list.filter((s) => s && s.enabled !== false && (s.name || s.label));
    if (!active.length) return "";
    return active
      .map((s) => {
        const num = s.num || s.slot || "?";
        const name = String(s.name || "Slot " + num).trim();
        const label = String(s.label || "").trim();
        const hex = String(s.hex || "").trim();
        return "#" + num + " " + name + (label ? " — " + label : "") + (hex ? " (" + hex + ")" : "");
      })
      .join("\n");
  }

  function resolveEffectiveApiKey(providerId, ownKeys, triageKeys) {
    const pid = String(providerId || "").trim().toLowerCase();
    const own = ownKeys && typeof ownKeys === "object" ? String(ownKeys[pid] || "").trim() : "";
    if (own) {
      return { apiKey: own, source: "organon" };
    }
    if (pid === "gemini" || pid === "anthropic" || pid === "openai") {
      const shared = triageKeys && typeof triageKeys === "object" ? String(triageKeys[pid] || "").trim() : "";
      if (shared) {
        return { apiKey: shared, source: "taxonomy-triage" };
      }
    }
    return { apiKey: "", source: "none" };
  }

  function normalizeTagToken(raw) {
    let t = String(raw || "").trim().toLowerCase();
    t = t.replace(/^#+/, "").trim();
    t = t.replace(/\s+/g, " ");
    t = t.replace(/[^\p{L}\p{N}\s\-_/]/gu, "").trim();
    if (!t || t.length > 48) return "";
    return t;
  }

  function extractSuggestedTags(markdown) {
    const src = String(markdown || "");
    const re = /```organon-tags\s*\n([\s\S]*?)```/gi;
    const seen = new Set();
    const out = [];
    let match;
    while ((match = re.exec(src)) !== null) {
      const payload = String(match[1] || "").trim();
      let items = [];
      try {
        const parsed = JSON.parse(payload);
        if (Array.isArray(parsed)) items = parsed;
      } catch (_err) {
        items = payload
          .split(/[\n,;]+/)
          .map((line) => line.replace(/^[\s\-*"'[\]]+|[\s"'[\]]+$/g, ""));
      }
      for (let i = 0; i < items.length; i++) {
        const clean = normalizeTagToken(items[i]);
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
        if (out.length >= 15) return out;
      }
    }
    return out;
  }

  /**
   * Tokenize inline Markdown (**bold**, *italic*, `code`, [label](url)) into safe plain tokens.
   * Shared by both markdownToSafeZoteroNoteHtml() and pure-DOM UI rendering.
   */
  function parseInlineMarkdownTokens(text) {
    const src = String(text || "");
    const tokens = [];
    const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)\s]+\))/g;
    let last = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      if (m.index > last) {
        tokens.push({ type: "text", text: src.slice(last, m.index) });
      }
      const raw = m[0];
      if (raw.startsWith("`") && raw.endsWith("`")) {
        tokens.push({ type: "code", text: raw.slice(1, -1) });
      } else if (raw.startsWith("**") && raw.endsWith("**")) {
        tokens.push({ type: "strong", text: raw.slice(2, -2) });
      } else if (raw.startsWith("*") && raw.endsWith("*")) {
        tokens.push({ type: "em", text: raw.slice(1, -1) });
      } else if (raw.startsWith("[")) {
        const sep = raw.indexOf("](");
        const label = raw.slice(1, sep);
        const rawUrl = raw.slice(sep + 2, -1);
        const safeUrl = sanitizeHref(rawUrl);
        if (safeUrl) {
          tokens.push({ type: "link", text: label, href: safeUrl });
        } else {
          tokens.push({ type: "text", text: label });
        }
      }
      last = m.index + raw.length;
    }
    if (last < src.length) {
      tokens.push({ type: "text", text: src.slice(last) });
    }
    return tokens;
  }

  function renderInlineHtml(text, depth) {
    const curDepth = Number(depth) || 0;
    const tokens = parseInlineMarkdownTokens(text);
    let out = "";
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type === "code") out += "<code>" + escapeHtml(tok.text) + "</code>";
      else if (tok.type === "strong") {
        out += "<strong>" + (curDepth < 3 && /[`*\[]/.test(tok.text) ? renderInlineHtml(tok.text, curDepth + 1) : escapeHtml(tok.text)) + "</strong>";
      } else if (tok.type === "em") {
        out += "<em>" + (curDepth < 3 && /[`*\[]/.test(tok.text) ? renderInlineHtml(tok.text, curDepth + 1) : escapeHtml(tok.text)) + "</em>";
      } else if (tok.type === "link") out += '<a href="' + escapeHtml(tok.href) + '">' + escapeHtml(tok.text) + "</a>";
      else out += escapeHtml(tok.text);
    }
    return out;
  }

  function splitTableCells(line) {
    const s = String(line || "").trim().replace(/^\|/, "").replace(/\|$/, "");
    const out = [];
    let cur = "";
    let inCode = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === "\\" && i + 1 < s.length && s[i + 1] === "|") {
        cur += "|";
        i += 1;
        continue;
      }
      if (ch === "`") {
        inCode = !inCode;
        cur += ch;
        continue;
      }
      if (ch === "|" && !inCode) {
        out.push(cur.trim());
        cur = "";
        continue;
      }
      cur += ch;
    }
    out.push(cur.trim());
    return out;
  }

  function isTableDivider(line) {
    return /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(String(line || ""));
  }

  function markdownToSafeZoteroNoteHtml(markdown, meta) {
    const m = meta && typeof meta === "object" ? meta : {};
    const title = String(m.title || "Atelier Organon Synthesis").trim();
    const provParts = ["Atelier Organon"];
    if (m.blueprintCmd) provParts.push(String(m.blueprintCmd));
    if (m.providerId || m.model) provParts.push([m.providerId, m.model].filter(Boolean).join(" · "));
    if (m.timestamp) provParts.push(String(m.timestamp));
    const groundedLabel = Array.isArray(m.itemTitles) && m.itemTitles.length
      ? m.itemTitles.slice(0, 4).join("; ") + (m.itemTitles.length > 4 ? " (+" + (m.itemTitles.length - 4) + " more)" : "")
      : "";

    const parts = [];
    parts.push("<div>");
    parts.push(
      '<p style="border-left: 3px solid #6366f1; padding: 6px 10px; background: rgba(99, 102, 241, 0.08); font-size: 0.9em;">' +
        "<strong>" + escapeHtml(provParts.join(" · ")) + "</strong>" +
        (groundedLabel ? "<br/>Grounded: " + escapeHtml(groundedLabel) : "") +
      "</p>"
    );
    if (title) {
      parts.push("<h1>" + escapeHtml(title) + "</h1>");
    }

    const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      if (trimmed.startsWith("```")) {
        const lang = trimmed.slice(3).trim();
        const codeLines = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        const langAttr = lang ? ' class="language-' + escapeHtml(lang.replace(/[^a-z0-9_-]/gi, "")) + '"' : "";
        parts.push("<pre><code" + langAttr + ">" + escapeHtml(codeLines.join("\n")) + "</code></pre>");
        continue;
      }

      const hMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (hMatch) {
        const lvl = hMatch[1].length;
        parts.push("<h" + lvl + ">" + renderInlineHtml(hMatch[2].trim()) + "</h" + lvl + ">");
        i += 1;
        continue;
      }

      if (trimmed.startsWith(">")) {
        const qLines = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i += 1;
        }
        parts.push("<blockquote><p>" + qLines.map(renderInlineHtml).join("<br/>") + "</p></blockquote>");
        continue;
      }

      if (trimmed.includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        const headCells = splitTableCells(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim().length > 0) {
          rows.push(splitTableCells(lines[i]));
          i += 1;
        }
        let tbl = "<table><thead><tr>" + headCells.map((c) => "<th>" + renderInlineHtml(c) + "</th>").join("") + "</tr></thead><tbody>";
        for (let r = 0; r < rows.length; r++) {
          tbl += "<tr>" + rows[r].map((c) => "<td>" + renderInlineHtml(c) + "</td>").join("") + "</tr>";
        }
        tbl += "</tbody></table>";
        parts.push(tbl);
        continue;
      }

      if (/^[-*]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push("<li>" + renderInlineHtml(lines[i].trim().replace(/^[-*]\s+/, "")) + "</li>");
          i += 1;
        }
        parts.push("<ul>" + items.join("") + "</ul>");
        continue;
      }

      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push("<li>" + renderInlineHtml(lines[i].trim().replace(/^\d+\.\s+/, "")) + "</li>");
          i += 1;
        }
        parts.push("<ol>" + items.join("") + "</ol>");
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        parts.push("<hr/>");
        i += 1;
        continue;
      }

      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim().length > 0 &&
        !lines[i].trim().startsWith("```") &&
        !/^(#{1,3})\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith(">") &&
        !/^[-*]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !(lines[i].trim().includes("|") && i + 1 < lines.length && isTableDivider(lines[i + 1]))
      ) {
        pLines.push(lines[i].trim());
        i += 1;
      }
      if (pLines.length) {
        parts.push("<p>" + pLines.map(renderInlineHtml).join("<br/>") + "</p>");
      }
    }

    parts.push("</div>");
    return parts.join("\n");
  }

  function mergeBlueprints(customBlueprints, sharedCore) {
    const seenId = new Set();
    const seenCmd = new Set();
    const out = [];

    const pushList = (list) => {
      if (!Array.isArray(list)) return;
      for (let i = 0; i < list.length; i++) {
        const bp = list[i];
        if (!bp || typeof bp !== "object") continue;
        const id = String(bp.id || "").trim();
        const cmd = String(bp.cmd || "").trim().toLowerCase();
        if (id && seenId.has(id)) continue;
        if (cmd && seenCmd.has(cmd)) continue;
        if (id) seenId.add(id);
        if (cmd) seenCmd.add(cmd);
        out.push(JSON.parse(JSON.stringify(bp)));
      }
    };

    pushList(ZOTERO_BLUEPRINTS);
    pushList(customBlueprints);
    if (sharedCore && typeof sharedCore.getAllStarterBlueprints === "function") {
      pushList(sharedCore.getAllStarterBlueprints());
    }
    return out;
  }

  return {
    ZCORE_VERSION,
    ZOTERO_BLUEPRINTS,
    buildZoteroItemUris,
    stripHtmlToReadableText,
    formatZoteroItemsContext,
    formatSuiteObjectivesContext,
    formatSuitePaletteContext,
    resolveEffectiveApiKey,
    extractSuggestedTags,
    sanitizeHref,
    parseInlineMarkdownTokens,
    splitTableCells,
    markdownToSafeZoteroNoteHtml,
    mergeBlueprints,
  };
});
