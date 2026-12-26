/* Atelier Organon Preferences Pane Controller */
/* global Zotero, window, document */
"use strict";

window.AtelierOrganonPrefs = {
  init() {
    const api = Zotero.AtelierOrganon;
    if (!api) return;
    const pgz =
      (typeof Zotero !== "undefined" && Zotero ? Zotero.AporiaPipelineGuideZotero : null) ||
      window.AporiaPipelineGuideZotero ||
      (typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null);
    if (pgz && typeof pgz.enhancePreferenceBrandRow === "function") {
      pgz.enhancePreferenceBrandRow(document, {
        rowSelector: ".zao-brand-row",
        textMarkId: "zao-pref-aa-btn",
        sealId: "zao-pref-aa-seal",
        stageId: "l5-ai",
        sourcePluginId: "zotero-atelier-organon@asstrole",
        sourcePluginName: "Atelier Organon Preferences (Zotero)",
      });
    }

    this.renderSuitePills(api);
    this.populateProviderSelect("zao-pref-provider", api.getPref("provider", "gemini"), api);
    this.populateProviderSelect("zao-pref-fast-provider", api.getPref("fastProvider", "gemini"), api);
    this.populateProviderSelect("zao-pref-frontier-provider", api.getPref("frontierProvider", "anthropic"), api);

    const bindVal = (id, prefKey, isNum, onAfter) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.value = String(api.getPref(prefKey, "") ?? "");
      if (el._zaoBound) return;
      el._zaoBound = true;
      el.addEventListener("change", () => {
        const raw = isNum ? (parseInt(el.value, 10) || 1) : String(el.value || "");
        let v = raw;
        if (isNum) {
          const minV = parseInt(el.getAttribute("min"), 10);
          const maxV = parseInt(el.getAttribute("max"), 10);
          v = Number.isFinite(minV) ? Math.max(minV, v) : Math.max(1, v);
          if (Number.isFinite(maxV)) v = Math.min(maxV, v);
          el.value = String(v);
        }
        api.setPref(prefKey, v);
        if (onAfter) onAfter(v);
      });
    };

    const bindCheck = (id, prefKey) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.checked = Boolean(api.getPref(prefKey, false));
      if (el._zaoBound) return;
      el._zaoBound = true;
      el.addEventListener("change", () => api.setPref(prefKey, Boolean(el.checked)));
    };

    bindVal("zao-pref-provider", "provider", false, (pid) => {
      const preset = api.oCore ? api.oCore.getProviderPreset(pid) : null;
      if (preset && preset.defaultModel) {
        api.setPref("model", preset.defaultModel);
        const mEl = document.getElementById("zao-pref-model");
        if (mEl) mEl.value = preset.defaultModel;
      }
      this.updateKeySourceHint(api);
    });
    bindVal("zao-pref-model", "model", false);
    bindVal("zao-pref-tier", "tierMode", false);
    bindCheck("zao-pref-twophase", "twoPhaseOrchestrate");
    bindVal("zao-pref-fast-provider", "fastProvider", false, (pid) => {
      const preset = api.oCore ? api.oCore.getProviderPreset(pid) : null;
      if (preset && preset.fastModel) {
        api.setPref("fastModel", preset.fastModel);
        const mEl = document.getElementById("zao-pref-fast-model");
        if (mEl) mEl.value = preset.fastModel;
      }
    });
    bindVal("zao-pref-fast-model", "fastModel", false);
    bindVal("zao-pref-frontier-provider", "frontierProvider", false, (pid) => {
      const preset = api.oCore ? api.oCore.getProviderPreset(pid) : null;
      if (preset && preset.frontierModel) {
        api.setPref("frontierModel", preset.frontierModel);
        const mEl = document.getElementById("zao-pref-frontier-model");
        if (mEl) mEl.value = preset.frontierModel;
      }
    });
    bindVal("zao-pref-frontier-model", "frontierModel", false);

    ["gemini", "anthropic", "openai", "openrouter", "groq", "deepseek", "custom"].forEach((p) => {
      bindVal("zao-key-" + p, "apiKey." + p, false, () => this.updateKeySourceHint(api));
    });
    bindVal("zao-url-ollama", "baseURL.ollama", false);
    bindVal("zao-url-lmstudio", "baseURL.lmstudio", false);
    bindVal("zao-url-custom", "baseURL.custom", false);

    bindVal("zao-cli-agy", "cli.agyPath", false);
    bindVal("zao-cli-claude", "cli.claudePath", false);
    bindVal("zao-cli-gemini", "cli.geminiPath", false);
    bindVal("zao-cli-codex", "cli.codexPath", false);
    bindVal("zao-cli-custom", "cli.customPath", false);
    bindVal("zao-cli-args", "cli.customArgs", false);
    bindCheck("zao-cli-flatpak", "cli.useFlatpakHost");

    bindCheck("zao-ctx-fulltext", "context.includeFulltext");
    bindCheck("zao-ctx-anns", "context.includeAnnotations");
    bindCheck("zao-ctx-notes", "context.includeNotes");
    bindCheck("zao-ctx-obj", "context.includeObjectives");
    bindCheck("zao-ctx-pal", "context.includePalette");
    bindVal("zao-ctx-chars", "context.maxCharsPerItem", true);
    bindVal("zao-ctx-items", "context.maxItems", true);
    bindVal("zao-note-tag", "note.tag", false);

    const bindClick = (id, ev, fn) => {
      const el = document.getElementById(id);
      if (el && !el._zaoBound) {
        el._zaoBound = true;
        el.addEventListener(ev, fn);
      }
    };
    bindClick("zao-pref-aa-btn", "click", () => api.openCommandCenterOrWorkbench(window));
    bindClick("zao-pref-open-workbench", "command", () => api.openWindow({ tab: "workbench" }));
    bindClick("zao-pref-test-conn", "command", () => this.runTest(api));
    bindClick("zao-pref-ollama-models", "command", () => this.loadOllama(api));

    this.updateKeySourceHint(api);
  },

  populateProviderSelect(selId, activeVal, api) {
    const sel = document.getElementById(selId);
    if (!sel || !api.oCore) return;
    while (sel.firstChild) sel.removeChild(sel.firstChild);
    const list = api.oCore.PROVIDER_LIST || [];
    for (let i = 0; i < list.length; i++) {
      const opt = document.createElementNS("http://www.w3.org/1999/xhtml", "option");
      opt.setAttribute("value", list[i].id);
      opt.textContent = list[i].label;
      if (list[i].id === activeVal) opt.selected = true;
      sel.appendChild(opt);
    }
  },

  renderSuitePills(api) {
    const NS = "http://www.w3.org/1999/xhtml";
    const wrap = document.getElementById("zao-suite-pills");
    if (!wrap) return;
    while (wrap.firstChild) wrap.removeChild(wrap.firstChild);
    const comps = api.getSuiteCompanions();
    for (let i = 0; i < comps.length; i++) {
      const c = comps[i];
      const pill = document.createElementNS(NS, "span");
      pill.className = "zao-suite-pill" + (c.active ? " is-active" : "");
      const dot = document.createElementNS(NS, "span");
      dot.className = "zao-suite-dot";
      pill.appendChild(dot);
      pill.appendChild(document.createTextNode(c.name));
      wrap.appendChild(pill);
    }
  },

  updateKeySourceHint(api) {
    const el = document.getElementById("zao-pref-key-status");
    if (!el) return;
    const pid = String(api.getPref("provider", "gemini"));
    const preset = api.oCore ? api.oCore.getProviderPreset(pid) : null;
    if (!preset) return;
    if (preset.kind === "cli") {
      el.textContent = "Active runner uses local Desktop CLI binary: " + (api.getCliBinaryPath(pid) || "(configure path below)");
      return;
    }
    const info = api.getApiKeyInfo(pid);
    if (info.source === "organon") el.textContent = "Key source for " + preset.shortLabel + ": Atelier Organon preference.";
    else if (info.source === "taxonomy-triage") el.textContent = "Key source for " + preset.shortLabel + ": Inherited read-only from Taxonomy Triage.";
    else if (preset.requiresKey) el.textContent = "No API key configured for " + preset.shortLabel + " yet.";
    else el.textContent = preset.shortLabel + " requires no API key by default.";
  },

  setStatus(msg) {
    const el = document.getElementById("zao-pref-status");
    if (!el) return;
    el.hidden = !msg;
    el.textContent = String(msg || "");
  },

  async runTest(api) {
    const pid = String(api.getPref("provider", "gemini"));
    const model = String(api.getPref("model", ""));
    this.setStatus("Testing " + pid + " · " + model + "…");
    try {
      const res = await api.testConnection(pid, model);
      if (res && res.ok) {
        this.setStatus("Connected (" + res.elapsedMs + " ms): " + res.text);
      } else {
        this.setStatus("Connection failed: " + ((res && res.error) || "unknown error"));
      }
    } catch (e) {
      this.setStatus("Connection error: " + String((e && e.message) || e));
    }
  },

  async loadOllama(api) {
    this.setStatus("Querying Ollama /api/tags…");
    try {
      const list = await api.listOllamaModels();
      if (!list.length) {
        this.setStatus("Ollama returned 0 models. Run ollama pull <model> in terminal.");
        return;
      }
      this.setStatus("Ollama models (" + list.length + "): " + list.join(", "));
    } catch (e) {
      this.setStatus("Ollama check failed: " + String((e && e.message) || e));
    }
  },
};
