/* Atelier Organon — Pure-JS Visual Blueprint Core (MIT)
 * Schema: ao-blueprint-pack-v1
 * Zero Obsidian, DOM, or Node built-in dependencies.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.OrganonBlueprintCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : this, function () {
  "use strict";

  const BLUEPRINT_PACK_VERSION = "ao-blueprint-pack-v1";

  const BLOCK_TYPES = [
    { type: "frontmatter", label: "Frontmatter", icon: "🗂️", desc: "YAML properties block" },
    { type: "pill-cloud", label: "Pill Cloud", icon: "🏷️", desc: "Clickable term/tag pill cloud" },
    { type: "table", label: "Summary Table", icon: "📊", desc: "Structured Markdown table" },
    { type: "entry-card", label: "Entry Card", icon: "🧩", desc: "Headword or concept card" },
    { type: "xref-strip", label: "Cross-References", icon: "🔗", desc: "Verified [[wikilink]] strip" },
    { type: "protected-notes", label: "Protected Notes", icon: "🛡️", desc: "AO_USER_START/END preserved zone" },
    { type: "freeform", label: "Freeform Section", icon: "✍️", desc: "Custom Markdown or prompt block" },
  ];

  function makeId(prefix) {
    return (prefix || "blk") + "-" + Math.random().toString(36).slice(2, 9);
  }

  const FORBIDDEN_PROTO_KEYS = new Set(["__proto__", "constructor", "prototype"]);

  function sanitizePlainClone(val) {
    if (Array.isArray(val)) return val.map(sanitizePlainClone);
    if (val && typeof val === "object") {
      const out = {};
      for (const k of Object.keys(val)) {
        if (FORBIDDEN_PROTO_KEYS.has(k)) continue;
        out[k] = sanitizePlainClone(val[k]);
      }
      return out;
    }
    return val;
  }

  function deepClone(obj) {
    return sanitizePlainClone(JSON.parse(JSON.stringify(obj)));
  }

  function createBlock(type, overrides) {
    const t = BLOCK_TYPES.some((b) => b.type === type) ? type : "freeform";
    const defaults = {
      frontmatter: {
        id: makeId("fm"),
        type: "frontmatter",
        title: "Frontmatter",
        enabled: true,
        content: "title: {{title}}\ntags: [organon]\nupdated: {{date}}",
      },
      "pill-cloud": {
        id: makeId("pc"),
        type: "pill-cloud",
        title: "Quick-Jump Terms",
        enabled: true,
        content: "{{term_list}}",
      },
      table: {
        id: makeId("tb"),
        type: "table",
        title: "Overview",
        enabled: true,
        content: "| Term | Register | Core Meaning |\n| --- | --- | --- |\n| {{term}} | analytical | {{gloss}} |",
      },
      "entry-card": {
        id: makeId("ec"),
        type: "entry-card",
        title: "Entry Template",
        enabled: true,
        content: "### {{term}}\n- **Definition:** {{definition}}\n- **Usage:** {{usage}}\n- **Contrast:** {{contrast}}",
      },
      "xref-strip": {
        id: makeId("xr"),
        type: "xref-strip",
        title: "See Also",
        enabled: true,
        content: "[[{{related_note}}]]",
      },
      "protected-notes": {
        id: makeId("pn"),
        type: "protected-notes",
        title: "Personal Notes",
        enabled: true,
        content: "<!-- AO_USER_START -->\n- Add personal reflections here.\n<!-- AO_USER_END -->",
      },
      freeform: {
        id: makeId("ff"),
        type: "freeform",
        title: "Section",
        enabled: true,
        content: "{{instructions}}",
      },
    };
    const ov = overrides && typeof overrides === "object" ? Object.assign({}, overrides) : {};
    if (ov.content === undefined) {
      if (typeof ov.yaml === "string") ov.content = ov.yaml;
      else if (typeof ov.items === "string") ov.content = ov.items;
      else if (Array.isArray(ov.items)) ov.content = ov.items.join(", ");
      else if (typeof ov.markdown === "string") ov.content = ov.markdown;
      else if (typeof ov.body === "string") ov.content = ov.body;
      else if (Array.isArray(ov.links)) ov.content = ov.links.join(" · ");
      else if (Array.isArray(ov.headers) && Array.isArray(ov.rows)) {
        const hdr = "| " + ov.headers.join(" | ") + " |";
        const sep = "| " + ov.headers.map(() => "---").join(" | ") + " |";
        const rws = ov.rows.map((r) => "| " + (Array.isArray(r) ? r.join(" | ") : String(r)) + " |");
        ov.content = [hdr, sep, ...rws].join("\n");
      }
    }
    if (ov.title === undefined && typeof ov.heading === "string") {
      ov.title = ov.heading;
    }
    return Object.assign({}, defaults[t], ov);
  }

  function createEmptyBlueprint(overrides) {
    const normOverrides =
      typeof overrides === "string"
        ? { title: overrides }
        : overrides && typeof overrides === "object"
        ? overrides
        : {};
    const base = {
      id: makeId("bp"),
      cmd: "/new-blueprint",
      icon: "🧩",
      title: "Untitled Blueprint",
      desc: "Custom visual prompt and Markdown structure.",
      tags: ["custom"],
      tier: "active", // "active" | "fast" | "frontier"
      mode: "plan",   // "plan" | "write"
      providerOverride: "",
      modelOverride: "",
      targetFolder: "",
      targetFilenameTemplate: "{{slug}}.md",
      zeroGhostLinks: true,
      blocks: [
        createBlock("entry-card"),
        createBlock("protected-notes"),
      ],
      promptLead: "Follow the blueprint structure below precisely.",
    };
    return Object.assign(base, normOverrides);
  }

  const STARTER_PACKS = [
    {
      id: "lexicon-studio",
      name: "Lexicon & Concept Cluster",
      icon: "📖",
      desc: "Build pronunciation-ready vocabulary clusters and contrast sheets with zero ghost links.",
      blueprints: [
        {
          id: "sp-add-term",
          cmd: "/add-term",
          icon: "📝",
          title: "Add Term to Cluster",
          desc: "Append a structured headword entry card to the active concept note.",
          tags: ["lexicon", "cluster"],
          tier: "fast",
          mode: "write",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "",
          zeroGhostLinks: true,
          promptLead: "Add a crisp scholarly entry card for the requested term inside the active cluster note.",
          blocks: [
            createBlock("entry-card", {
              id: "sp-at-1",
              title: "Headword Entry",
              content: "### {{term}}\n- **Part of Speech & Register:** {{register}}\n- **Definition:** Precise, domain-appropriate sense.\n- **In a Sentence:** Natural example sentence.\n- **Near-Synonyms & Distinction:** Nuance versus related words.",
            }),
            createBlock("protected-notes", {
              id: "sp-at-2",
              title: "Preserved User Notes",
              content: "<!-- AO_USER_START -->\n<!-- Keep existing user notes intact. -->\n<!-- AO_USER_END -->",
            }),
          ],
        },
        {
          id: "sp-new-cluster",
          cmd: "/new-cluster",
          icon: "🗂️",
          title: "New Concept Cluster",
          desc: "Scaffold a complete vocab/concept cluster note with pill cloud, overview table, and entries.",
          tags: ["lexicon", "template"],
          tier: "frontier",
          mode: "write",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "Concepts",
          targetFilenameTemplate: "{{cluster_title}}.md",
          zeroGhostLinks: true,
          promptLead: "Create a cohesive concept cluster note covering {{cluster_title}} and the listed seed terms.",
          blocks: [
            createBlock("frontmatter", {
              id: "sp-nc-1",
              title: "Frontmatter",
              content: "title: {{cluster_title}}\ncssclasses: [vocab-page]\ntags: [lexicon, concept-cluster]\nupdated: {{date}}",
            }),
            createBlock("pill-cloud", {
              id: "sp-nc-2",
              title: "Term Cloud",
              content: "{{seed_terms}}",
            }),
            createBlock("table", {
              id: "sp-nc-3",
              title: "Register & Distinction Matrix",
              content: "| Term | Domain / Tone | One-Line Distinction |\n| --- | --- | --- |\n| {{seed_terms}} | analytical | Key nuance |",
            }),
            createBlock("entry-card", {
              id: "sp-nc-4",
              title: "Headword Cards",
              content: "### Term Name\n- **Definition:** Clear definition.\n- **Etymology / Root:** Brief root note.\n- **Usage:** Example sentence.",
            }),
            createBlock("xref-strip", {
              id: "sp-nc-5",
              title: "Related Vault Notes",
              content: "Only link notes that actually exist in the vault index.",
            }),
            createBlock("protected-notes", {
              id: "sp-nc-6",
              title: "Author Notes",
              content: "<!-- AO_USER_START -->\n- Personal reflections or examples go here.\n<!-- AO_USER_END -->",
            }),
          ],
        },
        {
          id: "sp-contrast-terms",
          cmd: "/contrast-terms",
          icon: "⚖️",
          title: "Contrast Two Terms",
          desc: "Compare subtle semantic, methodological, or theoretical distinctions.",
          tags: ["lexicon", "analysis"],
          tier: "fast",
          mode: "plan",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "",
          zeroGhostLinks: true,
          promptLead: "Contrast {{term_a}} and {{term_b}} with exact conceptual boundaries and concrete examples.",
          blocks: [
            createBlock("table", {
              id: "sp-ct-1",
              title: "Side-by-Side Comparison",
              content: "| Dimension | {{term_a}} | {{term_b}} |\n| --- | --- | --- |\n| Core scope | ... | ... |\n| Typical register | ... | ... |\n| Common confusion | ... | ... |",
            }),
          ],
        },
      ],
    },
    {
      id: "scholarly-synthesis",
      name: "Scholarly Synthesis",
      icon: "🔬",
      desc: "Structured literature synthesis, claim extraction, source comparison, and draft critique.",
      blueprints: [
        {
          id: "sp-synthesize-note",
          cmd: "/synthesize-note",
          icon: "🧭",
          title: "Synthesize Active Note",
          desc: "Condense arguments, methods, tensions, and open questions from the active note.",
          tags: ["research", "synthesis"],
          tier: "frontier",
          mode: "plan",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "",
          zeroGhostLinks: true,
          promptLead: "Synthesize the active note for {{audience}} without inventing citations or page numbers.",
          blocks: [
            createBlock("freeform", {
              id: "sp-sn-1",
              title: "Core Argument & Evidence",
              content: "Summarize the thesis, evidentiary basis, and methodological assumptions in 3-5 crisp bullets.",
            }),
            createBlock("table", {
              id: "sp-sn-2",
              title: "Claim Traceability Matrix",
              content: "| Claim | Source / Page | Strength / Caveat |\n| --- | --- | --- |\n| ... | [p. X] | ... |",
            }),
          ],
        },
        {
          id: "sp-compare-sources",
          cmd: "/compare-sources",
          icon: "🔗",
          title: "Compare Sources",
          desc: "Map agreements, tensions, and scope differences across selected or @mentioned sources.",
          tags: ["research", "literature"],
          tier: "frontier",
          mode: "plan",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "",
          zeroGhostLinks: true,
          promptLead: "Compare the attached sources around the guiding question: {{question}}",
          blocks: [
            createBlock("table", {
              id: "sp-cs-1",
              title: "Dialectical Matrix",
              content: "| Theme | Convergence | Tension / Gap | Anchor |\n| --- | --- | --- | --- |\n| ... | ... | ... | ... |",
            }),
          ],
        },
        {
          id: "sp-extract-claims",
          cmd: "/extract-claims",
          icon: "📌",
          title: "Extract Checkable Claims",
          desc: "List falsifiable or citation-dependent claims ready for Provenance Auditor review.",
          tags: ["research", "audit"],
          tier: "fast",
          mode: "plan",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "",
          zeroGhostLinks: true,
          promptLead: "Extract every attributed or empirical claim from {{scope}} and flag missing citations.",
          blocks: [
            createBlock("table", {
              id: "sp-ec-1",
              title: "Audit Checklist",
              content: "| # | Claim Statement | Citation Present? | Verification Need |\n| --- | --- | --- | --- |\n| 1 | ... | Yes/No | Verify page & wording |",
            }),
          ],
        },
        {
          id: "sp-critique-draft",
          cmd: "/critique-draft",
          icon: "🧪",
          title: "Critique Draft Section",
          desc: "Surface logical gaps, unsupported leaps, and structural edits without rewriting voice.",
          tags: ["writing", "review"],
          tier: "frontier",
          mode: "plan",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "",
          zeroGhostLinks: true,
          promptLead: "Critique the draft focusing on {{focus_area}}. Preserve the author's voice; offer surgical diagnostics instead of full rewrites.",
          blocks: [
            createBlock("freeform", {
              id: "sp-cd-1",
              title: "Diagnostic Notes",
              content: "Group observations by: (1) Argument clarity, (2) Evidence grounding, (3) Structure & pacing, (4) Minor line issues.",
            }),
          ],
        },
      ],
    },
    {
      id: "knowledge-architecture",
      name: "Knowledge Architecture",
      icon: "🏛️",
      desc: "Generic session logs, Map of Content scaffolding, and plain-language explainers.",
      blueprints: [
        {
          id: "sp-session-log",
          cmd: "/session-log",
          icon: "📜",
          title: "Log Session Summary",
          desc: "Append a concise dated update documenting decisions, files touched, and next actions.",
          tags: ["log", "workflow"],
          tier: "fast",
          mode: "write",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "",
          zeroGhostLinks: true,
          promptLead: "Append a concise dated log entry covering: {{summary}}",
          blocks: [
            createBlock("freeform", {
              id: "sp-sl-1",
              title: "Log Entry Shape",
              content: "### {{date}} — Session Update\n- **Completed:** ...\n- **Verified:** ...\n- **Next:** ...",
            }),
          ],
        },
        {
          id: "sp-draft-moc",
          cmd: "/draft-moc",
          icon: "🗺️",
          title: "Draft Map of Content",
          desc: "Organize existing notes into a clean Map of Content using only real vault links.",
          tags: ["moc", "structure"],
          tier: "frontier",
          mode: "write",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "MOC - {{topic}}.md",
          zeroGhostLinks: true,
          promptLead: "Draft a Map of Content for {{topic}} grouped into 3-5 themes using only existing notes.",
          blocks: [
            createBlock("frontmatter", {
              id: "sp-dm-1",
              title: "Frontmatter",
              content: "title: MOC - {{topic}}\ntags: [moc]\nupdated: {{date}}",
            }),
            createBlock("xref-strip", {
              id: "sp-dm-2",
              title: "Core Hubs",
              content: "Link only verified vault notes.",
            }),
            createBlock("protected-notes", {
              id: "sp-dm-3",
              title: "Open Questions",
              content: "<!-- AO_USER_START -->\n- Add emerging threads here.\n<!-- AO_USER_END -->",
            }),
          ],
        },
        {
          id: "sp-explain-simply",
          cmd: "/explain-simply",
          icon: "💡",
          title: "Explain Simply",
          desc: "Break down a dense passage or concept with concrete analogies and clear structure.",
          tags: ["clarity", "learning"],
          tier: "fast",
          mode: "plan",
          providerOverride: "",
          modelOverride: "",
          targetFolder: "",
          targetFilenameTemplate: "",
          zeroGhostLinks: false,
          promptLead: "Explain {{concept}} plainly first, then add one concrete analogy and one rigorous technical caveat.",
          blocks: [
            createBlock("freeform", {
              id: "sp-es-1",
              title: "Layered Explanation",
              content: "1. Plain-language takeaway (2 sentences)\n2. Concrete analogy\n3. Technical nuance / limit",
            }),
          ],
        },
      ],
    },
  ];

  function getStarterPack(packId) {
    const found = STARTER_PACKS.find((p) => p.id === packId);
    return found ? deepClone(found) : null;
  }

  function getAllStarterBlueprints() {
    const out = [];
    for (const pack of STARTER_PACKS) {
      for (const bp of pack.blueprints) {
        out.push(Object.assign(deepClone(bp), { packId: pack.id }));
      }
    }
    return out;
  }

  function reorderBlocks(blocks, fromIndex, toIndex) {
    const list = Array.isArray(blocks) ? blocks.slice() : [];
    const from = Number(fromIndex);
    const to = Number(toIndex);
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      from >= list.length ||
      to < 0 ||
      to >= list.length ||
      from === to
    ) {
      return list;
    }
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    return list;
  }

  function extractVariablesFromText(str) {
    const src = String(str || "");
    const seen = new Set();
    const out = [];
    const re = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      const name = m[1];
      if (!seen.has(name) && name !== "date") {
        seen.add(name);
        out.push(name);
      }
    }
    return out;
  }

  function extractVariablesFromBlueprint(bp) {
    if (!bp || typeof bp !== "object") return [];
    const parts = [bp.promptLead || "", bp.targetFilenameTemplate || ""];
    if (Array.isArray(bp.blocks)) {
      for (const blk of bp.blocks) {
        if (!blk || blk.enabled === false) continue;
        parts.push(blk.title || "", blk.content || "");
      }
    }
    return extractVariablesFromText(parts.join("\n"));
  }

  function substituteVariables(str, values) {
    const vals = values && typeof values === "object" ? values : {};
    const today = new Date().toISOString().slice(0, 10);
    return String(str || "").replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, name) => {
      if (Object.prototype.hasOwnProperty.call(vals, name) && String(vals[name] || "").trim() !== "") {
        return String(vals[name]);
      }
      if (name === "date") return today;
      return match;
    });
  }

  function renderBlockToMarkdown(blk, vars) {
    if (!blk || blk.enabled === false) return "";
    const content = substituteVariables(blk.content || "", vars).trim();
    const title = substituteVariables(blk.title || "", vars).trim();
    if (blk.type === "frontmatter") {
      return "---\n" + content + "\n---";
    }
    if (blk.type === "pill-cloud") {
      const terms = content
        .split(/[\n,;]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const pills = terms.map((t) => '<span class="vc-pill">' + t + "</span>").join(" ");
      return (title ? "## " + title + "\n\n" : "") + '<div class="vc-cloud">' + pills + "</div>";
    }
    if (blk.type === "protected-notes") {
      const hasMarkers = content.includes("AO_USER_START") && content.includes("AO_USER_END");
      const inner = hasMarkers
        ? content
        : "<!-- AO_USER_START -->\n" + content + "\n<!-- AO_USER_END -->";
      return (title ? "## " + title + "\n\n" : "") + inner;
    }
    if (blk.type === "entry-card") {
      return (title ? "## " + title + "\n\n" : "") + content;
    }
    return (title ? "## " + title + "\n\n" : "") + content;
  }

  function renderBlueprintMarkdownPreview(bp, values) {
    if (!bp || typeof bp !== "object") return "";
    const blocks = Array.isArray(bp.blocks) ? bp.blocks : [];
    return blocks
      .filter((b) => b && b.enabled !== false)
      .map((b) => renderBlockToMarkdown(b, values))
      .filter(Boolean)
      .join("\n\n");
  }

  function compileBlueprintToPrompt(bp, values) {
    if (!bp || typeof bp !== "object") return "";
    const lines = [];
    const lead = substituteVariables(bp.promptLead || bp.desc || bp.title || "", values).trim();
    if (lead) lines.push(lead);
    if (bp.targetFolder || bp.targetFilenameTemplate) {
      const fn = substituteVariables(bp.targetFilenameTemplate || "", values).trim();
      const target = [bp.targetFolder, fn].filter(Boolean).join("/");
      if (target) lines.push("Target note path: " + target);
    }
    if (bp.zeroGhostLinks) {
      lines.push("Zero-Ghost-Link Guard: Only insert [[wikilinks]] that match real existing vault notes.");
    }
    const md = renderBlueprintMarkdownPreview(bp, values);
    if (md) {
      lines.push("", "Required output structure:", md);
    }
    return lines.join("\n");
  }

  function normalizeLinkKey(raw) {
    return String(raw || "")
      .trim()
      .replace(/\.md$/i, "")
      .replace(/\\/g, "/")
      .toLowerCase();
  }

  function auditGhostLinks(markdown, knownNotes) {
    const src = String(markdown || "");
    const knownSet = new Set();
    const list =
      Array.isArray(knownNotes)
        ? knownNotes
        : knownNotes && typeof knownNotes[Symbol.iterator] === "function" && typeof knownNotes !== "string"
        ? Array.from(knownNotes)
        : [];
    for (const item of list) {
      const full = normalizeLinkKey(item);
      if (!full) continue;
      knownSet.add(full);
      const slash = full.lastIndexOf("/");
      if (slash !== -1) knownSet.add(full.slice(slash + 1));
    }

    const totalLinks = [];
    const validLinks = [];
    const ghostLinks = [];
    const seenGhost = new Set();

    const re = /\[\[([^\]]+)\]\]/g;
    const cleanedMarkdown = src.replace(re, (fullMatch, inner) => {
      const hashIdx = inner.indexOf("#");
      const pipeIdx = inner.indexOf("|");
      let cut = inner.length;
      if (hashIdx !== -1 && hashIdx < cut) cut = hashIdx;
      if (pipeIdx !== -1 && pipeIdx < cut) cut = pipeIdx;
      const target = inner.slice(0, cut).trim();
      const alias = pipeIdx !== -1 ? inner.slice(pipeIdx + 1).trim() : target;
      totalLinks.push(target);
      // Skip unresolved template placeholders like [[{{related_note}}]]
      if (target.includes("{{") && target.includes("}}")) {
        validLinks.push(target);
        return fullMatch;
      }
      if (knownSet.has(normalizeLinkKey(target))) {
        validLinks.push(target);
        return fullMatch;
      }
      if (!seenGhost.has(target)) {
        seenGhost.add(target);
        ghostLinks.push(target);
      }
      return alias || target;
    });

    return {
      totalLinks: totalLinks.length,
      validLinks,
      ghostLinks,
      cleanedMarkdown,
    };
  }

  function importLegacyChatCommands(rawList) {
    const arr = Array.isArray(rawList) ? rawList : [];
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const c = arr[i];
      if (!c || typeof c !== "object") continue;
      const slug = String(c.cmd || "/legacy-" + (i + 1)).trim();
      const eng = String(c.engine || "").toLowerCase();
      out.push({
        id: "legacy-" + slug.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") + "-" + i,
        cmd: slug.startsWith("/") ? slug : "/" + slug,
        icon: String(c.icon || "⚡"),
        title: String(c.title || slug),
        desc: String(c.desc || "Imported from _AI_Context/Chat_Commands.json"),
        tags: Array.isArray(c.tags) ? c.tags.map(String) : ["legacy"],
        tier: eng === "agy" ? "frontier" : "fast",
        mode: c.mode === "plan" ? "plan" : "write",
        providerOverride: "",
        modelOverride: "",
        targetFolder: "",
        targetFilenameTemplate: "",
        zeroGhostLinks: true,
        promptLead: String(c.prompt || ""),
        blocks: [],
        legacySource: true,
      });
    }
    return out;
  }

  function exportBlueprintPack(blueprints, packMeta) {
    const meta = packMeta && typeof packMeta === "object" ? packMeta : {};
    return {
      schema: BLUEPRINT_PACK_VERSION,
      name: String(meta.name || "Custom Atelier Organon Pack"),
      exportedAt: new Date().toISOString(),
      blueprints: Array.isArray(blueprints) ? blueprints.map(deepClone) : [],
    };
  }

  function importBlueprintPack(rawJsonOrObj) {
    let data = rawJsonOrObj;
    if (typeof rawJsonOrObj === "string") {
      const trimmed = rawJsonOrObj.trim();
      if (!trimmed) {
        return { ok: false, error: "Empty file or text — choose an Atelier Organon Blueprint Pack (.json) or legacy Chat_Commands.json file.", blueprints: [], name: "" };
      }
      if (trimmed.startsWith("PK\u0003\u0004") || /^PK[\x03\x05\x07][\x04\x06\x08]/.test(trimmed)) {
        return { ok: false, error: "This is a binary ZIP archive (.zip / .qdpx / .docx), not an Organon Blueprint Pack (.json). Open Share Kit .zip files in Command Center → Share & Diff, .qdpx in Qualitative Studio, or .docx in Evidence Loom.", blueprints: [], name: "" };
      }
      if (trimmed.startsWith("%PDF-")) {
        return { ok: false, error: "This is a PDF document (.pdf), not an Organon Blueprint Pack (.json). Choose a .json file exported from Visual Blueprint Studio.", blueprints: [], name: "" };
      }
      if (/<!--\s*AA_CHRONICLE_|^aa_chronicle_schema\s*:/im.test(trimmed)) {
        return { ok: false, error: "This file is a Study Chronicle (.md), not an Organon Blueprint Pack (.json). Open it in Command Center → Study Chronicle.", blueprints: [], name: "" };
      }
      if (/tpt-methodology-pack-v1|tpt-study-pack-v1|#methodology-pack|#research-objective/i.test(trimmed)) {
        return { ok: false, error: "This file is a Methodology / Study Pack (.md), not an Organon Blueprint Pack (.json). Open it in Command Center → Share & Diff or Study Packs.", blueprints: [], name: "" };
      }
      if (/^\s*<\?xml\b|<CodeBook\b|<Project\b[^>]*QDA-XML/i.test(trimmed)) {
        return { ok: false, error: "This file is a REFI-QDA XML codebook (.qdc/.qde), not an Organon Blueprint Pack (.json). Import it in Qualitative Studio → REFI-QDA (.qdpx) or Command Center → Share & Diff.", blueprints: [], name: "" };
      }
      if (/^---\r?\n|^#\s+\S/m.test(trimmed) && trimmed[0] !== "{" && trimmed[0] !== "[") {
        return { ok: false, error: "This is a Markdown (.md) note, not an Organon Blueprint Pack (.json). Choose a .json file exported from Visual Blueprint Studio.", blueprints: [], name: "" };
      }
      try {
        data = JSON.parse(trimmed);
      } catch (_err) {
        return { ok: false, error: "Malformed JSON payload — could not parse as an Atelier Organon Blueprint Pack (.json). Verify the file is complete, valid JSON.", blueprints: [], name: "" };
      }
    }
    if (Array.isArray(data)) {
      if (data.length === 0) {
        return { ok: false, error: "JSON array is empty (0 blueprints found). Choose a non-empty Blueprint Pack (.json) or Chat_Commands.json file.", blueprints: [], name: "" };
      }
      const importedLegacy = importLegacyChatCommands(data);
      if (importedLegacy.length === 0) {
        return { ok: false, error: "JSON array did not contain recognizable blueprint or slash-command entries.", blueprints: [], name: "" };
      }
      return {
        ok: true,
        error: "",
        name: "Imported Legacy Commands",
        schema: "legacy-chat-commands",
        blueprints: importedLegacy,
      };
    }
    if (!data || typeof data !== "object" || !Array.isArray(data.blueprints)) {
      if (data && typeof data === "object") {
        if (data.slots || data.schema === "tpt-palette-v1") {
          return { ok: false, error: "This JSON file is a 9-Slot Taxonomy Palette, not an Organon Blueprint Pack. Import palettes in Command Center → Palettes or Share & Diff.", blueprints: [], name: "" };
        }
        if (Array.isArray(data.researchProfiles) || Array.isArray(data.objectives)) {
          return { ok: false, error: "This JSON file contains Research Objectives, not an Organon Blueprint Pack. Import objectives in Command Center → Objectives or Share & Diff.", blueprints: [], name: "" };
        }
        if (data.schema === "aa-study-chronicle-v1" || data.studies) {
          return { ok: false, error: "This JSON file is a Study Chronicle store, not an Organon Blueprint Pack. Open Study Chronicles in Command Center → Study Chronicle.", blueprints: [], name: "" };
        }
      }
      return { ok: false, error: "JSON does not contain a valid blueprints array.", blueprints: [], name: "" };
    }
    if (data.blueprints.length === 0) {
      return { ok: false, error: "Blueprint Pack contains 0 blueprints. Add at least one blueprint before importing.", blueprints: [], name: "" };
    }
    const normalized = data.blueprints
      .filter((bp) => bp && typeof bp === "object")
      .map((bp, i) => {
        const cmd = String(bp.cmd || "/imported-" + (i + 1)).trim();
        return Object.assign(createEmptyBlueprint(), deepClone(bp), {
          id: String(bp.id || makeId("bp")),
          cmd: cmd.startsWith("/") ? cmd : "/" + cmd,
          blocks: Array.isArray(bp.blocks) ? bp.blocks.map((b) => createBlock(b && b.type, b)) : [],
        });
      });
    return {
      ok: true,
      error: "",
      name: String(data.name || "Imported Pack"),
      schema: String(data.schema || BLUEPRINT_PACK_VERSION),
      blueprints: normalized,
    };
  }

  return {
    BLUEPRINT_PACK_VERSION,
    BLOCK_TYPES,
    STARTER_PACKS,
    createBlock,
    createEmptyBlueprint,
    getStarterPack,
    getAllStarterBlueprints,
    reorderBlocks,
    extractVariablesFromText,
    extractVariablesFromBlueprint,
    substituteVariables,
    renderBlockToMarkdown,
    renderBlueprintMarkdownPreview,
    compileBlueprintToPrompt,
    auditGhostLinks,
    importLegacyChatCommands,
    exportBlueprintPack,
    importBlueprintPack,
  };
});
