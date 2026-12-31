/* Atelier Organon Standalone Workbench & Visual Blueprint Studio UI — pure DOM builders */
(function () {
  "use strict";

  const XHTML_NS = "http://www.w3.org/1999/xhtml";

  function el(doc, tag, cls, text) {
    const node = doc.createElementNS(XHTML_NS, tag);
    if (cls) node.setAttribute("class", cls);
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function appendGiftIconLabel(doc, btn, labelText) {
    const SVG_NS = "http://www.w3.org/2000/svg";
    const gSvg = doc.createElementNS(SVG_NS, "svg");
    gSvg.setAttribute("viewBox", "0 0 24 24");
    gSvg.setAttribute("width", "12");
    gSvg.setAttribute("height", "12");
    gSvg.setAttribute("fill", "none");
    gSvg.setAttribute("stroke", "currentColor");
    gSvg.setAttribute("stroke-width", "2");
    gSvg.setAttribute("stroke-linecap", "round");
    gSvg.setAttribute("stroke-linejoin", "round");
    gSvg.setAttribute("class", "zao-btn-ico-svg");
    for (const d of [
      "M20 12v10H4V12",
      "M2 7h20v5H2z",
      "M12 22V7",
      "M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z",
      "M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z",
    ]) {
      const p = doc.createElementNS(SVG_NS, "path");
      p.setAttribute("d", d);
      gSvg.appendChild(p);
    }
    btn.appendChild(gSvg);
    btn.appendChild(doc.createTextNode(labelText));
  }

  function getZotero() {
    try {
      return window.opener && window.opener.Zotero ? window.opener.Zotero : null;
    } catch (_) {
      return null;
    }
  }

  function getApi() {
    const z = getZotero();
    return z && z.AtelierOrganon ? z.AtelierOrganon : null;
  }

  const oCore = window.OrganonCore || null;
  const bpCore = window.OrganonBlueprintCore || null;
  const zCore = window.ZoteroOrganonCore || null;

  function detectInitialOrganonTheme() {
    try {
      if (typeof AporiaPipelineGuideZotero !== "undefined" && typeof AporiaPipelineGuideZotero.detectTheme === "function" && typeof document !== "undefined") {
        return AporiaPipelineGuideZotero.detectTheme(document);
      }
      if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
        return "light";
      }
    } catch (_) {}
    return "dark";
  }

  const state = {
    tab: "workbench",
    theme: detectInitialOrganonTheme(),
    showGuide: false,
    provider: "gemini",
    model: "gemini-3.5-flash-lite",
    customModelInputOpen: false,
    tierMode: "auto",
    twoPhaseOrchestrate: false,
    includeFulltext: true,
    includeAnnotations: true,
    includeNotes: true,
    includeObjectives: true,
    includePalette: true,
    groundedItems: [],
    contextText: "",
    contextStats: null,
    suiteCtx: { hasTriage: false, objectivesText: "", objectiveCount: 0, paletteText: "", slotCount: 0 },
    selectionText: "",
    collectionID: null,
    collectionName: "",
    activeBlueprint: null,
    varValues: {},
    promptText: "",
    messages: [],
    isDemoMode: false,
    demoChips: [],
    demoPrompts: [],
    busy: false,
    statusMsg: "",
    statusErr: false,
    agyUsage: null,
    tagDrafts: new Map(), // msgIdx -> Set of checked tags
    savedNotes: new Set(),
    savedThreads: [],
    showThreadsDrawer: false,
    expandBlueprints: false,
    speakingIdx: -1,
    // Blueprint Studio state
    studioSelectedId: "",
    studioDraft: null,
  };

  function loadSavedThreadsFromPrefs() {
    const api = getApi();
    if (!api) return [];
    try {
      const raw = String(api.getPref("savedThreadsJson", "[]") || "[]");
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.slice(0, 25) : [];
    } catch (_) {
      return [];
    }
  }

  function persistSavedThreadsToPrefs(list) {
    const api = getApi();
    const clean = Array.isArray(list) ? list.slice(0, 25) : [];
    state.savedThreads = clean;
    if (api) {
      try {
        api.setPref("savedThreadsJson", JSON.stringify(clean));
      } catch (_) {}
    }
  }

  function formatCurrentThreadMarkdown() {
    const dateISO = new Date().toISOString().slice(0, 10);
    const title = state.activeBlueprint
      ? `Atelier Organon — ${state.activeBlueprint.title || state.activeBlueprint.cmd} (${dateISO})`
      : state.groundedItems[0]?.title
      ? `Atelier Organon — ${state.groundedItems[0].title.slice(0, 64)} (${dateISO})`
      : `Atelier Organon Synthesis Thread (${dateISO})`;
    const lines = [`# ${title}`, ""];
    if (state.groundedItems.length) {
      lines.push("## Grounded Zotero Sources", "");
      for (const it of state.groundedItems) {
        lines.push(`- ${it.title || it.key || "Zotero Item"}${it.citekey ? ` (\`@${it.citekey}\`)` : ""}`);
      }
      lines.push("");
    }
    for (const m of state.messages) {
      const head = m.role === "user" ? "### Researcher Prompt" : `### Organon Synthesis (${[m.providerId, m.model, m.tier].filter(Boolean).join(" · ") || "AI"})`;
      lines.push(head, "", String(m.content || "").trim(), "");
    }
    const rawMd = lines.join("\n");
    const pgz = typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null;
    return {
      title,
      dateISO,
      markdown: pgz && typeof pgz.scrubZoteroText === "function" ? pgz.scrubZoteroText(rawMd) : rawMd,
    };
  }

  function speakOrganonText(text, turnIdx) {
    try {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
      if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
        setStatus("Web Speech audio synthesis is unavailable on this system.", true);
        render();
        return;
      }
      if (state.speakingIdx === turnIdx && synth.speaking) {
        synth.cancel();
        state.speakingIdx = -1;
        render();
        return;
      }
      synth.cancel();
      const plain = String(text || "")
        .replace(/```[\s\S]*?```/g, " ")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/[#*_>`~]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!plain) return;
      const utt = new SpeechSynthesisUtterance(plain.slice(0, 6000));
      state.speakingIdx = turnIdx;
      utt.onend = () => {
        state.speakingIdx = -1;
        render();
      };
      utt.onerror = () => {
        state.speakingIdx = -1;
        render();
      };
      synth.speak(utt);
      render();
    } catch (_) {}
  }

  function estimateCurrentContextTokens() {
    const parts = [
      state.contextText || "",
      state.selectionText || "",
      state.promptText || "",
      state.activeBlueprint ? state.activeBlueprint.promptLead || "" : "",
      state.includeObjectives && state.suiteCtx?.objectivesText ? state.suiteCtx.objectivesText : "",
      state.includePalette && state.suiteCtx?.paletteText ? state.suiteCtx.paletteText : "",
    ].join("\n");
    if (oCore && typeof oCore.estimateTokens === "function") return oCore.estimateTokens(parts);
    return Math.max(0, Math.ceil(parts.length / 4));
  }

  function loadInitialSettings() {
    const api = getApi();
    if (!api) return;
    const savedTheme = String(api.getPref("themeMode", "auto") || "auto");
    if (savedTheme.startsWith("user:")) {
      try {
        api.setPref("themeMode", "auto");
      } catch (_) {}
    }
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.removeAttribute("data-user-theme");
    }
    state.theme = detectInitialOrganonTheme();
    state.provider = String(api.getPref("provider", "gemini") || "gemini");
    state.model = String(api.getPref("model", "gemini-3.5-flash-lite") || "gemini-3.5-flash-lite");
    state.tierMode = String(api.getPref("tierMode", "auto") || "auto");
    state.twoPhaseOrchestrate = Boolean(api.getPref("twoPhaseOrchestrate", false));
    state.includeFulltext = Boolean(api.getPref("context.includeFulltext", true));
    state.includeAnnotations = Boolean(api.getPref("context.includeAnnotations", true));
    state.includeNotes = Boolean(api.getPref("context.includeNotes", true));
    state.includeObjectives = Boolean(api.getPref("context.includeObjectives", true));
    state.includePalette = Boolean(api.getPref("context.includePalette", true));
    state.suiteCtx = api.getPassiveSuiteContext();
    state.agyUsage = api.getLastAgyUsage();
    state.savedThreads = loadSavedThreadsFromPrefs();
  }

  function setStatus(msg, isErr) {
    state.statusMsg = String(msg || "");
    state.statusErr = Boolean(isErr);
  }

  async function refreshGrounding(rawItemsOverride) {
    const api = getApi();
    const z = getZotero();
    if (!api || !z) return;
    state.suiteCtx = api.getPassiveSuiteContext();
    let rawItems = rawItemsOverride;
    if (!Array.isArray(rawItems)) {
      if (state.collectionID && z.Collections) {
        const col = typeof z.Collections.getAsync === "function"
          ? await z.Collections.getAsync(state.collectionID)
          : (typeof z.Collections.get === "function" ? z.Collections.get(state.collectionID) : null);
        rawItems = col && typeof col.getChildItems === "function" ? col.getChildItems() : [];
      } else {
        rawItems = api.getSelectedRegularItems();
      }
    }
    setStatus("Grounding " + rawItems.length + " Zotero item(s) silently…", false);
    render();
    try {
      const res = await api.extractItemGrounding(rawItems, {
        includeFulltext: state.includeFulltext,
        includeAnnotations: state.includeAnnotations,
        includeNotes: state.includeNotes,
      });
      state.groundedItems = res.items || [];
      state.contextText = res.contextText || "";
      state.contextStats = res.stats || null;
      const sc = state.contextStats;
      if (sc && sc.itemCount) {
        setStatus(
          "Grounded " + sc.itemCount + " item(s) · " + sc.pdfCount + " PDF · " +
          sc.annotationCount + " highlights · " + sc.noteCount + " notes" +
          (sc.truncated ? " (budget-trimmed)" : ""),
          false
        );
      } else {
        setStatus("No Zotero items selected — running in general Workbench mode.", false);
      }
    } catch (e) {
      setStatus("Context extraction failed: " + String((e && e.message) || e), true);
    }
    render();
  }

  async function refreshAgyQuota() {
    const api = getApi();
    if (!api) return;
    setStatus("Checking AGY CLI quota…", false);
    render();
    const res = await api.loadAgyUsage();
    state.agyUsage = res;
    setStatus(res && res.ok ? res.summary : "Could not read AGY CLI usage (ensure agy is installed and signed in).", !(res && res.ok));
    render();
  }

  function getActiveTargetPreview() {
    const api = getApi();
    if (!api) return { label: state.provider + " · " + state.model };
    if (state.twoPhaseOrchestrate) {
      const fp = api.getPref("frontierProvider", "anthropic");
      const fm = api.getPref("fastProvider", "gemini");
      return {
        label: "2-Phase: " + oCore.getProviderPreset(fp).shortLabel + " → " + oCore.getProviderPreset(fm).shortLabel,
      };
    }
    const resolved = api.resolveTarget({
      tier: state.tierMode,
      blueprint: state.activeBlueprint,
      activeProvider: state.provider,
      activeModel: state.model,
      prompt: state.promptText || (state.activeBlueprint ? state.activeBlueprint.promptLead : ""),
      hasZoteroContext: Boolean(state.contextText),
      objectiveCount: state.includeObjectives ? state.suiteCtx.objectiveCount : 0,
    });
    const short = oCore ? oCore.getProviderPreset(resolved.providerId).shortLabel : resolved.providerId;
    const prefix = resolved.tier === "auto"
      ? "Auto → " + (resolved.resolvedTier === "frontier" ? "Frontier" : "Fast")
      : resolved.source === "blueprint" || resolved.source.startsWith("blueprint-")
        ? "Blueprint"
        : resolved.tier === "active"
          ? "Active"
          : resolved.tier === "frontier"
            ? "Frontier"
            : "Fast";
    return { label: prefix + " · " + short + " · " + resolved.model };
  }

  function compilePromptForRun() {
    if (!state.activeBlueprint) return state.promptText.trim();
    if (bpCore && typeof bpCore.compileBlueprintToPrompt === "function") {
      const compiled = bpCore.compileBlueprintToPrompt(state.activeBlueprint, state.varValues, state.promptText);
      return compiled && compiled.trim() ? compiled : state.promptText.trim();
    }
    return [state.activeBlueprint.promptLead || "", state.promptText.trim()].filter(Boolean).join("\n\n");
  }

  function activateBlueprint(bp) {
    state.activeBlueprint = bp || null;
    state.varValues = {};
    if (bp && bpCore && typeof bpCore.extractVariablesFromBlueprint === "function") {
      const vars = bpCore.extractVariablesFromBlueprint(bp);
      for (let i = 0; i < vars.length; i++) state.varValues[vars[i]] = "";
    }
    render();
  }

  async function runSend() {
    if (state.busy) return;
    const api = getApi();
    if (!api) return;
    const compiled = compilePromptForRun();
    if (!compiled) {
      setStatus("Enter a question or select a blueprint first.", true);
      render();
      return;
    }

    const displayPrompt = state.activeBlueprint
      ? state.activeBlueprint.cmd + (state.promptText.trim() ? " — " + state.promptText.trim() : "")
      : state.promptText.trim();

    if (state.isDemoMode && oCore && typeof oCore.buildDemoInteractiveReply === "function") {
      state.messages.push({ role: "user", content: displayPrompt, timestamp: new Date().toISOString().slice(11, 16) });
      state.busy = true;
      state.promptText = "";
      setStatus("🧪 Demo Mode · simulating offline grounded reply ($0.00 · no network call)…", false);
      render();
      await new Promise((r) => setTimeout(r, 240));
      const rep = oCore.buildDemoInteractiveReply(displayPrompt);
      state.messages.push({
        role: "assistant",
        content: rep.content,
        providerId: rep.providerId,
        model: rep.model,
        tier: rep.tier,
        resolvedTier: rep.resolvedTier,
        elapsedMs: rep.elapsedMs,
        planText: rep.planText || "",
        planMeta: rep.planText ? { providerId: rep.providerId, model: rep.model, elapsedMs: 140 } : null,
        suggestedTags: Array.isArray(rep.suggestedTags) ? rep.suggestedTags : [],
        timestamp: rep.timestamp || new Date().toISOString().slice(11, 16),
      });
      state.busy = false;
      setStatus("Simulated offline reply ($0.00) · Click Clear Demo anytime to use your live provider.", false);
      render();
      const box = document.getElementById("zao-transcript");
      if (box) box.scrollTop = box.scrollHeight;
      return;
    }

    state.messages.push({ role: "user", content: displayPrompt, timestamp: new Date().toISOString().slice(11, 16) });
    state.busy = true;
    const bpSnap = state.activeBlueprint;
    setStatus("Running " + getActiveTargetPreview().label + "…", false);
    state.promptText = "";
    render();

    try {
      const historyTurns = [];
      for (let i = 0; i < state.messages.length - 1; i += 2) {
        const u = state.messages[i];
        const a = state.messages[i + 1];
        if (u && a && u.role === "user" && a.role === "assistant" && !a.isError) {
          historyTurns.push({ providerId: a.providerId, prompt: u.content, reply: a.content });
        }
      }
      const res = await api.runQuery({
        prompt: compiled,
        zoteroContextText: state.contextText,
        selectionText: state.selectionText,
        suiteContext: {
          objectives: state.includeObjectives ? state.suiteCtx.objectivesText : "",
          objectiveCount: state.includeObjectives ? state.suiteCtx.objectiveCount : 0,
          palette: state.includePalette ? state.suiteCtx.paletteText : "",
        },
        history: historyTurns,
        blueprint: bpSnap,
        activeProvider: state.provider,
        activeModel: state.model,
        tier: state.tierMode,
        twoPhaseOrchestrate: state.twoPhaseOrchestrate,
      });
      if (res && res.ok) {
        state.messages.push({
          role: "assistant",
          content: res.text,
          providerId: res.providerId,
          model: res.model,
          tier: res.tier,
          resolvedTier: res.resolvedTier,
          elapsedMs: res.elapsedMs,
          planText: res.planText || "",
          planMeta: res.planMeta || null,
          blueprintCmd: bpSnap ? bpSnap.cmd : "",
          suggestedTags: zCore ? zCore.extractSuggestedTags(res.text) : [],
          timestamp: new Date().toISOString().slice(11, 16),
        });
        setStatus("Completed in " + res.elapsedMs + " ms via " + res.providerId + " · " + res.model, false);
      } else {
        state.messages.push({
          role: "assistant",
          isError: true,
          content: (res && res.error) || "Unknown provider error.",
          providerId: (res && res.providerId) || state.provider,
          model: (res && res.model) || state.model,
          timestamp: new Date().toISOString().slice(11, 16),
        });
        setStatus((res && res.error) || "Request failed.", true);
      }
    } catch (e) {
      const msg = String((e && e.message) || e);
      state.messages.push({ role: "assistant", isError: true, content: msg, providerId: state.provider, model: state.model });
      setStatus(msg, true);
    } finally {
      state.busy = false;
      render();
      const box = document.getElementById("zao-transcript");
      if (box) box.scrollTop = box.scrollHeight;
    }
  }

  async function saveTurnAsNote(msg, idx) {
    const api = getApi();
    if (!api || !msg) return;
    try {
      const title = msg.blueprintCmd
        ? "Organon " + msg.blueprintCmd + (state.groundedItems[0] ? " — " + state.groundedItems[0].title : "")
        : state.groundedItems[0]
          ? "Organon — " + state.groundedItems[0].title
          : "Atelier Organon Synthesis";
      const res = await api.saveOutputAsZoteroNote({
        markdown: msg.content,
        items: state.groundedItems,
        collectionID: state.collectionID,
        title,
        providerId: msg.providerId,
        model: msg.model,
        blueprintCmd: msg.blueprintCmd || "",
      });
      if (res && res.ok) {
        state.savedNotes.add(idx);
        setStatus("Saved Zotero note (" + res.tags.join(", ") + ").", false);
        render();
      }
    } catch (e) {
      setStatus("Could not save note: " + String((e && e.message) || e), true);
      render();
    }
  }

  async function applyCheckedTags(idx) {
    const api = getApi();
    if (!api) return;
    const set = state.tagDrafts.get(idx);
    const chosen = set ? [...set] : [];
    const itemIDs = state.groundedItems.map((it) => it.itemID).filter(Boolean);
    if (!chosen.length || !itemIDs.length) return;
    try {
      const res = await api.applyTagsToItems(itemIDs, chosen);
      setStatus("Added " + res.addedTags + " tag(s) across " + res.updatedItems + " item(s).", false);
      render();
    } catch (e) {
      setStatus("Tag write-back failed: " + String((e && e.message) || e), true);
      render();
    }
  }

  // ── Safe Pure-DOM Markdown Renderer ──────────────────────────────────────

  function tokenizeInlineFallback(text) {
    const src = String(text || "");
    const tokens = [];
    const re = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\[[^\]]+\]\([^)\s]+\))/g;
    let last = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      if (m.index > last) tokens.push({ type: "text", text: src.slice(last, m.index) });
      const raw = m[0];
      if (raw.startsWith("`") && raw.endsWith("`")) tokens.push({ type: "code", text: raw.slice(1, -1) });
      else if (raw.startsWith("**") && raw.endsWith("**")) tokens.push({ type: "strong", text: raw.slice(2, -2) });
      else if (raw.startsWith("*") && raw.endsWith("*")) tokens.push({ type: "em", text: raw.slice(1, -1) });
      else if (raw.startsWith("[")) {
        const sep = raw.indexOf("](");
        const label = raw.slice(1, sep);
        const rawUrl = raw.slice(sep + 2, -1);
        const safeUrl = zCore && typeof zCore.sanitizeHref === "function" ? zCore.sanitizeHref(rawUrl) : (/^(?:zotero|https?):\/\//i.test(rawUrl) ? rawUrl : "");
        if (safeUrl) tokens.push({ type: "link", text: label, href: safeUrl });
        else tokens.push({ type: "text", text: label });
      }
      last = m.index + raw.length;
    }
    if (last < src.length) tokens.push({ type: "text", text: src.slice(last) });
    return tokens;
  }

  function splitMarkdownTableRow(line) {
    if (zCore && typeof zCore.splitTableCells === "function") return zCore.splitTableCells(line);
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

  function appendInlineNodes(doc, parent, text, depth) {
    const curDepth = Number(depth) || 0;
    const tokens =
      zCore && typeof zCore.parseInlineMarkdownTokens === "function"
        ? zCore.parseInlineMarkdownTokens(text)
        : tokenizeInlineFallback(text);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.type === "code") {
        parent.appendChild(el(doc, "code", "zao-inline-code", tok.text));
      } else if (tok.type === "strong") {
        const st = el(doc, "strong", "");
        if (curDepth < 3 && /[`*\[]/.test(tok.text)) appendInlineNodes(doc, st, tok.text, curDepth + 1);
        else st.textContent = tok.text;
        parent.appendChild(st);
      } else if (tok.type === "em") {
        const em = el(doc, "em", "");
        if (curDepth < 3 && /[`*\[]/.test(tok.text)) appendInlineNodes(doc, em, tok.text, curDepth + 1);
        else em.textContent = tok.text;
        parent.appendChild(em);
      } else if (tok.type === "link") {
        const a = el(doc, "span", "zao-link");
        if (curDepth < 3 && /[`*]/.test(tok.text)) appendInlineNodes(doc, a, tok.text, curDepth + 1);
        else a.textContent = tok.text;
        a.setAttribute("role", "link");
        a.setAttribute("title", tok.href);
        a.addEventListener("click", () => {
          const api = getApi();
          if (api) api.openZoteroUri(tok.href);
        });
        parent.appendChild(a);
      } else {
        parent.appendChild(doc.createTextNode(tok.text));
      }
    }
  }

  function renderMarkdownBlock(doc, markdown) {
    const wrap = el(doc, "div", "zao-md");
    const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
    const isDiv = (l) => /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(String(l || ""));
    const cells = (l) => splitMarkdownTableRow(l);

    let i = 0;
    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) { i += 1; continue; }

      if (trimmed.startsWith("```")) {
        const codeLines = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        const pre = el(doc, "pre", "");
        pre.appendChild(el(doc, "code", "", codeLines.join("\n")));
        wrap.appendChild(pre);
        continue;
      }

      const hm = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (hm) {
        const h = el(doc, "h" + hm[1].length, "");
        appendInlineNodes(doc, h, hm[2].trim());
        wrap.appendChild(h);
        i += 1;
        continue;
      }

      if (trimmed.startsWith(">")) {
        const bq = el(doc, "blockquote", "");
        const qLines = [];
        while (i < lines.length && lines[i].trim().startsWith(">")) {
          qLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i += 1;
        }
        qLines.forEach((ql, qi) => {
          if (qi > 0) bq.appendChild(el(doc, "br", ""));
          appendInlineNodes(doc, bq, ql);
        });
        wrap.appendChild(bq);
        continue;
      }

      if (trimmed.includes("|") && i + 1 < lines.length && isDiv(lines[i + 1])) {
        const tbl = el(doc, "table", "");
        const thead = el(doc, "thead", "");
        const htr = el(doc, "tr", "");
        cells(trimmed).forEach((c) => {
          const th = el(doc, "th", "");
          appendInlineNodes(doc, th, c);
          htr.appendChild(th);
        });
        thead.appendChild(htr);
        tbl.appendChild(thead);
        const tbody = el(doc, "tbody", "");
        i += 2;
        while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim().length > 0) {
          const tr = el(doc, "tr", "");
          cells(lines[i]).forEach((c) => {
            const td = el(doc, "td", "");
            appendInlineNodes(doc, td, c);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
          i += 1;
        }
        tbl.appendChild(tbody);
        wrap.appendChild(tbl);
        continue;
      }

      if (/^[-*]\s+/.test(trimmed)) {
        const ul = el(doc, "ul", "");
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          const li = el(doc, "li", "");
          appendInlineNodes(doc, li, lines[i].trim().replace(/^[-*]\s+/, ""));
          ul.appendChild(li);
          i += 1;
        }
        wrap.appendChild(ul);
        continue;
      }

      if (/^\d+\.\s+/.test(trimmed)) {
        const ol = el(doc, "ol", "");
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          const li = el(doc, "li", "");
          appendInlineNodes(doc, li, lines[i].trim().replace(/^\d+\.\s+/, ""));
          ol.appendChild(li);
          i += 1;
        }
        wrap.appendChild(ol);
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        wrap.appendChild(el(doc, "hr", ""));
        i += 1;
        continue;
      }

      const p = el(doc, "p", "");
      const pLines = [];
      while (
        i < lines.length &&
        lines[i].trim().length > 0 &&
        !lines[i].trim().startsWith("```") &&
        !/^(#{1,3})\s+/.test(lines[i].trim()) &&
        !lines[i].trim().startsWith(">") &&
        !/^[-*]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !(lines[i].trim().includes("|") && i + 1 < lines.length && isDiv(lines[i + 1]))
      ) {
        pLines.push(lines[i].trim());
        i += 1;
      }
      pLines.forEach((pl, pi) => {
        if (pi > 0) p.appendChild(el(doc, "br", ""));
        appendInlineNodes(doc, p, pl);
      });
      wrap.appendChild(p);
    }
    return wrap;
  }

  function loadDemoThread() {
    if (!oCore || typeof oCore.buildDemoWorkbenchThread !== "function") {
      setStatus("Offline demo helper unavailable in organon-core.js.", true);
      render();
      return;
    }
    const demo = oCore.buildDemoWorkbenchThread();
    state.isDemoMode = true;
    state.demoChips = Array.isArray(demo.contextChips) ? demo.contextChips.slice() : [];
    state.demoPrompts = Array.isArray(demo.suggestedPrompts) ? demo.suggestedPrompts.slice() : [];
    state.messages = (demo.messages || []).map((m) => Object.assign({}, m));
    if (state.demoPrompts.length && !state.promptText.trim()) {
      state.promptText = state.demoPrompts[0].prompt;
    }
    state.savedNotes.clear();
    state.tab = "workbench";
    setStatus("Loaded $0.00 Offline Demo Thread — click Send or pick a suggested prompt chip (zero API calls).", false);
    render();
  }

  function loadSampleSynthesisThread() {
    state.isDemoMode = true;
    state.demoChips = [
      "@newman2019 · The Psychology of Authenticity",
      "@lincoln1985 · Naturalistic Inquiry",
      "9-Slot Taxonomy Palette ($0.00 Sample)",
    ];
    const baseDemo = oCore && typeof oCore.buildDemoWorkbenchThread === "function"
      ? oCore.buildDemoWorkbenchThread()
      : null;
    state.demoPrompts = baseDemo && Array.isArray(baseDemo.suggestedPrompts)
      ? baseDemo.suggestedPrompts.slice()
      : [];
    const nowHm = new Date().toISOString().slice(11, 16);
    state.messages = [
      {
        role: "user",
        content: "/compare-selected — Synthesize custodial provenance vs. constructivist trustworthiness across @newman2019 and @lincoln1985",
        timestamp: nowHm,
      },
      {
        role: "assistant",
        providerId: "offline-sample",
        model: "🧪 Sample ($0.00 Offline Demo)",
        tier: "frontier",
        resolvedTier: "frontier",
        elapsedMs: 95,
        planText: "1. Contrast historical/contagion provenance cues (@newman2019) with naturalistic trustworthiness criteria (@lincoln1985).\n2. Anchor every claim to page-level [p. X | @citekey] locators for downstream Citation Provenance (L4) verification.",
        planMeta: { providerId: "offline-sample", model: "🧪 Sample ($0.00)", elapsedMs: 35 },
        content: [
          "### Multi-Paper Sample Synthesis (`$0.00` Offline Demo · Zero API Key)",
          "",
          "- **Historical Contagion & Provenance Lineage:** Evaluators construct perceived authenticity by tracing unbroken custodial lineage back to the creator's origin point `[p. 14 | @newman2019]`.",
          "- **Constructivist Trustworthiness & Auditability:** Qualitative credibility and confirmability rest on transparent audit trails linking analytic interpretations directly to source records `[p. 8 | @lincoln1985]`.",
          "",
          "| Dimension | `@newman2019` | `@lincoln1985` |",
          "| :--- | :--- | :--- |",
          "| Core Mechanism | Origin lineage & historical provenance (`@newman2019`, p. 14) | Dependability & confirmability audit trail (`@lincoln1985`, p. 8) |",
          "| Suite Handoff | L2 Taxonomy Slot 4 (Evidence) | L1.5 Reflexive Memo & L4 Quote Verification |",
          "",
          "> *Sample synthesis thread loaded locally at `$0.00` with zero network traffic. Test `💾 Save Thread`, `📂 Threads`, or `🎁 + Share Kit` immediately.*",
        ].join("\n"),
        suggestedTags: ["#authenticity/provenance", "#methodology/trustworthiness"],
        timestamp: nowHm,
      },
    ];
    state.savedNotes.clear();
    state.tab = "workbench";
    setStatus("Loaded 🧪 Sample Synthesis Thread ($0.00 · Zero API Key) — test 💾 Save Thread, 📂 Threads, or 🎁 + Share Kit.", false);
    render();
  }

  function clearDemoThread() {
    state.isDemoMode = false;
    state.demoChips = [];
    state.demoPrompts = [];
    state.promptText = "";
    state.messages = [];
    state.savedNotes.clear();
    setStatus("Cleared Atelier Organon Offline Demo.", false);
    render();
  }

  // ── Blueprint Studio Helpers ─────────────────────────────────────────────

  function getBlueprintsList() {
    const api = getApi();
    if (api && typeof api.getAllBlueprints === "function") return api.getAllBlueprints();
    return zCore ? zCore.ZOTERO_BLUEPRINTS.slice() : [];
  }

  function ensureStudioDraft() {
    const list = getBlueprintsList();
    if (!state.studioDraft) {
      const first = list[0] || (bpCore ? bpCore.createEmptyBlueprint() : null);
      if (first) {
        state.studioSelectedId = first.id;
        state.studioDraft = JSON.parse(JSON.stringify(first));
      }
    }
  }

  function saveStudioDraft() {
    const api = getApi();
    if (!api || !state.studioDraft) return;
    const draft = JSON.parse(JSON.stringify(state.studioDraft));
    if (!draft.cmd.startsWith("/")) draft.cmd = "/" + draft.cmd;
    delete draft.builtInZotero;
    const custom = api.getCustomBlueprints().slice();
    const idx = custom.findIndex((b) => b.id === draft.id);
    if (idx >= 0) custom[idx] = draft;
    else {
      if (draft.id.startsWith("zb-") || draft.id.startsWith("sp-")) {
        draft.id = "cust-" + Math.random().toString(36).slice(2, 9);
        draft.cmd = draft.cmd + "-custom";
      }
      custom.push(draft);
    }
    api.saveCustomBlueprints(custom);
    state.studioSelectedId = draft.id;
    state.studioDraft = draft;
    setStatus("Saved custom blueprint " + draft.cmd + ".", false);
    render();
  }

  function deleteStudioCustom() {
    const api = getApi();
    if (!api || !state.studioDraft) return;
    const custom = api.getCustomBlueprints().filter((b) => b.id !== state.studioDraft.id);
    api.saveCustomBlueprints(custom);
    state.studioDraft = null;
    ensureStudioDraft();
    setStatus("Removed custom blueprint.", false);
    render();
  }

  function exportStudioPack() {
    if (!bpCore) return;
    const api = getApi();
    const custom = api ? api.getCustomBlueprints() : [];
    const payload = custom.length ? custom : (state.studioDraft ? [state.studioDraft] : []);
    const pack = bpCore.exportBlueprintPack(payload, { name: "Atelier Organon Zotero Pack" });
    const json = JSON.stringify(pack, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElementNS(XHTML_NS, "a");
    a.setAttribute("href", url);
    a.setAttribute("download", "atelier-organon-blueprint-pack.json");
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("Exported ao-blueprint-pack-v1 JSON pack (" + payload.length + " blueprint(s)).", false);
    render();
  }

  async function stageStudioPackInShareKit() {
    if (!bpCore) return;
    const z = getZotero();
    const pgz =
      (typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null) ||
      (typeof window !== "undefined" && window.AporiaPipelineGuideZotero) ||
      (z && z.AporiaPipelineGuideZotero);
    const stageFn = z && z.TaxonomyTriage && z.TaxonomyTriage.api && z.TaxonomyTriage.api.stageAssetsInShareKit;
    if ((!pgz || typeof pgz.stageZoteroShareKitAssets !== "function") && typeof stageFn !== "function") {
      setStatus("Share Kit Cart runtime unavailable.", true);
      render();
      return;
    }
    const api = getApi();
    const custom = api ? api.getCustomBlueprints() : [];
    const payload = state.studioDraft ? [state.studioDraft] : custom;
    const pack = bpCore.exportBlueprintPack(payload, { name: "Atelier Organon Zotero Pack" });
    const rawJson = JSON.stringify(pack, null, 2);
    const safeJson = pgz && typeof pgz.scrubZoteroText === "function" ? pgz.scrubZoteroText(rawJson) : rawJson;
    const dateISO = new Date().toISOString().slice(0, 10);
    const slug = String((state.studioDraft && state.studioDraft.cmd) || "blueprint_pack").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+/, "");
    const entries = [
      {
        id: `ext_organon_bp_${slug}_${dateISO}`,
        title: `Organon Blueprint Pack — ${slug}`,
        fileName: `Organon_Blueprint_${slug}_${dateISO}.json`,
        ext: ".json",
        stageId: "l5",
        sourceLabel: "Atelier Organon",
        content: safeJson,
        tags: ["#atelier-organon", "#blueprint-pack"],
      },
    ];
    try {
      if (pgz && typeof pgz.stageZoteroShareKitAssets === "function") {
        await pgz.stageZoteroShareKitAssets(window, entries, {
          stageId: "l5",
          sourceLabel: "Atelier Organon",
          openShareTab: false,
        });
      } else {
        await stageFn(entries, { parentWin: window, openShareTab: false });
      }
      setStatus("🎁 Staged Organon Blueprint Pack (.json) in 🛒 Colleague Share Kit.", false);
    } catch (e) {
      setStatus("Share Kit staging failed: " + (e.message || e), true);
    }
    render();
  }

  function detectWrongStudioPackBinaryOrExt(fileName, headBytes) {
    const lower = String(fileName || "").trim().toLowerCase();
    if (lower.endsWith(".qdpx")) {
      return "This is a REFI-QDA project archive (.qdpx), not an Organon Blueprint Pack (.json). Import .qdpx codebooks in Command Center → Share & Diff or Qualitative Studio.";
    }
    if (lower.endsWith(".docx") || lower.endsWith(".odt")) {
      return "This is a word-processor manuscript (.docx/.odt), not an Organon Blueprint Pack (.json). Audit manuscripts in Citation Provenance or Evidence Loom.";
    }
    if (lower.endsWith(".zip")) {
      return "This is a ZIP archive (.zip), not an Organon Blueprint Pack (.json). Open Colleague Share Kit .zip archives in Command Center → Share & Diff.";
    }
    if (lower.endsWith(".pdf")) {
      return "This is a PDF document (.pdf), not an Organon Blueprint Pack (.json). Choose a .json file exported from Visual Blueprint Studio.";
    }
    if (headBytes && headBytes.length >= 4) {
      if (headBytes[0] === 0x50 && headBytes[1] === 0x4b && (headBytes[2] === 0x03 || headBytes[2] === 0x05 || headBytes[2] === 0x07)) {
        return "This is a binary ZIP archive (.zip / .qdpx / .docx), not an Organon Blueprint Pack (.json). Open Share Kit .zip files in Command Center → Share & Diff, .qdpx in Qualitative Studio, or .docx in Citation Provenance.";
      }
      if (headBytes.length >= 5 && headBytes[0] === 0x25 && headBytes[1] === 0x50 && headBytes[2] === 0x44 && headBytes[3] === 0x46 && headBytes[4] === 0x2d) {
        return "This is a PDF document (.pdf), not an Organon Blueprint Pack (.json). Choose a .json file exported from Visual Blueprint Studio.";
      }
      for (let i = 0; i < headBytes.length; i++) {
        if (headBytes[i] === 0x00) {
          return "Selected file is binary data, not a UTF-8 JSON Blueprint Pack (.json). Choose a .json file exported from Visual Blueprint Studio.";
        }
      }
    }
    return "";
  }

  function importStudioPack(file) {
    if (!file || !bpCore) return;
    const api = getApi();
    if (!api) return;
    const extErr = detectWrongStudioPackBinaryOrExt(file.name, null);
    if (extErr) {
      setStatus("Import failed: " + extErr, true);
      render();
      return;
    }
    const readTextPayload = () => {
      const reader = new FileReader();
      reader.onerror = () => {
        setStatus("Import failed: Could not read file as UTF-8 JSON text. Choose a valid Organon Blueprint Pack (.json).", true);
        render();
      };
      reader.onload = () => {
        let res;
        try {
          res = bpCore.importBlueprintPack(String(reader.result || ""));
        } catch (err) {
          setStatus("Import failed: " + String((err && err.message) || "Malformed Blueprint Pack (.json)."), true);
          render();
          return;
        }
        if (!res.ok) {
          setStatus("Import failed: " + res.error, true);
          render();
          return;
        }
        const existing = api.getCustomBlueprints().slice();
        for (let i = 0; i < res.blueprints.length; i++) {
          const bp = res.blueprints[i];
          const idx = existing.findIndex((x) => x.id === bp.id || x.cmd === bp.cmd);
          if (idx >= 0) existing[idx] = bp;
          else existing.push(bp);
        }
        api.saveCustomBlueprints(existing);
        if (res.blueprints[0]) {
          state.studioSelectedId = res.blueprints[0].id;
          state.studioDraft = JSON.parse(JSON.stringify(res.blueprints[0]));
        }
        setStatus("Imported " + res.blueprints.length + " blueprint(s) from " + res.name + ".", false);
        render();
      };
      try {
        reader.readAsText(file);
      } catch (_) {
        setStatus("Import failed: Could not decode selected file as text. Choose an Organon Blueprint Pack (.json).", true);
        render();
      }
    };

    if (typeof file.slice === "function") {
      try {
        const probeReader = new FileReader();
        probeReader.onerror = () => {
          setStatus("Import failed: Could not inspect selected file. Choose a valid Organon Blueprint Pack (.json).", true);
          render();
        };
        probeReader.onload = () => {
          const buf = probeReader.result;
          const bytes = buf ? new Uint8Array(buf) : null;
          const magicErr = detectWrongStudioPackBinaryOrExt(file.name, bytes);
          if (magicErr) {
            setStatus("Import failed: " + magicErr, true);
            render();
            return;
          }
          readTextPayload();
        };
        probeReader.readAsArrayBuffer(file.slice(0, 16));
        return;
      } catch (_) {}
    }
    readTextPayload();
  }

  // ── Renderers ────────────────────────────────────────────────────────────

  function renderWorkbench(doc, root) {
    const api = getApi();
    const bps = getBlueprintsList();

    // Command Action Bezel (1:1 parity with Obsidian OrganonView .ao-cmd-bezel)
    const cmdBezel = el(doc, "div", "zao-cmd-bezel");
    const cmdMeta = el(doc, "div", "zao-cmd-meta");
    cmdMeta.appendChild(el(doc, "span", "zao-cmd-kicker", "THREAD & SHARE"));
    cmdMeta.appendChild(
      el(
        doc,
        "span",
        "zao-cmd-bp-readout" + (state.activeBlueprint ? " is-active" : ""),
        state.activeBlueprint ? state.activeBlueprint.cmd : bps.length + " blueprints"
      )
    );
    const openStudioQuickBtn = el(doc, "button", "zao-cmd-studio-link", "Studio ↗");
    openStudioQuickBtn.setAttribute("type", "button");
    openStudioQuickBtn.setAttribute("title", "Open Visual Blueprint Studio (build, reorder, and share templates)");
    openStudioQuickBtn.addEventListener("click", () => {
      state.tab = "studio";
      render();
    });
    cmdMeta.appendChild(openStudioQuickBtn);
    cmdBezel.appendChild(cmdMeta);

    const cmdRight = el(doc, "div", "zao-cmd-rail");
    const sampleThreadBtn = el(doc, "button", "zao-btn is-sm" + (state.isDemoMode ? " is-active" : ""), state.isDemoMode ? "🧪 Sample Active" : "🧪 Sample");
    sampleThreadBtn.setAttribute("title", "Load a $0.00 offline multi-paper sample synthesis thread ([p. 14 | @newman2019], [p. 8 | @lincoln1985]) with zero API key");
    sampleThreadBtn.addEventListener("click", () => {
      if (state.isDemoMode) clearDemoThread();
      else loadSampleSynthesisThread();
    });
    cmdRight.appendChild(sampleThreadBtn);

    const saveThreadBtn = el(doc, "button", "zao-btn is-sm", "💾 Save Thread");
    saveThreadBtn.setAttribute("title", "Save current synthesis thread to local history & copy privacy-scrubbed Markdown");
    saveThreadBtn.addEventListener("click", () => {
      if (!state.messages.length) {
        setStatus("Run or load a synthesis thread first before saving.", true);
        render();
        return;
      }
      const formatted = formatCurrentThreadMarkdown();
      const nextEntry = {
        id: "thr-" + Date.now(),
        title: formatted.title,
        savedAt: new Date().toISOString().replace("T", " ").slice(0, 16),
        messages: JSON.parse(JSON.stringify(state.messages)),
      };
      persistSavedThreadsToPrefs([nextEntry, ...state.savedThreads]);
      try { navigator.clipboard.writeText(formatted.markdown); } catch (_) {}
      setStatus(`Saved thread "${formatted.title}" (${state.savedThreads.length} in history) & copied Markdown.`, false);
      render();
    });
    cmdRight.appendChild(saveThreadBtn);

    const pgz =
      (typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null) ||
      (typeof window !== "undefined" && window.AporiaPipelineGuideZotero) ||
      (getZotero() && getZotero().AporiaPipelineGuideZotero);

    const shareThreadBtn = el(doc, "button", "zao-btn is-sm zao-btn-with-ico");
    shareThreadBtn.setAttribute("type", "button");
    if (pgz && typeof pgz.bindZoteroShareKitToggle === "function") {
      pgz.bindZoteroShareKitToggle(doc, shareThreadBtn, {
        labelIdle: "🎁 + Share Kit",
        labelLoaded: "✓ Share Kit",
        tipIdle: "Stage privacy-scrubbed synthesis thread (.md) directly into the Colleague Share Kit Cart",
        tipLoaded: "Synthesis thread staged in Colleague Share Kit — click again to unload",
        matchItem: (it) => Boolean(it && String(it.id || "").startsWith("ext_organon_thread_")),
        buildAssets: () => {
          if (!state.messages.length) {
            setStatus("Run or load a synthesis thread first before staging into Share Kit.", true);
            render();
            return [];
          }
          const formatted = formatCurrentThreadMarkdown();
          const slug = formatted.title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 48);
          return [
            {
              id: `ext_organon_thread_${slug}`,
              title: formatted.title,
              fileName: `${slug}.md`,
              ext: ".md",
              stageId: "l5-ai",
              sourceLabel: "Atelier Organon",
              content: formatted.markdown,
              tags: ["#atelier-organon", "#synthesis-thread"],
            },
          ];
        },
        sourcePluginId: "zotero-atelier-organon@asstrole",
        sourcePluginName: "Atelier Organon (Zotero)",
        stageId: "l5-ai",
        onToggled: (loaded) => {
          if (loaded) setStatus("🎁 Staged Organon synthesis thread (.md) in 🛒 Colleague Share Kit.", false);
          else setStatus("Removed Organon synthesis thread from Colleague Share Kit.", false);
        },
      });
    } else {
      appendGiftIconLabel(doc, shareThreadBtn, "+ Share Kit");
      shareThreadBtn.setAttribute("title", "Stage privacy-scrubbed synthesis thread (.md) directly into the Colleague Share Kit Cart");
    }
    cmdRight.appendChild(shareThreadBtn);

    const histBtn = el(doc, "button", "zao-btn is-sm" + (state.showThreadsDrawer ? " is-active" : ""), `📂 Threads (${state.savedThreads.length})`);
    histBtn.setAttribute("title", "Load or manage saved synthesis threads");
    histBtn.addEventListener("click", () => {
      state.showThreadsDrawer = !state.showThreadsDrawer;
      render();
    });
    cmdRight.appendChild(histBtn);

    const freshBtn = el(doc, "button", "zao-btn is-sm", "+ New");
    freshBtn.setAttribute("title", "Start a new blank thread");
    freshBtn.addEventListener("click", () => {
      state.messages = [];
      state.tagDrafts.clear();
      state.savedNotes.clear();
      state.promptText = "";
      setStatus("Started fresh thread.", false);
      render();
    });
    cmdRight.appendChild(freshBtn);
    cmdBezel.appendChild(cmdRight);
    root.appendChild(cmdBezel);

    if (state.showThreadsDrawer) {
      const histBox = el(doc, "div", "zao-panel zao-threads-drawer");
      const hTop = el(doc, "div", "zao-row");
      hTop.style.justifyContent = "space-between";
      hTop.appendChild(el(doc, "strong", "", `Saved Synthesis Threads (${state.savedThreads.length}/25)`));
      const closeHist = el(doc, "button", "zao-btn is-sm", "Close ×");
      closeHist.addEventListener("click", () => { state.showThreadsDrawer = false; render(); });
      hTop.appendChild(closeHist);
      histBox.appendChild(hTop);
      if (!state.savedThreads.length) {
        histBox.appendChild(el(doc, "div", "zao-sub", "No saved threads yet. Click 💾 Save Thread during any session to store it locally."));
      } else {
        for (let ti = 0; ti < state.savedThreads.length; ti++) {
          const th = state.savedThreads[ti];
          const tr = el(doc, "div", "zao-row zao-thread-row");
          tr.appendChild(el(doc, "span", "", `${th.title} · ${th.savedAt || ""} (${(th.messages || []).length} turns)`));
          const tActs = el(doc, "div", "zao-row");
          const ld = el(doc, "button", "zao-btn is-sm is-primary", "Load");
          ld.addEventListener("click", () => {
            state.messages = Array.isArray(th.messages) ? JSON.parse(JSON.stringify(th.messages)) : [];
            state.showThreadsDrawer = false;
            state.isDemoMode = false;
            setStatus(`Loaded saved thread "${th.title}".`, false);
            render();
          });
          tActs.appendChild(ld);
          const rm = el(doc, "button", "zao-btn is-sm", "Delete");
          rm.addEventListener("click", () => {
            const next = state.savedThreads.filter((x) => x.id !== th.id);
            persistSavedThreadsToPrefs(next);
            render();
          });
          tActs.appendChild(rm);
          tr.appendChild(tActs);
          histBox.appendChild(tr);
        }
      }
      root.appendChild(histBox);
    }

    // Context Grounding Strip
    const ctxPanel = el(doc, "div", "zao-panel");
    const ctxRow = el(doc, "div", "zao-row");
    const syncBtn = el(doc, "button", "zao-btn is-sm is-accent", "↻ Sync Selection");
    syncBtn.addEventListener("click", () => refreshGrounding());
    ctxRow.appendChild(syncBtn);

    const summaryText = state.groundedItems.length
      ? state.groundedItems.length === 1
        ? state.groundedItems[0].title.slice(0, 68)
        : state.groundedItems.length + " grounded items"
      : state.collectionName
        ? "Collection: " + state.collectionName
        : "No Zotero items grounded";
    ctxRow.appendChild(el(doc, "span", "zao-sub", summaryText));

    const toggleChip = (label, active, onClick, contextDesc) => {
      const desc = contextDesc || "AI prompt context";
      const tip = active
        ? `${label}: ON (included in ${desc}) — click to exclude`
        : `${label}: OFF (excluded from ${desc}) — click to include`;
      if (pgz && typeof pgz.createZoteroAvionicsRocker === "function") {
        const rk = pgz.createZoteroAvionicsRocker(doc, {
          cls: "zao-toggle-chip",
          compact: true,
          label,
          value: Boolean(active),
          onLabel: "ON",
          offLabel: "OFF",
          title: tip,
          onChange: () => onClick(),
        });
        if (rk) {
          ctxRow.appendChild(rk);
          return;
        }
      }
      const c = el(doc, "button", "zao-chip zao-toggle-chip" + (active ? " is-on" : " is-off"));
      c.setAttribute("type", "button");
      c.setAttribute("aria-pressed", active ? "true" : "false");
      c.setAttribute("title", tip);
      const led = el(doc, "span", "zao-chip-led", active ? "●" : "○");
      led.setAttribute("aria-hidden", "true");
      c.appendChild(led);
      c.appendChild(doc.createTextNode(label + " | " + (active ? "ON" : "OFF")));
      c.addEventListener("click", onClick);
      ctxRow.appendChild(c);
    };
    const regroundCurrent = () => {
      if (state.groundedItems.length) {
        const z = getZotero();
        refreshGrounding(state.groundedItems.map((x) => z && z.Items.get(x.itemID)).filter(Boolean));
      } else {
        refreshGrounding();
      }
    };
    toggleChip("Fulltext", state.includeFulltext, () => { state.includeFulltext = !state.includeFulltext; regroundCurrent(); });
    toggleChip("Highlights", state.includeAnnotations, () => { state.includeAnnotations = !state.includeAnnotations; regroundCurrent(); });
    toggleChip("Notes", state.includeNotes, () => { state.includeNotes = !state.includeNotes; regroundCurrent(); });
    if (state.suiteCtx.hasTriage) {
      toggleChip("Objectives (" + state.suiteCtx.objectiveCount + ")", state.includeObjectives, () => { state.includeObjectives = !state.includeObjectives; render(); });
      toggleChip("Palette (" + state.suiteCtx.slotCount + ")", state.includePalette, () => { state.includePalette = !state.includePalette; render(); });
    }
    if (state.selectionText) {
      const selChip = el(doc, "button", "zao-chip is-warn", "Passage (" + state.selectionText.length + " chars) ×");
      selChip.addEventListener("click", () => { state.selectionText = ""; render(); });
      ctxRow.appendChild(selChip);
    }
    const estTok = estimateCurrentContextTokens();
    const tokPill = el(doc, "span", "zao-token-pill", `~${estTok.toLocaleString()} tok`);
    tokPill.setAttribute("title", "Estimated grounded Zotero context + prompt token budget");
    ctxRow.appendChild(tokPill);
    const guardPill = el(doc, "span", "zao-guard-pill", "PLAN · Guarded Note Write-Back");
    guardPill.setAttribute("title", "100% read-only inference until you explicitly click Save as Zotero Note or Apply Checked Tags");
    ctxRow.appendChild(guardPill);
    ctxPanel.appendChild(ctxRow);

    // Routing Bar
    const routeRow = el(doc, "div", "zao-row");
    const list = oCore ? oCore.PROVIDER_LIST : [];
    const provOpts = list.map((p) => ({
      value: p.id,
      label: p.label,
      badge: p.kind === "cli" ? "CLI" : p.id === "ollama" || p.id === "lmstudio" ? "LOCAL" : "HTTP",
      desc: p.kind === "cli" ? "Local Desktop CLI runner" : p.baseURL || "",
    }));
    const onProviderPicked = (nextPid) => {
      state.provider = nextPid;
      state.customModelInputOpen = false;
      const preset = oCore ? oCore.getProviderPreset(state.provider) : null;
      state.model = preset ? (preset.defaultModel || "") : state.model;
      if (api) {
        api.setPref("provider", state.provider);
        api.setPref("model", state.model);
      }
      render();
    };
    if (pgz && typeof pgz.createZoteroAvionicsSelect === "function") {
      const provSel = pgz.createZoteroAvionicsSelect(doc, {
        cls: "zao-select zao-prov-select",
        compact: true,
        kicker: "ENGINE",
        heading: "AI PROVIDER / CLI RUNNER",
        value: state.provider,
        options: provOpts,
        onChange: onProviderPicked,
      });
      if (provSel) routeRow.appendChild(provSel);
    }

    const models = oCore ? oCore.getDefaultModelsForProvider(state.provider) : [];
    const isCustomProvider = state.provider === "custom" || state.provider === "cli-custom" || !models.length;
    if (!isCustomProvider) {
      const modelOpts = models.map((m) => ({ value: m, label: m }));
      if (state.model && !models.includes(state.model)) {
        modelOpts.push({ value: state.model, label: state.model, badge: "ACTIVE" });
      }
      modelOpts.push({ value: "__custom__", label: "Custom…", badge: "SLUG", desc: "Enter a custom model slug" });
      const activeModelVal = state.customModelInputOpen ? "__custom__" : (state.model || (models[0] || "__custom__"));
      if (pgz && typeof pgz.createZoteroAvionicsSelect === "function") {
        const modelSel = pgz.createZoteroAvionicsSelect(doc, {
          cls: "zao-select zao-model-select",
          compact: true,
          kicker: "MODEL",
          heading: "ACTIVE MODEL",
          value: activeModelVal,
          options: modelOpts,
          allowUnlistedValue: true,
          onChange: (nextModel) => {
            if (nextModel === "__custom__") {
              state.customModelInputOpen = true;
              render();
              return;
            }
            state.customModelInputOpen = false;
            state.model = nextModel;
            if (api) api.setPref("model", state.model);
            render();
          },
        });
        if (modelSel) routeRow.appendChild(modelSel);
      }
    }

    if (isCustomProvider || state.customModelInputOpen) {
      const modelInp = el(doc, "input", "zao-input zao-model-input");
      modelInp.setAttribute("placeholder", "Custom model slug");
      modelInp.value = state.model;
      modelInp.addEventListener("change", () => {
        state.model = modelInp.value.trim();
        if (api) api.setPref("model", state.model);
        render();
      });
      routeRow.appendChild(modelInp);
    }

    const tiers = ["auto", "active", "fast", "frontier"];
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const lbl = t === "auto" ? "Auto" : t === "active" ? "Active" : t === "fast" ? "Fast" : "Frontier";
      const isTierOn = !state.twoPhaseOrchestrate && state.tierMode === t;
      const tb = el(doc, "button", "zao-btn is-sm" + (isTierOn ? " is-active" : ""), lbl);
      tb.setAttribute("type", "button");
      tb.setAttribute("aria-pressed", isTierOn ? "true" : "false");
      tb.addEventListener("click", () => {
        state.tierMode = t;
        state.twoPhaseOrchestrate = false;
        if (api) { api.setPref("tierMode", t); api.setPref("twoPhaseOrchestrate", false); }
        render();
      });
      routeRow.appendChild(tb);
    }
    const twoBtn = el(
      doc,
      "button",
      "zao-btn is-sm zao-toggle-btn" + (state.twoPhaseOrchestrate ? " is-on" : " is-off")
    );
    twoBtn.setAttribute("type", "button");
    twoBtn.setAttribute("aria-pressed", state.twoPhaseOrchestrate ? "true" : "false");
    twoBtn.setAttribute(
      "title",
      state.twoPhaseOrchestrate
        ? "2-Phase Orchestration: ON (Frontier plans → Fast executes) — click to turn OFF"
        : "2-Phase Orchestration: OFF — click to enable Frontier → Fast handoff"
    );
    const twoLed = el(doc, "span", "zao-chip-led", state.twoPhaseOrchestrate ? "●" : "○");
    twoLed.setAttribute("aria-hidden", "true");
    twoBtn.appendChild(twoLed);
    twoBtn.appendChild(doc.createTextNode("2-Phase"));
    twoBtn.addEventListener("click", () => {
      state.twoPhaseOrchestrate = !state.twoPhaseOrchestrate;
      if (api) api.setPref("twoPhaseOrchestrate", state.twoPhaseOrchestrate);
      render();
    });
    routeRow.appendChild(twoBtn);

    routeRow.appendChild(el(doc, "span", "zao-route-pill", getActiveTargetPreview().label));

    const prefBtn = el(doc, "button", "zao-btn is-sm", "⚙ Settings");
    prefBtn.addEventListener("click", () => api && api.openPreferencesPane());
    routeRow.appendChild(prefBtn);
    ctxPanel.appendChild(routeRow);

    // Quick Blueprint Chips (single-row ribbon by default; expandable to all 15)
    const bpRow = el(doc, "div", "zao-bp-ribbon-row");
    const bpBar = el(doc, "div", "zao-bp-bar" + (state.expandBlueprints ? " is-expanded" : ""));
    const quick = bps;
    if (state.activeBlueprint) {
      const clr = el(doc, "button", "zao-chip is-warn", "Clear " + state.activeBlueprint.cmd + " ×");
      clr.addEventListener("click", () => activateBlueprint(null));
      bpBar.appendChild(clr);
    }
    for (let i = 0; i < quick.length; i++) {
      const bp = quick[i];
      const isOn = Boolean(state.activeBlueprint && state.activeBlueprint.id === bp.id);
      const chip = el(doc, "button", "zao-chip" + (isOn ? " is-on" : ""), (bp.icon || "🧩") + " " + bp.cmd);
      chip.setAttribute("type", "button");
      chip.setAttribute("aria-pressed", isOn ? "true" : "false");
      chip.setAttribute("title", bp.desc || bp.title);
      chip.addEventListener("click", () => activateBlueprint(isOn ? null : bp));
      bpBar.appendChild(chip);
    }
    bpRow.appendChild(bpBar);
    if (quick.length > 5) {
      const expBpBtn = el(
        doc,
        "button",
        "zao-bp-expand-btn" + (state.expandBlueprints ? " is-on" : ""),
        state.expandBlueprints ? "Collapse ▴" : "All " + quick.length + " ▾"
      );
      expBpBtn.setAttribute("type", "button");
      expBpBtn.setAttribute("title", state.expandBlueprints ? "Collapse blueprint tray to single scrollable ribbon" : "Expand all " + quick.length + " blueprints");
      expBpBtn.addEventListener("click", () => {
        state.expandBlueprints = !state.expandBlueprints;
        render();
      });
      bpRow.appendChild(expBpBtn);
    }
    ctxPanel.appendChild(bpRow);

    // Blueprint Variable Inputs
    if (state.activeBlueprint && bpCore) {
      const vars = bpCore.extractVariablesFromBlueprint(state.activeBlueprint);
      if (vars.length) {
        const grid = el(doc, "div", "zao-var-grid");
        for (let i = 0; i < vars.length; i++) {
          const vn = vars[i];
          const f = el(doc, "div", "zao-var-field");
          f.appendChild(el(doc, "label", "zao-var-label", "{{" + vn + "}}"));
          const inp = el(doc, "input", "zao-input");
          inp.setAttribute("placeholder", "Value for " + vn);
          inp.value = state.varValues[vn] || "";
          inp.addEventListener("input", () => { state.varValues[vn] = inp.value; });
          f.appendChild(inp);
          grid.appendChild(f);
        }
        ctxPanel.appendChild(grid);
      }
    }

    root.appendChild(ctxPanel);

    if (state.isDemoMode) {
      const demoBanner = el(doc, "div", "zao-demo-banner");
      const copyBox = el(doc, "div", "zao-demo-copy");
      copyBox.appendChild(
        el(doc, "div", "zao-demo-title", "🧪 Demo Mode Active · $0.00 Offline Session (Context Chips · Fast vs. Frontier · Blueprint)")
      );
      if (state.demoChips.length) {
        const chipBar = el(doc, "div", "zao-demo-chips");
        for (let ci = 0; ci < state.demoChips.length; ci++) {
          chipBar.appendChild(el(doc, "span", "zao-demo-chip", state.demoChips[ci]));
        }
        copyBox.appendChild(chipBar);
      }
      if (state.demoPrompts.length) {
        const pBar = el(doc, "div", "zao-demo-prompts");
        pBar.appendChild(el(doc, "span", "zao-demo-prompts-lbl", "Try sending ($0.00):"));
        for (let pi = 0; pi < state.demoPrompts.length; pi++) {
          const sp = state.demoPrompts[pi];
          const pBtn = el(doc, "button", "zao-demo-prompt-btn", "↗ " + sp.label);
          pBtn.setAttribute("type", "button");
          pBtn.setAttribute("title", 'Load "' + sp.prompt + '" into the prompt box');
          pBtn.addEventListener("click", () => {
            state.promptText = sp.prompt;
            render();
          });
          pBar.appendChild(pBtn);
        }
        copyBox.appendChild(pBar);
      }
      demoBanner.appendChild(copyBox);
      const clrDemo = el(doc, "button", "zao-btn is-sm zao-demo-clear-btn", "Clear Demo");
      clrDemo.addEventListener("click", clearDemoThread);
      demoBanner.appendChild(clrDemo);
      root.appendChild(demoBanner);
    }

    // Transcript
    const tx = el(doc, "div", "zao-transcript");
    tx.id = "zao-transcript";
    if (!state.messages.length) {
      const emptyBox = el(doc, "div", "zao-empty");
      emptyBox.appendChild(
        el(
          doc,
          "div",
          "",
          "Pick a blueprint chip above or ask a question about the grounded Zotero item(s). Replies cite clickable zotero://open-pdf page links and can be saved non-destructively as #atelier-organon notes."
        )
      );
      const emptyActs = el(doc, "div", "zao-empty-actions");
      const demoBtn = el(doc, "button", "zao-btn is-sm is-primary", "🧪 Try Offline Demo ($0.00 · No API Key)");
      demoBtn.addEventListener("click", loadDemoThread);
      emptyActs.appendChild(demoBtn);
      emptyBox.appendChild(emptyActs);
      tx.appendChild(emptyBox);
    } else {
      for (let i = 0; i < state.messages.length; i++) {
        const msg = state.messages[i];
        const card = el(doc, "div", "zao-turn " + (msg.role === "user" ? "is-user" : msg.isError ? "is-error" : "is-assistant"));
        const head = el(doc, "div", "zao-turn-head");
        const metaTxt = msg.role === "user"
          ? "You" + (msg.timestamp ? " · " + msg.timestamp : "")
          : [msg.providerId, msg.model, msg.tier, msg.elapsedMs ? msg.elapsedMs + " ms" : "", msg.timestamp].filter(Boolean).join(" · ");
        head.appendChild(el(doc, "span", "", metaTxt));
        if (msg.role === "assistant" && !msg.isError) {
          const acts = el(doc, "div", "zao-row");
          const spk = el(doc, "button", "zao-btn is-sm", state.speakingIdx === i ? "⏹ Stop" : "🔊 Speak");
          spk.setAttribute("title", "Read reply aloud via Studio Audio (Web Speech)");
          spk.addEventListener("click", () => speakOrganonText(msg.content, i));
          acts.appendChild(spk);
          const cp = el(doc, "button", "zao-btn is-sm", "📋 Copy Markdown");
          cp.addEventListener("click", () => {
            try { navigator.clipboard.writeText(msg.content); } catch (_) {}
            setStatus("Copied reply Markdown.", false);
            render();
          });
          acts.appendChild(cp);
          const sv = el(doc, "button", "zao-btn is-sm is-primary", state.savedNotes.has(i) ? "✓ Saved Note" : "💾 Save as Zotero Note");
          sv.disabled = state.savedNotes.has(i);
          sv.addEventListener("click", () => saveTurnAsNote(msg, i));
          acts.appendChild(sv);
          head.appendChild(acts);
        }
        card.appendChild(head);

        if (msg.planText) {
          const det = el(doc, "details", "zao-plan-details");
          const pm = msg.planMeta ? " (" + msg.planMeta.providerId + " · " + msg.planMeta.elapsedMs + " ms)" : "";
          det.appendChild(el(doc, "summary", "", "Phase 1 Architect Plan" + pm));
          det.appendChild(renderMarkdownBlock(doc, msg.planText));
          card.appendChild(det);
        }

        if (msg.role === "user") {
          const uBody = el(doc, "div", "zao-user-text");
          appendInlineNodes(doc, uBody, msg.content);
          card.appendChild(uBody);
        } else {
          card.appendChild(renderMarkdownBlock(doc, msg.content));
        }

        if (Array.isArray(msg.suggestedTags) && msg.suggestedTags.length && state.groundedItems.length) {
          if (!state.tagDrafts.has(i)) state.tagDrafts.set(i, new Set(msg.suggestedTags));
          const checkedSet = state.tagDrafts.get(i);
          const tc = el(doc, "div", "zao-tag-card");
          tc.appendChild(el(doc, "div", "zao-sub", "Suggested Zotero Tags (opt-in — nothing writes until you click Apply):"));
          const trow = el(doc, "div", "zao-row");
          msg.suggestedTags.forEach((tg) => {
            const isChecked = checkedSet.has(tg);
            if (pgz && typeof pgz.createZoteroAvionicsRocker === "function") {
              const rk = pgz.createZoteroAvionicsRocker(doc, {
                cls: "zao-tag-lbl",
                compact: true,
                label: tg,
                value: isChecked,
                onLabel: "ON",
                offLabel: "OFF",
                onChange: (nextOn) => {
                  if (nextOn) checkedSet.add(tg);
                  else checkedSet.delete(tg);
                },
              });
              if (rk) {
                trow.appendChild(rk);
                return;
              }
            }
            const tagBtn = el(doc, "button", "zao-tag-lbl" + (isChecked ? " is-on" : " is-off"), (isChecked ? "● " : "○ ") + tg);
            tagBtn.setAttribute("type", "button");
            tagBtn.setAttribute("aria-pressed", isChecked ? "true" : "false");
            tagBtn.addEventListener("click", () => {
              if (checkedSet.has(tg)) checkedSet.delete(tg);
              else checkedSet.add(tg);
              render();
            });
            trow.appendChild(tagBtn);
          });
          tc.appendChild(trow);
          const apBtn = el(doc, "button", "zao-btn is-sm is-primary", "Apply Checked Tags");
          apBtn.addEventListener("click", () => applyCheckedTags(i));
          const btnRow = el(doc, "div", "zao-row");
          btnRow.appendChild(apBtn);
          tc.appendChild(btnRow);
          card.appendChild(tc);
        }
        tx.appendChild(card);
      }
    }
    root.appendChild(tx);

    // Composer
    const comp = el(doc, "div", "zao-composer");
    const ta = el(doc, "textarea", "zao-composer-ta");
    ta.setAttribute("placeholder", state.activeBlueprint ? "Optional extra instructions for " + state.activeBlueprint.cmd + " (Ctrl+Enter to run)…" : "Ask about the grounded Zotero item(s) (Ctrl+Enter to send)…");
    ta.value = state.promptText;
    ta.addEventListener("input", () => { state.promptText = ta.value; });
    ta.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
        ev.preventDefault();
        runSend();
      }
    });
    comp.appendChild(ta);

    const cActs = el(doc, "div", "zao-composer-acts");
    const sendBtn = el(doc, "button", "zao-btn is-primary", state.busy ? "Running…" : "Send");
    sendBtn.disabled = state.busy;
    sendBtn.addEventListener("click", runSend);
    cActs.appendChild(sendBtn);
    const clrBtn = el(doc, "button", "zao-btn is-sm", "New Thread");
    clrBtn.addEventListener("click", () => {
      state.messages = [];
      state.tagDrafts.clear();
      state.savedNotes.clear();
      state.promptText = "";
      setStatus("Started fresh thread.", false);
      render();
    });
    cActs.appendChild(clrBtn);
    comp.appendChild(cActs);
    root.appendChild(comp);
  }

  function renderStudio(doc, root) {
    ensureStudioDraft();
    const bps = getBlueprintsList();
    const wrap = el(doc, "div", "zao-studio");

    const pgz =
      (typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null) ||
      (typeof window !== "undefined" && window.AporiaPipelineGuideZotero) ||
      (getZotero() && getZotero().AporiaPipelineGuideZotero);

    // Left column: blueprint list + import/export
    const left = el(doc, "div", "zao-studio-col");
    const topActs = el(doc, "div", "zao-row");
    const newBtn = el(doc, "button", "zao-btn is-sm zao-btn-outline-accent", "+ New");
    newBtn.setAttribute("type", "button");
    newBtn.addEventListener("click", () => {
      if (!bpCore) return;
      const nb = bpCore.createEmptyBlueprint({ id: "cust-" + Math.random().toString(36).slice(2, 9), cmd: "/custom-blueprint", title: "Custom Blueprint" });
      state.studioSelectedId = nb.id;
      state.studioDraft = nb;
      render();
    });
    topActs.appendChild(newBtn);

    const expBtn = el(doc, "button", "zao-btn is-sm", "Export Pack");
    expBtn.setAttribute("type", "button");
    expBtn.addEventListener("click", exportStudioPack);
    topActs.appendChild(expBtn);

    const shareBpBtn = el(doc, "button", "zao-btn is-sm zao-btn-with-ico");
    shareBpBtn.setAttribute("type", "button");
    if (pgz && typeof pgz.bindZoteroShareKitToggle === "function") {
      pgz.bindZoteroShareKitToggle(doc, shareBpBtn, {
        labelIdle: "🎁 + Share Kit",
        labelLoaded: "✓ Share Kit",
        tipIdle: "Stage Blueprint Pack (.json) directly into the Colleague Share Kit Cart",
        tipLoaded: "Blueprint Pack staged in Colleague Share Kit — click again to unload",
        matchItem: (it) => Boolean(it && String(it.id || "").startsWith("ext_organon_bp_")),
        buildAssets: () => {
          if (!bpCore) return [];
          const api = getApi();
          const custom = api ? api.getCustomBlueprints() : [];
          const payload = state.studioDraft ? [state.studioDraft] : custom;
          const pack = bpCore.exportBlueprintPack(payload, { name: "Atelier Organon Zotero Pack" });
          const rawJson = JSON.stringify(pack, null, 2);
          const safeJson = pgz && typeof pgz.scrubZoteroText === "function" ? pgz.scrubZoteroText(rawJson) : rawJson;
          const dateISO = new Date().toISOString().slice(0, 10);
          const slug = String((state.studioDraft && state.studioDraft.cmd) || "blueprint_pack").replace(/[^a-zA-Z0-9_-]+/g, "_").replace(/^_+/, "");
          return [
            {
              id: `ext_organon_bp_${slug}_${dateISO}`,
              title: `Organon Blueprint Pack — ${slug}`,
              fileName: `Organon_Blueprint_${slug}_${dateISO}.json`,
              ext: ".json",
              stageId: "l5-ai",
              sourceLabel: "Atelier Organon",
              content: safeJson,
              tags: ["#atelier-organon", "#blueprint-pack"],
            },
          ];
        },
        sourcePluginId: "zotero-atelier-organon@asstrole",
        sourcePluginName: "Atelier Organon (Zotero)",
        stageId: "l5-ai",
        onToggled: (loaded) => {
          if (loaded) setStatus("🎁 Staged Organon Blueprint Pack (.json) in 🛒 Colleague Share Kit.", false);
          else setStatus("Removed Organon Blueprint Pack from Colleague Share Kit.", false);
        },
      });
    } else {
      appendGiftIconLabel(doc, shareBpBtn, "+ Share Kit");
      shareBpBtn.setAttribute("title", "Stage Blueprint Pack (.json) directly into the Colleague Share Kit Cart");
      shareBpBtn.addEventListener("click", stageStudioPackInShareKit);
    }
    topActs.appendChild(shareBpBtn);

    const fileInp = el(doc, "input", "");
    fileInp.setAttribute("type", "file");
    fileInp.setAttribute("accept", ".json,application/json");
    fileInp.style.display = "none";
    fileInp.addEventListener("change", () => {
      if (fileInp.files && fileInp.files[0]) importStudioPack(fileInp.files[0]);
      fileInp.value = "";
    });
    const impBtn = el(doc, "button", "zao-btn is-sm", "Import Pack");
    impBtn.addEventListener("click", () => fileInp.click());
    topActs.appendChild(impBtn);
    left.appendChild(topActs);
    left.appendChild(fileInp);

    for (let i = 0; i < bps.length; i++) {
      const bp = bps[i];
      const item = el(doc, "button", "zao-bp-item" + (state.studioSelectedId === bp.id ? " is-selected" : ""));
      item.appendChild(el(doc, "div", "", (bp.icon || "🧩") + " " + bp.cmd));
      item.appendChild(el(doc, "div", "zao-sub", bp.title + (bp.builtInZotero ? " · Zotero" : "")));
      item.addEventListener("click", () => {
        state.studioSelectedId = bp.id;
        state.studioDraft = JSON.parse(JSON.stringify(bp));
        render();
      });
      left.appendChild(item);
    }
    wrap.appendChild(left);

    // Right column: visual editor
    const right = el(doc, "div", "zao-studio-col");
    const d = state.studioDraft;
    if (!d) {
      right.appendChild(el(doc, "div", "zao-empty", "Select or create a blueprint."));
      wrap.appendChild(right);
      root.appendChild(wrap);
      return;
    }

    const metaRow = el(doc, "div", "zao-row");
    const iconInp = el(doc, "input", "zao-input");
    iconInp.style.width = "48px";
    iconInp.value = d.icon || "🧩";
    iconInp.addEventListener("input", () => { d.icon = iconInp.value; });
    metaRow.appendChild(iconInp);

    const cmdInp = el(doc, "input", "zao-input");
    cmdInp.style.width = "160px";
    cmdInp.value = d.cmd || "";
    cmdInp.setAttribute("placeholder", "/command");
    cmdInp.addEventListener("input", () => { d.cmd = cmdInp.value; });
    metaRow.appendChild(cmdInp);

    const titleInp = el(doc, "input", "zao-input");
    titleInp.style.flex = "1 1 180px";
    titleInp.value = d.title || "";
    titleInp.setAttribute("placeholder", "Blueprint title");
    titleInp.addEventListener("input", () => { d.title = titleInp.value; });
    metaRow.appendChild(titleInp);

    const studioTierOpts = [
      { value: "active", label: "Tier: active", badge: "ACTIVE", desc: "Use active workbench provider" },
      { value: "fast", label: "Tier: fast", badge: "FAST", desc: "Route to Fast tier defaults" },
      { value: "frontier", label: "Tier: frontier", badge: "FRONTIER", desc: "Route to Frontier tier defaults" },
    ];
    if (pgz && typeof pgz.createZoteroAvionicsSelect === "function") {
      const tierSel = pgz.createZoteroAvionicsSelect(doc, {
        cls: "zao-select zao-tier-select",
        compact: true,
        kicker: "TIER",
        heading: "BLUEPRINT TIER",
        value: d.tier || "active",
        options: studioTierOpts,
        onChange: (nextTier) => {
          d.tier = nextTier;
        },
      });
      if (tierSel) metaRow.appendChild(tierSel);
    }
    right.appendChild(metaRow);

    const leadTa = el(doc, "textarea", "zao-textarea");
    leadTa.style.minHeight = "64px";
    leadTa.value = d.promptLead || "";
    leadTa.setAttribute("placeholder", "Prompt lead instructions (supports {{variable}} placeholders)...");
    let refreshLivePreview = () => {};
    leadTa.addEventListener("input", () => {
      d.promptLead = leadTa.value;
      refreshLivePreview();
    });
    right.appendChild(leadTa);

    // Add block palette
    if (bpCore) {
      const addRow = el(doc, "div", "zao-row");
      addRow.appendChild(el(doc, "span", "zao-sub", "Add block:"));
      bpCore.BLOCK_TYPES.forEach((bt) => {
        const ab = el(doc, "button", "zao-btn is-sm", "+ " + bt.icon + " " + bt.label);
        ab.addEventListener("click", () => {
          d.blocks = Array.isArray(d.blocks) ? d.blocks : [];
          d.blocks.push(bpCore.createBlock(bt.type));
          render();
        });
        addRow.appendChild(ab);
      });
      right.appendChild(addRow);
    }

    // Visual Block Cards
    const blocks = Array.isArray(d.blocks) ? d.blocks : [];
    blocks.forEach((blk, idx) => {
      const isEnabled = blk.enabled !== false;
      const card = el(doc, "div", "zao-block-card" + (isEnabled ? " is-enabled" : " is-disabled"));
      const bh = el(doc, "div", "zao-row");
      const getBlockTip = (on) =>
        on
          ? `${blk.title || "Block"}: ON (included in Blueprint) — click to exclude`
          : `${blk.title || "Block"}: OFF (excluded from Blueprint) — click to include`;
      if (pgz && typeof pgz.createZoteroAvionicsRocker === "function") {
        const blkRocker = pgz.createZoteroAvionicsRocker(doc, {
          cls: "zao-state-pill",
          compact: true,
          label: "Block",
          value: isEnabled,
          onLabel: "ON",
          offLabel: "OFF",
          title: getBlockTip(isEnabled),
          onChange: (nextOn) => {
            blk.enabled = Boolean(nextOn);
            card.classList.toggle("is-enabled", Boolean(nextOn));
            card.classList.toggle("is-disabled", !nextOn);
            const tip = getBlockTip(Boolean(nextOn));
            blkRocker.setAttribute("title", tip);
            blkRocker.setAttribute("aria-label", tip);
            refreshLivePreview();
          },
        });
        if (blkRocker) bh.appendChild(blkRocker);
      } else {
        const statePill = el(
          doc,
          "button",
          "zao-state-pill" + (isEnabled ? " is-on" : " is-off"),
          isEnabled ? "● Block | ON" : "○ Block | OFF"
        );
        statePill.setAttribute("type", "button");
        statePill.setAttribute("aria-pressed", isEnabled ? "true" : "false");
        statePill.setAttribute("title", getBlockTip(isEnabled));
        statePill.addEventListener("click", () => {
          const nextOn = !(blk.enabled !== false);
          blk.enabled = nextOn;
          card.classList.toggle("is-enabled", nextOn);
          card.classList.toggle("is-disabled", !nextOn);
          statePill.classList.toggle("is-on", nextOn);
          statePill.classList.toggle("is-off", !nextOn);
          statePill.textContent = nextOn ? "● Block | ON" : "○ Block | OFF";
          statePill.setAttribute("aria-pressed", nextOn ? "true" : "false");
          statePill.setAttribute("title", getBlockTip(nextOn));
          refreshLivePreview();
        });
        bh.appendChild(statePill);
      }
      const btInp = el(doc, "input", "zao-input");
      btInp.style.flex = "1 1 160px";
      btInp.value = blk.title || "";
      btInp.addEventListener("input", () => {
        blk.title = btInp.value;
        refreshLivePreview();
      });
      bh.appendChild(btInp);
      const up = el(doc, "button", "zao-btn is-sm", "↑");
      up.disabled = idx === 0;
      up.addEventListener("click", () => { d.blocks = bpCore.reorderBlocks(blocks, idx, idx - 1); render(); });
      bh.appendChild(up);
      const dn = el(doc, "button", "zao-btn is-sm", "↓");
      dn.disabled = idx === blocks.length - 1;
      dn.addEventListener("click", () => { d.blocks = bpCore.reorderBlocks(blocks, idx, idx + 1); render(); });
      bh.appendChild(dn);
      const rm = el(doc, "button", "zao-btn is-sm", "×");
      rm.addEventListener("click", () => { d.blocks.splice(idx, 1); render(); });
      bh.appendChild(rm);
      card.appendChild(bh);

      const bta = el(doc, "textarea", "zao-textarea");
      bta.style.minHeight = "56px";
      bta.value = blk.content || "";
      bta.addEventListener("input", () => {
        blk.content = bta.value;
        refreshLivePreview();
      });
      card.appendChild(bta);
      right.appendChild(card);
    });

    if (bpCore) {
      const vars = bpCore.extractVariablesFromBlueprint(d);
      if (vars.length) {
        const vr = el(doc, "div", "zao-row");
        vr.appendChild(el(doc, "span", "zao-sub", "Detected variables:"));
        vars.forEach((v) => vr.appendChild(el(doc, "span", "zao-var-lcd aa-lcd-readout", "{{" + v + "}}")));
        right.appendChild(vr);
      }
      const previewLbl = el(doc, "div", "zao-sub", "");
      const previewBox = el(doc, "div", "zao-preview-box", "");
      previewBox.style.flexShrink = "0";
      previewBox.style.minHeight = "124px";
      refreshLivePreview = () => {
        const previewMd = bpCore.renderBlueprintMarkdownPreview(d, {});
        const bpTok = oCore && typeof oCore.estimateTokens === "function" ? oCore.estimateTokens(previewMd) : Math.ceil(previewMd.length / 4);
        previewLbl.textContent = `Compiled Markdown Preview (~${bpTok} tok):`;
        previewBox.textContent = previewMd;
      };
      refreshLivePreview();
      right.appendChild(previewLbl);
      right.appendChild(previewBox);
    }

    const saveRow = el(doc, "div", "zao-row zao-studio-foot");
    const saveBtn = el(doc, "button", "zao-btn zao-btn-outline-accent", "Save Custom Blueprint");
    saveBtn.setAttribute("type", "button");
    saveBtn.addEventListener("click", saveStudioDraft);
    saveRow.appendChild(saveBtn);
    const loadBtn = el(doc, "button", "zao-btn is-primary", "Load in Workbench →");
    loadBtn.setAttribute("type", "button");
    loadBtn.addEventListener("click", () => {
      state.tab = "workbench";
      activateBlueprint(JSON.parse(JSON.stringify(d)));
    });
    saveRow.appendChild(loadBtn);
    if (!d.builtInZotero && d.id && d.id.startsWith("cust-")) {
      const delBtn = el(doc, "button", "zao-btn", "Delete Custom");
      delBtn.setAttribute("type", "button");
      delBtn.addEventListener("click", deleteStudioCustom);
      saveRow.appendChild(delBtn);
    }
    right.appendChild(saveRow);

    wrap.appendChild(right);
    root.appendChild(wrap);
  }

  function renderOrganonLogoBentoSvg(theme) {
    const isLight = theme === "light";
    const bg = isLight ? "#f8fafc" : "#0b101b";
    const stroke = isLight ? "#cbd5e1" : "#24324a";
    const cell = isLight ? "#ffffff" : "#111827";
    const muted = isLight ? "#64748b" : "#94a3b8";
    const gid = "zao-bento-grad-" + (isLight ? "light" : "dark");
    return [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 76 46" width="76" height="46" role="img" aria-label="Atelier Organon Bento logo">',
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="0.55" stop-color="#6366f1"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs>',
      '<rect x="0.5" y="0.5" width="75" height="45" rx="10" fill="' + bg + '" stroke="' + stroke + '" stroke-width="1"/>',
      '<rect x="5" y="5" width="28" height="36" rx="7" fill="url(#' + gid + ')"/>',
      '<circle cx="19" cy="23" r="8.2" fill="none" stroke="#ffffff" stroke-opacity="0.92" stroke-width="1.9"/>',
      '<circle cx="19" cy="23" r="2.7" fill="#ffffff"/>',
      '<line x1="19" y1="11.8" x2="19" y2="15" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',
      '<line x1="19" y1="31" x2="19" y2="34.2" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',
      '<line x1="7.8" y1="23" x2="11" y2="23" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',
      '<line x1="27" y1="23" x2="30.2" y2="23" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>',
      '<path d="M33 15.5 C36.5 15.5 36.5 11.5 40 11.5 M33 23 L40 23 M33 30.5 C36.5 30.5 36.5 34.5 40 34.5" fill="none" stroke="#38bdf8" stroke-width="1.25" stroke-linecap="round" opacity="0.88"/>',
      '<circle cx="36.2" cy="23" r="1.4" fill="#a78bfa"/>',
      '<rect x="40" y="5" width="31" height="10.5" rx="3.5" fill="' + cell + '" stroke="#6366f1" stroke-opacity="0.6"/>',
      '<rect x="43.5" y="9" width="16.5" height="2.6" rx="1.3" fill="' + muted + '" opacity="0.78"/>',
      '<circle cx="65.8" cy="10.25" r="2.2" fill="#38bdf8"/>',
      '<rect x="40" y="17.75" width="31" height="10.5" rx="3.5" fill="' + cell + '" stroke="#38bdf8" stroke-opacity="0.58"/>',
      '<rect x="43.5" y="21.75" width="13.5" height="2.6" rx="1.3" fill="#38bdf8" opacity="0.85"/>',
      '<circle cx="65.8" cy="23" r="2.2" fill="#a78bfa"/>',
      '<rect x="40" y="30.5" width="31" height="10.5" rx="3.5" fill="' + cell + '" stroke="#a78bfa" stroke-opacity="0.58"/>',
      '<rect x="43.5" y="34.5" width="18" height="2.6" rx="1.3" fill="#a78bfa" opacity="0.8"/>',
      '<circle cx="65.8" cy="35.75" r="2.2" fill="#34d399"/>',
      "</svg>",
    ].join("");
  }

  function mountOrganonLogoBento(doc, host, theme) {
    if (typeof DOMParser === "function") {
      try {
        const parsed = new DOMParser().parseFromString(renderOrganonLogoBentoSvg(theme), "image/svg+xml");
        const svgRoot = parsed && parsed.documentElement;
        if (svgRoot && String(svgRoot.nodeName || "").toLowerCase() === "svg") {
          host.appendChild(doc.importNode(svgRoot, true));
          return;
        }
      } catch (_) {}
    }
    const logo = el(doc, "img", "");
    logo.setAttribute("src", "chrome://atelier-organon/content/icons/logo-bento.svg");
    logo.setAttribute("alt", "Atelier Organon");
    host.appendChild(logo);
  }

  function render() {
    const doc = document;
    const root = doc.getElementById("zao-root");
    if (!root) return;
    root.setAttribute("data-theme", state.theme);
    if (doc.documentElement) {
      doc.documentElement.setAttribute("data-theme", state.theme);
      doc.documentElement.style.background = state.theme === "light" ? "#f8fafc" : "#05070a";
      doc.documentElement.style.colorScheme = state.theme;
    }
    root.textContent = "";

    const api = getApi();

    // Unified Header
    const header = el(doc, "div", "zao-header");
    const brand = el(doc, "div", "zao-brand aa-uhead is-workspace");
    brand.setAttribute("data-aa-tone", "organon");
    const logoHost = el(doc, "span", "zao-logo aa-uhead-bento");
    mountOrganonLogoBento(doc, logoHost, state.theme);
    brand.appendChild(logoHost);
    const titleEl = el(doc, "h2", "zao-title aa-zws-title aa-uhead-title", "Atelier Organon");
    brand.appendChild(titleEl);
    if (window.AporiaPipelineGuideZotero) {
      if (typeof window.AporiaPipelineGuideZotero.recordZoteroWorkspaceNav === "function") {
        const curTab = state.tab;
        window.AporiaPipelineGuideZotero.recordZoteroWorkspaceNav(doc, `tab:${curTab}`, () => {
          state.tab = curTab;
          render();
        });
      }
      if (typeof window.AporiaPipelineGuideZotero.bindF4DoctorShortcut === "function") {
        window.AporiaPipelineGuideZotero.bindF4DoctorShortcut(doc, {
          stageId: "l5-ai",
          sourcePluginId: "zotero-atelier-organon@asstrole",
          sourcePluginName: "Atelier Organon (Zotero)",
        });
      }
      window.AporiaPipelineGuideZotero.stackWorkspaceTitleAndStagePill(doc, titleEl, "l5-ai", {
        tone: "organon",
        selfTarget: "atelier-organon",
        showWorkspaceRow: true,
      });
    }
    header.appendChild(brand);

    const hRight = el(doc, "div", "zao-brand-right");
    hRight.style.display = "inline-flex";
    hRight.style.flexWrap = "nowrap";
    hRight.style.alignItems = "center";
    hRight.style.gap = "6px";
    hRight.style.marginLeft = "auto";
    hRight.style.flexShrink = "0";

    const tabRightControls = el(doc, "div", "zao-row");
    if (state.provider === "cli-agy") {
      const qTxt = state.agyUsage && state.agyUsage.ok ? state.agyUsage.summary : "↻ AGY Quota";
      const qBtn = el(doc, "button", "zao-quota", qTxt);
      qBtn.addEventListener("click", refreshAgyQuota);
      tabRightControls.appendChild(qBtn);
    }
    const demoHeadBtn = el(doc, "button", "zao-btn is-sm", state.isDemoMode ? "Clear Demo" : "🧪 Demo");
    demoHeadBtn.setAttribute("title", state.isDemoMode ? "Clear the offline demo thread" : "Load a $0.00 offline multi-model demo session");
    demoHeadBtn.addEventListener("click", () => {
      if (state.isDemoMode) clearDemoThread();
      else loadDemoThread();
    });
    tabRightControls.appendChild(demoHeadBtn);

    const openOrganonStudioGuide = (targetGuideId) => {
      if (typeof AporiaPipelineGuideZotero !== "undefined" && typeof AporiaPipelineGuideZotero.openStudioGuideDialog === "function") {
        const gId = targetGuideId || (state.tab === "studio" ? "blueprint-studio" : "atelier-organon");
        const otherId = gId === "blueprint-studio" ? "atelier-organon" : "blueprint-studio";
        const otherLabel = gId === "blueprint-studio" ? "Workbench Guide" : "Blueprint Studio Guide";
        AporiaPipelineGuideZotero.openStudioGuideDialog(doc, gId, {
          actions: [
            {
              label: otherLabel,
              accent: true,
              closeOnClick: true,
              onClick: () => openOrganonStudioGuide(otherId),
            },
          ],
        });
        return;
      }
      state.showGuide = !state.showGuide;
      render();
    };
    const guideBtn = (typeof AporiaPipelineGuideZotero !== "undefined" && AporiaPipelineGuideZotero.createGuideIconButton)
      ? AporiaPipelineGuideZotero.createGuideIconButton(doc, {
          active: Boolean(state.showGuide),
          title: "Open Atelier Organon & Blueprint Studio Multi-Tab Visual Guide",
          onClick: () => openOrganonStudioGuide(),
        })
      : el(doc, "button", `aa-guide-icon-btn${state.showGuide ? " is-active" : ""}`, "?");
    if (typeof AporiaPipelineGuideZotero === "undefined" || !AporiaPipelineGuideZotero.createGuideIconButton) {
      guideBtn.setAttribute("title", "Open Atelier Organon & Blueprint Studio Visual Guide");
      guideBtn.addEventListener("click", () => openOrganonStudioGuide());
    }
    if (typeof AporiaPipelineGuideZotero !== "undefined" && typeof AporiaPipelineGuideZotero.createBetaBadge === "function") {
      hRight.appendChild(AporiaPipelineGuideZotero.createBetaBadge(doc, {
        stageId: "l5-ai",
        sourcePluginId: "zotero-atelier-organon@asstrole",
        sourcePluginName: "Atelier Organon (Zotero)",
      }));
    }
    if (typeof AporiaPipelineGuideZotero !== "undefined" && typeof AporiaPipelineGuideZotero.createCaptureCartButton === "function") {
      hRight.appendChild(AporiaPipelineGuideZotero.createCaptureCartButton(doc));
    }
    if (typeof AporiaPipelineGuideZotero !== "undefined" && AporiaPipelineGuideZotero.createDoctorIconButton) {
      hRight.appendChild(AporiaPipelineGuideZotero.createDoctorIconButton(doc, {
        stageId: "l5-ai",
        sourcePluginId: "zotero-atelier-organon@asstrole",
        sourcePluginName: "Atelier Organon (Zotero)",
      }));
    }
    hRight.appendChild(guideBtn);

    const aaSeal = el(doc, "button", "zao-aa-corner-seal");
    aaSeal.setAttribute("type", "button");
    aaSeal.setAttribute("title", "Aporia Atelier — Open Command Center");
    const aaSealImg = el(doc, "img", "");
    aaSealImg.setAttribute("src", "chrome://atelier-organon/content/icons/aporia-atelier.svg");
    aaSealImg.setAttribute("width", "22");
    aaSealImg.setAttribute("height", "22");
    aaSealImg.setAttribute("alt", "");
    aaSeal.appendChild(aaSealImg);
    aaSeal.addEventListener("click", () => api && api.openCommandCenterOrWorkbench(window));
    hRight.appendChild(aaSeal);
    header.appendChild(hRight);
    root.appendChild(header);

    // Tab strip
    const tabs = el(doc, "div", "zao-tabs");
    const tLeft = el(doc, "div", "zao-row");
    const wbTab = el(doc, "button", "zao-btn is-sm" + (state.tab === "workbench" ? " is-active" : ""), "Workbench");
    wbTab.addEventListener("click", () => { state.tab = "workbench"; render(); });
    tLeft.appendChild(wbTab);
    const stTab = el(doc, "button", "zao-btn is-sm" + (state.tab === "studio" ? " is-active" : ""), "Blueprint Studio");
    stTab.addEventListener("click", () => { state.tab = "studio"; render(); });
    tLeft.appendChild(stTab);
    tabs.appendChild(tLeft);
    tabRightControls.insertBefore(el(doc, "span", "zao-sub", "ao-blueprint-pack-v1 · Non-destructive Zotero Note Write-Back"), tabRightControls.firstChild);
    tabs.appendChild(tabRightControls);
    root.appendChild(tabs);

    if (state.statusMsg) {
      root.appendChild(el(doc, "div", "zao-status" + (state.statusErr ? " is-err" : ""), state.statusMsg));
    }

    if (state.showGuide) {
      const gCard = el(doc, "div", "zao-card");
      gCard.appendChild(el(doc, "strong", "", "Atelier Organon — 60-Second Zotero AI Workbench Guide"));
      gCard.appendChild(el(doc, "div", "zao-sub", "1. Multi-Provider & 2-Phase Orchestrate: Route Gemini, Anthropic, OpenAI, OpenRouter, local Ollama/LM Studio, or desktop CLIs (agy, claude, gemini, codex). Enable 2-Phase Orchestrate to let a Frontier model plan while a Fast model extracts."));
      gCard.appendChild(el(doc, "div", "zao-sub", "2. Visual Blueprint Studio: Switch to the Blueprint Studio tab to build, reorder, and export reusable prompt pipelines with {{variables}} and system rubrics."));
      gCard.appendChild(el(doc, "div", "zao-sub", "3. Source-Grounded Zotero Context: Select items or a collection in Zotero to ground responses in PDF full text, color-coded annotations, child notes, and active Taxonomy Triage objectives with clickable zotero://open-pdf/ page links."));
      gCard.appendChild(el(doc, "div", "zao-sub", "4. Non-Destructive Note Write-Back: Save AI syntheses as tagged Zotero child notes without overwriting your manual annotations or existing note prose."));
      root.appendChild(gCard);
    }

    if (state.tab === "studio") renderStudio(doc, root);
    else renderWorkbench(doc, root);
  }

  async function applyLaunchRequest(opts) {
    const req = opts && typeof opts === "object" ? opts : {};
    const z = getZotero();
    const api = getApi();
    const rawTab = req.tab || req.initialTab;
    if (rawTab) state.tab = rawTab === "blueprints" ? "studio" : rawTab;
    if (req.selectionText) state.selectionText = String(req.selectionText);
    if (req.collectionID) {
      state.collectionID = req.collectionID;
      state.collectionName = req.collectionName || "";
    }
    if (req.prompt) state.promptText = String(req.prompt);

    let itemsToLoad = null;
    if (Array.isArray(req.itemIDs) && req.itemIDs.length && z) {
      itemsToLoad = [];
      for (let i = 0; i < req.itemIDs.length; i++) {
        const it = typeof z.Items.getAsync === "function" ? await z.Items.getAsync(req.itemIDs[i]) : z.Items.get(req.itemIDs[i]);
        if (it) itemsToLoad.push(it);
      }
    } else if (req.syncSelection) {
      itemsToLoad = api ? api.getSelectedRegularItems() : [];
    }

    if (req.blueprintCmd) {
      const match = getBlueprintsList().find((b) => b.cmd === req.blueprintCmd);
      if (match) state.activeBlueprint = match;
    }

    await refreshGrounding(itemsToLoad);
    if (req.showGuide) {
      if (typeof AporiaPipelineGuideZotero !== "undefined" && typeof AporiaPipelineGuideZotero.openStudioGuideDialog === "function") {
        const gId = state.tab === "studio" ? "blueprint-studio" : "atelier-organon";
        AporiaPipelineGuideZotero.openStudioGuideDialog(document, gId);
      } else {
        state.showGuide = true;
        render();
      }
    }
    if (req.openDoctor && typeof AporiaPipelineGuideZotero !== "undefined" && typeof AporiaPipelineGuideZotero.openSuiteDoctorDialog === "function") {
      AporiaPipelineGuideZotero.openSuiteDoctorDialog(document, {
        stageId: req.stageId || "l5-ai",
        sourcePluginId: req.sourcePluginId || "zotero-atelier-organon@asstrole",
        sourcePluginName: req.sourcePluginName || "Atelier Organon (Zotero)",
        activeTab: state.tab,
      });
    }
    if (req.autoRun && (state.activeBlueprint || state.promptText.trim())) {
      await runSend();
    }
  }

  window.AtelierOrganonUI = {
    async init() {
      loadInitialSettings();
      if (!window._zaoHotkeysBound) {
        window._zaoHotkeysBound = true;
        const tabIds = ["workbench", "studio"];
        window.addEventListener("keydown", (ev) => {
          if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey) {
            const idx = parseInt(String(ev.key || ""), 10);
            if (idx >= 1 && idx <= tabIds.length) {
              ev.preventDefault();
              state.tab = tabIds[idx - 1];
              render();
            }
          }
        });
      }
      const applyTheme = (nextTheme) => {
        const resolved = nextTheme === "light" || nextTheme === "dark" ? nextTheme : detectInitialOrganonTheme();
        if (document.documentElement) {
          document.documentElement.removeAttribute("data-user-theme");
          document.documentElement.setAttribute("data-theme", resolved);
          document.documentElement.style.background = resolved === "light" ? "#f8fafc" : "#05070a";
          document.documentElement.style.colorScheme = resolved;
        }
        const rootEl = document.getElementById("zao-root");
        if (rootEl) rootEl.setAttribute("data-theme", resolved);
        if (state.theme !== resolved) {
          state.theme = resolved;
          render();
        }
      };
      const pgzInit =
        (typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null) ||
        (typeof window !== "undefined" && window.AporiaPipelineGuideZotero) ||
        (getZotero() && getZotero().AporiaPipelineGuideZotero);
      if (pgzInit && typeof pgzInit.bindZoteroThemeWatcher === "function") {
        pgzInit.bindZoteroThemeWatcher(document, applyTheme, null, { persistent: true });
      } else {
        try {
          if (window.matchMedia) {
            const mq = window.matchMedia("(prefers-color-scheme: light)");
            const onMq = () => applyTheme(detectInitialOrganonTheme());
            if (typeof mq.addEventListener === "function") mq.addEventListener("change", onMq);
          }
        } catch (_) {}
      }
      render();
      const args = window.arguments && window.arguments[0] ? window.arguments[0] : {};
      await applyLaunchRequest(args);
    },
    applyLaunchRequest,
  };
})();
