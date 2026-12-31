/* Atelier Organon for Zotero 7–11 — Host Adapter & Suite Registry Integration (MIT)
 * Dual-mode: exports pure helpers via module.exports for Node tests, and initializes
 * Zotero.AtelierOrganon when loaded by addon/bootstrap.js.
 */
/* global Zotero, Services, Components, ChromeUtils, Ci, IOUtils, rootURI, addonID, addonVersion, OrganonCore, OrganonBlueprintCore, ZoteroOrganonCore */
(function (root) {
  "use strict";

  const PREF_PREFIX = "extensions.zotero.atelier-organon.";
  const TRIAGE_PREF_PREFIX = "extensions.taxonomy-triage.";
  const PLUGIN_ID = "zotero-atelier-organon";
  const DEFAULT_VERSION = "1.1.10";
  const XHTML_NS = "http://www.w3.org/1999/xhtml";
  const MENU_CLASS = "zao-injected-menu";
  const PANE_SECTION_ID = "atelier-organon-pane";

  const _localZCore = (function () {
    if (typeof ZoteroOrganonCore !== "undefined" && ZoteroOrganonCore) return ZoteroOrganonCore;
    if (typeof require === "function") {
      try {
        return require("./zotero-organon-core.js");
      } catch (_) {}
    }
    return null;
  })();

  // ── Pure Host Helpers (unit-testable outside Zotero) ─────────────────────

  function safeGetField(item, fieldName) {
    if (!item) return "";
    if (typeof item.getField === "function") {
      try {
        const v = item.getField(fieldName, false, true);
        if (v !== undefined && v !== null) return String(v);
      } catch (_) {
        try {
          const v2 = item.getField(fieldName);
          if (v2 !== undefined && v2 !== null) return String(v2);
        } catch (__) {
          return "";
        }
      }
    }
    if (item[fieldName] !== undefined && item[fieldName] !== null) {
      return String(item[fieldName]);
    }
    return "";
  }

  function formatItemCreators(item) {
    if (!item) return "";
    if (typeof item.getCreators === "function") {
      try {
        const cs = item.getCreators() || [];
        return cs
          .map((c) => c.lastName || c.name || [c.firstName, c.lastName].filter(Boolean).join(" "))
          .filter(Boolean)
          .join(", ");
      } catch (_) {}
    }
    if (Array.isArray(item.creators)) {
      return item.creators
        .map((c) => (typeof c === "string" ? c : c.lastName || c.name || ""))
        .filter(Boolean)
        .join(", ");
    }
    return typeof item.creators === "string" ? item.creators : "";
  }

  function resolveLibraryPathForItem(item, zotero) {
    if (!item) return { groupID: 0, libraryPath: "library" };
    const libID = Number(item.libraryID || 0);
    if (item.libraryPath) {
      return { groupID: Number(item.groupID || 0), libraryPath: String(item.libraryPath) };
    }
    if (zotero && zotero.Libraries && typeof zotero.Libraries.get === "function" && libID) {
      try {
        const lib = zotero.Libraries.get(libID);
        if (lib && lib.libraryType === "group" && lib.id) {
          const gid = Number(lib.groupID || lib.id || 0);
          if (gid > 0) return { groupID: gid, libraryPath: "groups/" + gid };
        }
      } catch (_) {}
    }
    if (zotero && zotero.Groups && typeof zotero.Groups.getGroupIDFromLibraryID === "function" && libID) {
      try {
        const gid = Number(zotero.Groups.getGroupIDFromLibraryID(libID) || 0);
        if (gid > 0) return { groupID: gid, libraryPath: "groups/" + gid };
      } catch (_) {}
    }
    return { groupID: 0, libraryPath: "library" };
  }

  function readItemTags(item) {
    if (!item) return [];
    if (typeof item.getTags === "function" && (typeof item.isDataLoaded !== "function" || item.isDataLoaded("tags"))) {
      try {
        return (item.getTags() || [])
          .map((t) => (typeof t === "string" ? t : t && t.tag ? String(t.tag) : ""))
          .filter(Boolean);
      } catch (_) {}
    }
    if (Array.isArray(item.tags)) {
      return item.tags.map((t) => (typeof t === "string" ? t : t && t.tag ? String(t.tag) : "")).filter(Boolean);
    }
    return [];
  }

  function canReadAnnotations(att) {
    if (!att || att.deleted) return false;
    if (typeof att.isFileAttachment === "function" && !att.isFileAttachment()) return false;
    return typeof att.getAnnotations === "function";
  }

  function isPdfAtt(att) {
    if (!att) return false;
    if (typeof att.isPDFAttachment === "function") {
      try { return Boolean(att.isPDFAttachment()); } catch (_) {}
    }
    const ct = safeGetField(att, "contentType") || String(att.attachmentContentType || "");
    return ct === "application/pdf" || Boolean(att.isPdf);
  }

  function normalizeZoteroItem(item, zotero) {
    if (!item) return null;
    const itemType = (typeof item.itemType === "string" && item.itemType)
      || (zotero && zotero.ItemTypes && typeof zotero.ItemTypes.getName === "function" && item.itemTypeID
        ? zotero.ItemTypes.getName(item.itemTypeID)
        : "");
    if (itemType === "attachment" || itemType === "note" || itemType === "annotation") {
      return null;
    }

    const libInfo = resolveLibraryPathForItem(item, zotero);
    let attachmentID = item.attachmentID || null;
    let attachmentKey = item.attachmentKey || item.pdfAttachmentKey || "";
    let annotationCount = Number(item.annotationCount || 0);

    if ((!attachmentKey || !annotationCount) && typeof item.getAttachments === "function" && zotero && zotero.Items) {
      try {
        const attIds = item.getAttachments() || [];
        for (let i = 0; i < attIds.length; i++) {
          const att = typeof attIds[i] === "object" ? attIds[i] : zotero.Items.get(attIds[i]);
          if (!att || att.deleted) continue;
          if (!attachmentKey && isPdfAtt(att)) {
            attachmentID = att.id || null;
            attachmentKey = String(att.key || "");
          }
          if (canReadAnnotations(att)) {
            try {
              const anns = att.getAnnotations() || [];
              annotationCount += anns.filter((a) => a && !a.deleted).length;
            } catch (_) {}
          }
        }
      } catch (_) {}
    }

    let noteCount = Number(item.noteCount || 0);
    if (!noteCount && typeof item.getNotes === "function") {
      try {
        noteCount = (item.getNotes() || []).length;
      } catch (_) {}
    }

    const extra = safeGetField(item, "extra");
    const ckMatch = /^\s*(?:Citation Key|tex\.ids)\s*:\s*([^\s,;]+)/im.exec(extra);
    const citekey = safeGetField(item, "citationKey") || (ckMatch ? ckMatch[1] : "");
    const rawDate = safeGetField(item, "date");
    const yrMatch = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(rawDate);

    return {
      itemID: item.id || null,
      key: String(item.key || ""),
      libraryID: item.libraryID || 1,
      groupID: libInfo.groupID,
      libraryPath: libInfo.libraryPath,
      itemType: itemType || "document",
      title: safeGetField(item, "title"),
      creators: formatItemCreators(item),
      year: yrMatch ? yrMatch[1] : "",
      date: rawDate,
      doi: safeGetField(item, "DOI") || safeGetField(item, "doi"),
      url: safeGetField(item, "url"),
      publicationTitle: safeGetField(item, "publicationTitle") || safeGetField(item, "bookTitle") || safeGetField(item, "proceedingsTitle"),
      volume: safeGetField(item, "volume"),
      issue: safeGetField(item, "issue"),
      pages: safeGetField(item, "pages"),
      abstract: safeGetField(item, "abstractNote") || safeGetField(item, "abstract"),
      extra,
      citekey,
      tags: readItemTags(item),
      attachmentID,
      attachmentKey,
      hasPdf: Boolean(attachmentKey || item.hasPdf),
      annotationCount,
      noteCount,
    };
  }

  function buildZoteroNotePayload(markdown, meta, zCoreArg) {
    const zc = zCoreArg || _localZCore;
    const m = meta && typeof meta === "object" ? meta : {};
    const html = zc && typeof zc.markdownToSafeZoteroNoteHtml === "function"
      ? zc.markdownToSafeZoteroNoteHtml(markdown, m)
      : "<div><pre>" + String(markdown || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") + "</pre></div>";

    const tags = [];
    const seen = new Set();
    const pushTag = (raw) => {
      const t = String(raw || "").trim();
      if (!t) return;
      const low = t.toLowerCase();
      if (seen.has(low)) return;
      seen.add(low);
      tags.push(t);
    };
    pushTag(m.primaryTag || "#atelier-organon");
    if (m.blueprintCmd) {
      const slug = String(m.blueprintCmd).replace(/^\/+/, "").replace(/[^a-z0-9_-]+/gi, "-").toLowerCase();
      if (slug) pushTag("#organon-" + slug);
    }
    return { html, tags };
  }

  function isLibraryEditable(libraryID, zotero) {
    const z = zotero || (typeof Zotero !== "undefined" ? Zotero : null);
    if (!z || !z.Libraries) return true;
    const lid = libraryID || z.Libraries.userLibraryID;
    if (!lid) return true;
    try {
      const lib = typeof z.Libraries.get === "function" ? z.Libraries.get(lid) : null;
      if (!lib) return true;
      if (lib.libraryType === "feed") return false;
      if (lib.editable === false) return false;
    } catch (_) {}
    return true;
  }

  function buildDynamicPathEnv(opts) {
    const cfg = opts && typeof opts === "object" ? opts : {};
    const isWin = Boolean(cfg.isWin);
    const sep = isWin ? ";" : ":";
    const basePath = String(cfg.basePath || "");
    const homeDir = String(cfg.homeDir || "").replace(/[\\/]+$/, "");
    const appData = String(cfg.appData || "").replace(/[\\/]+$/, "");
    const localAppData = String(cfg.localAppData || "").replace(/[\\/]+$/, "");
    const extras = [];
    if (isWin) {
      if (homeDir) {
        extras.push(homeDir + "\\.gemini\\bin", homeDir + "\\.local\\bin");
      }
      if (appData) extras.push(appData + "\\npm");
      if (localAppData) extras.push(localAppData + "\\Programs");
    } else {
      if (homeDir) {
        extras.push(homeDir + "/.gemini/bin", homeDir + "/.local/bin", homeDir + "/.npm-global/bin");
      }
      extras.push("/usr/local/bin", "/opt/homebrew/bin", "/usr/bin", "/bin");
    }
    const seen = new Set();
    const out = [];
    const all = [...extras, ...basePath.split(sep)];
    for (let i = 0; i < all.length; i++) {
      const seg = String(all[i] || "").trim();
      if (!seg) continue;
      const key = isWin ? seg.toLowerCase() : seg;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(seg);
    }
    return out.join(sep);
  }

  const SAFE_POSIX_ENV_KEYS = Object.freeze([
    "HOME",
    "USER",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "LC_MESSAGES",
    "LC_COLLATE",
    "LC_NUMERIC",
    "LC_TIME",
    "TERM",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
    "XDG_CACHE_HOME",
    "XDG_RUNTIME_DIR",
    "TMPDIR",
  ]);

  const SAFE_WIN_ENV_KEYS = Object.freeze([
    "APPDATA",
    "LOCALAPPDATA",
    "USERPROFILE",
    "SYSTEMROOT",
    "COMSPEC",
    "PATHEXT",
    "TEMP",
    "TMP",
  ]);

  const PROVIDER_EXTRA_ENV_KEYS = Object.freeze({
    "cli-claude": ["ANTHROPIC_API_KEY"],
    "cli-codex": ["OPENAI_API_KEY"],
    "cli-gemini": ["GEMINI_API_KEY", "GEMINI_CLI_AUTH_OVERRIDE"],
    "cli-agy": [],
    "cli-custom": [],
  });

  function buildAugmentedEnvPure(opts) {
    const cfg = opts && typeof opts === "object" ? opts : {};
    const isWin = Boolean(cfg.isWin);
    const providerId = String(cfg.providerId || "");
    const getEnv = typeof cfg.getEnv === "function" ? cfg.getEnv : () => "";
    const out = { PATH: String(cfg.pathValue || "") };
    const allowKeys = isWin
      ? [...SAFE_POSIX_ENV_KEYS, ...SAFE_WIN_ENV_KEYS]
      : [...SAFE_POSIX_ENV_KEYS];
    const providerKeys =
      providerId === "cli-custom"
        ? []
        : Array.isArray(PROVIDER_EXTRA_ENV_KEYS[providerId])
        ? PROVIDER_EXTRA_ENV_KEYS[providerId]
        : [];
    const copyKeys = [...allowKeys, ...providerKeys];
    for (let i = 0; i < copyKeys.length; i++) {
      const k = copyKeys[i];
      try {
        const v = getEnv(k);
        if (v) out[k] = String(v);
      } catch (_) {}
    }
    if (Array.isArray(cfg.unsetEnv)) {
      for (let i = 0; i < cfg.unsetEnv.length; i++) {
        out[cfg.unsetEnv[i]] = null;
      }
    }
    if (cfg.envPatch && typeof cfg.envPatch === "object") {
      const keys = Object.keys(cfg.envPatch);
      for (let i = 0; i < keys.length; i++) {
        out[keys[i]] = String(cfg.envPatch[keys[i]]);
      }
    }
    return out;
  }

  function prepareFlatpakSubprocessSpec(spec) {
    const s = spec && typeof spec === "object" ? spec : {};
    const origArgs = Array.isArray(s.args) ? s.args.slice() : [];
    const bin = String(s.bin || "");
    if (!s.isFlatpakWrapped || !s.requiresEnvFd) {
      return {
        bin,
        args: origArgs,
        envFdStdinPayload: "",
        useStdinPipe: false,
      };
    }
    const patch = s.flatpakEnvPatch && typeof s.flatpakEnvPatch === "object" ? s.flatpakEnvPatch : {};
    const secretKeys = Array.isArray(s.flatpakSecretEnvKeys) && s.flatpakSecretEnvKeys.length
      ? s.flatpakSecretEnvKeys
      : Object.keys(patch);
    const chunks = [];
    for (let i = 0; i < secretKeys.length; i++) {
      const k = String(secretKeys[i] || "").replace(/[\0=\r\n]/g, "").trim();
      if (!k || !Object.prototype.hasOwnProperty.call(patch, secretKeys[i])) continue;
      const v = String(patch[secretKeys[i]] == null ? "" : patch[secretKeys[i]]).replace(/\0/g, "");
      chunks.push(k + "=" + v + "\0");
    }
    const envFdStdinPayload = chunks.join("");
    if (!envFdStdinPayload) {
      return {
        bin,
        args: origArgs,
        envFdStdinPayload: "",
        useStdinPipe: false,
      };
    }
    const nextArgs = origArgs.slice();
    const hasEnvFd = nextArgs.some((a) => String(a).startsWith("--env-fd="));
    if (!hasEnvFd) {
      const hostIdx = nextArgs.indexOf("--host");
      if (hostIdx !== -1) {
        nextArgs.splice(hostIdx + 1, 0, "--env-fd=0");
      } else {
        nextArgs.unshift("--env-fd=0");
      }
    }
    return {
      bin,
      args: nextArgs,
      envFdStdinPayload,
      useStdinPipe: true,
    };
  }

  function ensureResearcherSuiteRegistry(hostObj, propName = "ResearcherSuiteRegistry") {
    const host = hostObj && (typeof hostObj === "object" || typeof hostObj === "function") ? hostObj : {};
    if (host[propName] && typeof host[propName].registerPlugin === "function") {
      const existing = host[propName];
      const extraListeners = new Set();
      const isDeadFn = (fn) => {
        try {
          return typeof Components !== "undefined" && Components.utils && typeof Components.utils.isDeadWrapper === "function" && Components.utils.isDeadWrapper(fn);
        } catch (_) {
          return false;
        }
      };
      const notifyExtra = (event, detail) => {
        for (const fn of [...extraListeners]) {
          if (isDeadFn(fn)) {
            extraListeners.delete(fn);
            continue;
          }
          try {
            fn(event, detail);
          } catch (e) {
            if (/dead object/i.test(String((e && e.message) || e || "")) || isDeadFn(fn)) {
              extraListeners.delete(fn);
            }
          }
        }
      };
      if (typeof existing.subscribe !== "function" && typeof existing.onChange !== "function") {
        const polyListeners = new Set();
        const notifyPoly = (event, detail) => {
          for (const fn of [...polyListeners]) {
            if (isDeadFn(fn)) {
              polyListeners.delete(fn);
              continue;
            }
            try {
              fn(event, detail);
            } catch (e) {
              if (/dead object/i.test(String((e && e.message) || e || "")) || isDeadFn(fn)) {
                polyListeners.delete(fn);
              }
            }
          }
        };
        existing.subscribe = function (listener) {
          if (typeof listener !== "function") return () => {};
          polyListeners.add(listener);
          extraListeners.add(listener);
          return () => {
            polyListeners.delete(listener);
            extraListeners.delete(listener);
          };
        };
        existing.onChange = existing.subscribe;
        if (!existing._aporiaNotifyingWrapped && !existing._ccNotifyingWrapped) {
          existing._aporiaNotifyingWrapped = true;
          const rawReg = existing.registerPlugin;
          const origRegister = rawReg.bind(existing);
          existing.registerPlugin = function (descriptor) {
            const res = origRegister(descriptor);
            if (res && typeof res === "object" && descriptor && typeof descriptor === "object") {
              try {
                for (const k of Object.keys(descriptor)) {
                  if (!(k in res)) res[k] = descriptor[k];
                }
              } catch (_) {}
            }
            notifyPoly("register", res || descriptor);
            return res;
          };
          if (existing.register === rawReg) existing.register = existing.registerPlugin;
          if (typeof existing.unregisterPlugin === "function") {
            const rawUnreg = existing.unregisterPlugin;
            const origUnregister = rawUnreg.bind(existing);
            existing.unregisterPlugin = function (id) {
              const res = origUnregister(id);
              notifyPoly("unregister", { id: String(id || "").trim() });
              return res;
            };
            if (existing.unregister === rawUnreg) existing.unregister = existing.unregisterPlugin;
          }
        }
      } else {
        if (typeof existing.subscribe !== "function" && typeof existing.onChange === "function") {
          existing.subscribe = existing.onChange;
        }
        if (typeof existing.onChange !== "function" && typeof existing.subscribe === "function") {
          existing.onChange = existing.subscribe;
        }
        if (!existing._aporiaExtraSubWrapped && !existing._ccExtraSubWrapped && typeof existing.subscribe === "function") {
          existing._aporiaExtraSubWrapped = true;
          const origSub = existing.subscribe.bind(existing);
          const wrappedSub = function (listener) {
            if (typeof listener !== "function") return () => {};
            extraListeners.add(listener);
            const unsubOrig = origSub(listener);
            return () => {
              extraListeners.delete(listener);
              if (typeof unsubOrig === "function") unsubOrig();
            };
          };
          existing.subscribe = wrappedSub;
          existing.onChange = wrappedSub;
        }
        if (!existing._aporiaCapPreservedWrapped && !existing._ccCapPreservedWrapped) {
          existing._aporiaCapPreservedWrapped = true;
          const rawReg = existing.registerPlugin;
          const origRegister = rawReg.bind(existing);
          existing.registerPlugin = function (descriptor) {
            const res = origRegister(descriptor);
            if (res && typeof res === "object" && descriptor && typeof descriptor === "object") {
              try {
                for (const k of Object.keys(descriptor)) {
                  if (!(k in res)) res[k] = descriptor[k];
                }
              } catch (_) {}
            }
            return res;
          };
          if (existing.register === rawReg) existing.register = existing.registerPlugin;
        }
      }
      if (typeof existing.getPlugin !== "function") {
        existing.getPlugin = function (id) {
          const cleanId = String(id || "").trim();
          const list = typeof existing.listPlugins === "function" ? existing.listPlugins() : [];
          return list.find((p) => p && String(p.id || "").trim() === cleanId) || null;
        };
      }
      if (typeof existing.registerAssetFolder !== "function" || typeof existing.listAssetFolders !== "function") {
        const extraFolders = new Map();
        if (typeof existing.registerAssetFolder !== "function") {
          existing.registerAssetFolder = function (folderPath, meta = {}) {
            const clean = String(folderPath || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").trim();
            if (!clean) return false;
            extraFolders.set(clean.toLowerCase(), Object.assign({ path: clean }, meta || {}));
            notifyExtra("registerAssetFolder", { path: clean });
            return true;
          };
        }
        if (typeof existing.listAssetFolders !== "function") {
          existing.listAssetFolders = function () {
            const out = new Map();
            for (const [k, v] of extraFolders.entries()) out.set(k, v);
            for (const p of typeof existing.listPlugins === "function" ? existing.listPlugins() : []) {
              const folders = [];
              if (Array.isArray(p.assetFolders)) folders.push(...p.assetFolders);
              if (typeof p.getAssetFolders === "function") {
                try {
                  const dyn = p.getAssetFolders();
                  if (Array.isArray(dyn)) folders.push(...dyn);
                } catch (_) {}
              }
              for (const f of folders) {
                const rawPath = typeof f === "string" ? f : f && f.path;
                const clean = String(rawPath || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").trim();
                if (!clean) continue;
                const key = clean.toLowerCase();
                if (!out.has(key)) {
                  out.set(key, {
                    path: clean,
                    pluginId: p.id,
                    category: typeof f === "object" && f ? String(f.category || "") : "",
                  });
                }
              }
            }
            return [...out.values()];
          };
        }
      }
      if (typeof existing.getEgoNeighbors !== "function") {
        existing.getEgoNeighbors = function (keyOrPath, opts = {}) {
          const list = typeof existing.listPlugins === "function" ? existing.listPlugins() : [];
          for (const p of list) {
            if (p && typeof p.getEgoNeighbors === "function") {
              try {
                const res = p.getEgoNeighbors(keyOrPath, opts);
                if (Array.isArray(res) && res.length) return res;
              } catch (_) {}
            }
          }
          return [];
        };
      }
      if (typeof existing.focusPaper !== "function") {
        existing.focusPaper = function (keyOrPath, opts = {}) {
          const list = typeof existing.listPlugins === "function" ? existing.listPlugins() : [];
          for (const p of list) {
            if (p && typeof p.focusPaper === "function") {
              try {
                return p.focusPaper(keyOrPath, opts);
              } catch (_) {}
            }
          }
          return false;
        };
      }
      return existing;
    }

    const plugins = new Map();
    const extraAssetFolders = new Map();
    const listeners = new Set();
    const notify = (event, detail) => {
      for (const fn of [...listeners]) {
        try {
          if (typeof Components !== "undefined" && Components.utils && typeof Components.utils.isDeadWrapper === "function" && Components.utils.isDeadWrapper(fn)) {
            listeners.delete(fn);
            continue;
          }
          fn(event, detail);
        } catch (e) {
          if (/dead object/i.test(String((e && e.message) || e || ""))) {
            listeners.delete(fn);
          }
        }
      }
    };
    const registerPlugin = function (descriptor) {
      if (!descriptor || typeof descriptor !== "object" || !descriptor.id) {
        throw new Error("Suite plugin descriptor requires a non-empty id");
      }
      const id = String(descriptor.id).trim();
      const entry = Object.assign({}, descriptor, {
        id,
        name: String(descriptor.name || id).trim(),
        layer: Number.isFinite(Number(descriptor.layer)) ? Number(descriptor.layer) : 99,
        version: String(descriptor.version || "").trim(),
        assetFolders: Array.isArray(descriptor.assetFolders) ? descriptor.assetFolders.slice() : [],
        registeredAt: new Date().toISOString(),
      });
      plugins.set(id, entry);
      notify("register", entry);
      return entry;
    };
    const unregisterPlugin = function (id) {
      const key = String(id || "").trim();
      if (!plugins.has(key)) return false;
      const prev = plugins.get(key);
      plugins.delete(key);
      notify("unregister", prev);
      return true;
    };
    const getPlugin = function (id) {
      return plugins.get(String(id || "").trim()) || null;
    };
    const listPlugins = function () {
      return [...plugins.values()].sort((a, b) => a.layer - b.layer || a.name.localeCompare(b.name));
    };
    const subscribe = function (fn) {
      if (typeof fn !== "function") return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    };
    const registry = {
      version: "1.3",
      plugins,
      registerPlugin,
      unregisterPlugin,
      getPlugin,
      listPlugins,
      register: registerPlugin,
      unregister: unregisterPlugin,
      list: listPlugins,
      subscribe,
      onChange: subscribe,
      registerAssetFolder(folderPath, meta = {}) {
        const clean = String(folderPath || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").trim();
        if (!clean) return false;
        extraAssetFolders.set(clean.toLowerCase(), Object.assign({ path: clean }, meta || {}));
        notify("registerAssetFolder", { path: clean });
        return true;
      },
      listAssetFolders() {
        const out = new Map();
        for (const [k, v] of extraAssetFolders.entries()) out.set(k, v);
        for (const p of plugins.values()) {
          const folders = [];
          if (Array.isArray(p.assetFolders)) folders.push(...p.assetFolders);
          if (typeof p.getAssetFolders === "function") {
            try {
              const dyn = p.getAssetFolders();
              if (Array.isArray(dyn)) folders.push(...dyn);
            } catch (_) {}
          }
          for (const f of folders) {
            const rawPath = typeof f === "string" ? f : f && f.path;
            const clean = String(rawPath || "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").trim();
            if (!clean) continue;
            const k = clean.toLowerCase();
            if (!out.has(k)) {
              out.set(k, {
                path: clean,
                pluginId: p.id,
                category: typeof f === "object" && f ? String(f.category || "") : "",
              });
            }
          }
        }
        return [...out.values()];
      },
      getEgoNeighbors(keyOrPath, opts = {}) {
        for (const p of listPlugins()) {
          if (p && typeof p.getEgoNeighbors === "function") {
            try {
              const res = p.getEgoNeighbors(keyOrPath, opts);
              if (Array.isArray(res) && res.length) return res;
            } catch (_) {}
          }
        }
        return [];
      },
      focusPaper(keyOrPath, opts = {}) {
        for (const p of listPlugins()) {
          if (p && typeof p.focusPaper === "function") {
            try {
              return p.focusPaper(keyOrPath, opts);
            } catch (_) {}
          }
        }
        return false;
      },
    };
    host[propName] = registry;
    return registry;
  }

  const pureExports = {
    PLUGIN_ID,
    PREF_PREFIX,
    DEFAULT_VERSION,
    isLibraryEditable,
    buildDynamicPathEnv,
    buildAugmentedEnvPure,
    prepareFlatpakSubprocessSpec,
    ensureResearcherSuiteRegistry,
    normalizeZoteroItem,
    buildZoteroNotePayload,
  };

  if (typeof module === "object" && module && module.exports) {
    module.exports = pureExports;
  }

  // Stop here when loaded under Node tests without Zotero host globals.
  if (typeof Zotero === "undefined") return;

  // ── Zotero 7–11 Runtime Lifecycle ────────────────────────────────────────

  const oCore = typeof OrganonCore !== "undefined" ? OrganonCore : null;
  const bpCore = typeof OrganonBlueprintCore !== "undefined" ? OrganonBlueprintCore : null;
  const zCore = typeof ZoteroOrganonCore !== "undefined" ? ZoteroOrganonCore : _localZCore;

  const _registeredMenus = [];
  const _registeredMenuIds = [];
  const _activeProcs = new Set();
  let _usingMenuManager = false;
  let _paneRegisteredID = null;
  let _prefPaneID = null;
  let _readerMenuHandler = null;
  let _workbenchWin = null;
  let _lastAgyUsage = null;

  function isDeadWin(win) {
    try {
      return !win || win.closed || (typeof Components !== "undefined" && Components.utils && Components.utils.isDeadWrapper(win));
    } catch (_) {
      return true;
    }
  }

  function getPref(key, fallback) {
    try {
      const val = Zotero.Prefs.get(PREF_PREFIX + key, true);
      if (val === undefined) return fallback;
      if ((key === "model" || key === "fastModel" || key === "frontierModel") && oCore && typeof oCore.migrateDeprecatedModelSlug === "function") {
        return oCore.migrateDeprecatedModelSlug(val);
      }
      return val;
    } catch (_) {
      return fallback;
    }
  }

  function setPref(key, val) {
    try {
      Zotero.Prefs.set(PREF_PREFIX + key, val, true);
    } catch (e) {
      try { Zotero.logError(e); } catch (_) {}
    }
  }

  function getTriagePref(key, fallback) {
    try {
      const val = Zotero.Prefs.get(TRIAGE_PREF_PREFIX + key, true);
      return val !== undefined ? val : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function notify(title, body) {
    try {
      const pw = new Zotero.ProgressWindow({ closeOnClick: true });
      pw.changeHeadline(title);
      if (body) new pw.ItemProgress("", body);
      pw.show();
      pw.startCloseTimer(4200);
    } catch (_) {}
  }

  function getApiKeyInfo(providerId) {
    const pid = String(providerId || "").trim().toLowerCase();
    const ownKeys = {};
    const triageKeys = {};
    const allHttp = ["gemini", "anthropic", "openai", "openrouter", "groq", "deepseek", "ollama", "lmstudio", "custom"];
    for (let i = 0; i < allHttp.length; i++) {
      const p = allHttp[i];
      ownKeys[p] = String(getPref("apiKey." + p, "") || "").trim();
    }
    triageKeys.gemini = String(getTriagePref("gemini.apiKey", "") || "").trim();
    triageKeys.anthropic = String(getTriagePref("anthropic.apiKey", "") || "").trim();
    triageKeys.openai = String(getTriagePref("openai.apiKey", "") || "").trim();
    if (pid === "cli-gemini") {
      return zCore.resolveEffectiveApiKey("gemini", ownKeys, triageKeys);
    }
    return zCore.resolveEffectiveApiKey(pid, ownKeys, triageKeys);
  }

  function getProviderBaseURL(providerId) {
    const pid = String(providerId || "").trim().toLowerCase();
    if (pid === "ollama") return String(getPref("baseURL.ollama", "http://localhost:11434/v1") || "").trim();
    if (pid === "lmstudio") return String(getPref("baseURL.lmstudio", "http://localhost:1234/v1") || "").trim();
    if (pid === "custom") return String(getPref("baseURL.custom", "") || "").trim();
    return oCore ? oCore.getProviderPreset(pid).baseURL : "";
  }

  function getCliBinaryPath(providerId) {
    const pid = String(providerId || "").trim().toLowerCase();
    if (pid === "cli-agy") return String(getPref("cli.agyPath", "agy") || "agy").trim();
    if (pid === "cli-claude") return String(getPref("cli.claudePath", "claude") || "claude").trim();
    if (pid === "cli-gemini") return String(getPref("cli.geminiPath", "gemini") || "gemini").trim();
    if (pid === "cli-codex") return String(getPref("cli.codexPath", "codex") || "codex").trim();
    return String(getPref("cli.customPath", "") || "").trim();
  }

  function getRoutingSettings() {
    return {
      defaultProvider: String(getPref("provider", "gemini") || "gemini"),
      defaultModel: String(getPref("model", "gemini-3.5-flash-lite") || "gemini-3.5-flash-lite"),
      tierMode: String(getPref("tierMode", "auto") || "auto"),
      twoPhaseOrchestrate: Boolean(getPref("twoPhaseOrchestrate", false)),
      fastProvider: String(getPref("fastProvider", "gemini") || "gemini"),
      fastModel: String(getPref("fastModel", "gemini-3.5-flash-lite") || "gemini-3.5-flash-lite"),
      frontierProvider: String(getPref("frontierProvider", "anthropic") || "anthropic"),
      frontierModel: String(getPref("frontierModel", "claude-sonnet-5-5") || "claude-sonnet-5-5"),
    };
  }

  function getCustomBlueprints() {
    try {
      const raw = String(getPref("customBlueprintsJson", "[]") || "[]");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveCustomBlueprints(list) {
    const arr = Array.isArray(list) ? list : [];
    setPref("customBlueprintsJson", JSON.stringify(arr));
    return arr;
  }

  function getAllBlueprints() {
    return zCore ? zCore.mergeBlueprints(getCustomBlueprints(), bpCore) : [];
  }

  function getDynamicPathEnv() {
    const isWin = Boolean(Zotero.isWin);
    let basePath = "";
    let appData = "";
    let localAppData = "";
    const CiRef = typeof Ci !== "undefined" ? Ci : Components.interfaces;
    try {
      const env = Components.classes["@mozilla.org/process/environment;1"].getService(CiRef.nsIEnvironment);
      basePath = String(env.get("PATH") || "");
      if (isWin) {
        appData = String(env.get("APPDATA") || "");
        localAppData = String(env.get("LOCALAPPDATA") || "");
      }
    } catch (_) {}
    let homeDir = "";
    try {
      homeDir = Services.dirsvc.get("Home", CiRef.nsIFile).path;
    } catch (_) {}
    return buildDynamicPathEnv({ basePath, homeDir, appData, localAppData, isWin });
  }

  function resolveSubprocessModule() {
    try {
      if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.importESModule === "function") {
        const mod = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
        if (mod && mod.Subprocess) return mod.Subprocess;
      }
    } catch (_) {}
    try {
      if (typeof ChromeUtils !== "undefined" && typeof ChromeUtils.import === "function") {
        const mod = ChromeUtils.import("resource://gre/modules/Subprocess.jsm");
        if (mod && mod.Subprocess) return mod.Subprocess;
      }
    } catch (_) {}
    return null;
  }

  function buildAugmentedEnv(envPatch, unsetEnv, providerId) {
    const isWin = Boolean(Zotero.isWin);
    let envSvc = null;
    try {
      const CiRef = typeof Ci !== "undefined" ? Ci : Components.interfaces;
      envSvc = Components.classes["@mozilla.org/process/environment;1"].getService(CiRef.nsIEnvironment);
    } catch (_) {}
    return buildAugmentedEnvPure({
      isWin,
      providerId: providerId || "",
      pathValue: getDynamicPathEnv(),
      getEnv: (k) => (envSvc ? envSvc.get(k) : ""),
      envPatch,
      unsetEnv,
    });
  }

  async function readAllPipe(pipe) {
    if (!pipe) return "";
    const chunks = [];
    try {
      while (true) {
        const data = await pipe.readString();
        if (!data) break;
        chunks.push(data);
      }
    } catch (_) {}
    return chunks.join("");
  }

  async function runSubprocessCommand(bin, args, envPatch, unsetEnv, timeoutMs, runOpts) {
    const sp = resolveSubprocessModule();
    if (!sp) {
      throw new Error("Mozilla Subprocess module is unavailable in this Zotero runtime.");
    }
    const opts = runOpts && typeof runOpts === "object" ? runOpts : {};
    const envObj = buildAugmentedEnv(envPatch, unsetEnv, opts.providerId || "");
    let commandPath = String(bin || "");
    if (!/[\\/]/.test(commandPath)) {
      try {
        commandPath = await sp.pathSearch(commandPath, envObj);
      } catch (_) {
        commandPath = String(bin || "");
      }
    }
    const envFdStdinPayload = String(opts.envFdStdinPayload || "");
    const callOpts = {
      command: commandPath,
      arguments: Array.isArray(args) ? args : [],
      environment: envObj,
      stdout: "pipe",
      stderr: "pipe",
    };
    if (envFdStdinPayload) {
      callOpts.stdin = "pipe";
    }
    const proc = await sp.call(callOpts);
    _activeProcs.add(proc);
    if (envFdStdinPayload && proc.stdin) {
      try {
        await proc.stdin.write(envFdStdinPayload);
      } catch (_) {}
      try {
        await proc.stdin.close();
      } catch (_) {}
    }
    const waitMs = Math.max(5000, Number(timeoutMs) || 120000);
    let timedOut = false;
    const timerWin = Zotero.getMainWindow?.() || null;
    const timer = timerWin && typeof timerWin.setTimeout === "function"
      ? timerWin.setTimeout(() => {
          timedOut = true;
          try { proc.kill(0); } catch (_) {}
        }, waitMs)
      : null;
    try {
      const [stdout, stderr, exitInfo] = await Promise.all([
        readAllPipe(proc.stdout),
        readAllPipe(proc.stderr),
        proc.wait(),
      ]);
      if (timedOut) {
        throw new Error("CLI command timed out after " + Math.round(waitMs / 1000) + "s.");
      }
      return {
        exitCode: exitInfo && typeof exitInfo.exitCode === "number" ? exitInfo.exitCode : -1,
        stdout: String(stdout || ""),
        stderr: String(stderr || ""),
      };
    } finally {
      _activeProcs.delete(proc);
      try {
        if (timer && timerWin && typeof timerWin.clearTimeout === "function") timerWin.clearTimeout(timer);
      } catch (_) {}
    }
  }

  async function loadAgyUsage() {
    if (!oCore) return { ok: false, summary: "" };
    const useFlatpak = Boolean(getPref("cli.useFlatpakHost", false));
    const bin = getCliBinaryPath("cli-agy") || "agy";
    try {
      const runBin = useFlatpak ? "flatpak-spawn" : bin;
      const runArgs = useFlatpak ? ["--host", "--", bin, "usage"] : ["usage"];
      const res = await runSubprocessCommand(runBin, runArgs, {}, [], 15000, { providerId: "cli-agy" });
      const parsed = oCore.parseAgyUsageOutput((res.stdout || "") + "\n" + (res.stderr || ""));
      if (parsed.ok) _lastAgyUsage = parsed;
      return parsed;
    } catch (e) {
      return { ok: false, summary: "", error: String((e && e.message) || e) };
    }
  }

  async function listOllamaModels(baseURL) {
    if (!oCore) return [];
    const url = oCore.buildOllamaTagsUrl(baseURL || getProviderBaseURL("ollama"));
    const xhr = await Zotero.HTTP.request("GET", url, {
      responseType: "text",
      successCodes: false,
      timeout: 8000,
    });
    const text = String((xhr && xhr.responseText) || "");
    let json = null;
    try { json = JSON.parse(text); } catch (_) {}
    if (!xhr || xhr.status >= 400 || xhr.status === 0) {
      throw new Error("Ollama tags endpoint returned HTTP " + (xhr ? xhr.status : 0));
    }
    return oCore.parseOllamaTagsResponse(json);
  }

  function isLoopbackEndpointUrl(rawUrl) {
    try {
      const u = new URL(String(rawUrl || "").trim());
      const h = String(u.hostname || "").toLowerCase();
      return h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]" || h.endsWith(".localhost");
    } catch (_) {
      return false;
    }
  }

  async function loadOrganonIrbScrubberFailClosed() {
    let configuredKeyPath = "";
    try {
      configuredKeyPath = String(Zotero.Prefs.get(TRIAGE_PREF_PREFIX + "irb.keyPath", true) || "").trim();
    } catch (_) {}
    if (!configuredKeyPath) {
      return { active: false, scrubText: (s) => String(s == null ? "" : s) };
    }
    let parsedKey = null;
    try {
      if (typeof IOUtils === "undefined" || !(await IOUtils.exists(configuredKeyPath))) {
        throw new Error(`Configured IRB key file not found: ${configuredKeyPath}`);
      }
      parsedKey = JSON.parse(await IOUtils.readUTF8(configuredKeyPath));
    } catch (err) {
      throw new Error(`IRB Shield fail-closed: cannot load IRB key (${(err && err.message) || err}). Aborting external AI call.`);
    }
    const irbMod =
      (typeof AporiaIrbShieldCore !== "undefined" && AporiaIrbShieldCore) ||
      (typeof globalThis !== "undefined" && globalThis.AporiaIrbShieldCore) ||
      null;
    if (!parsedKey || typeof parsedKey !== "object" || Array.isArray(parsedKey)) {
      throw new Error("IRB Shield fail-closed: invalid pseudonyms.json root schema.");
    }
    const store = irbMod && typeof irbMod.normalizePseudonymStore === "function"
      ? irbMod.normalizePseudonymStore(parsedKey)
      : null;
    const rawEntries = Array.isArray(parsedKey.entries)
      ? parsedKey.entries
      : Array.isArray(parsedKey.participants)
      ? parsedKey.participants
      : Array.isArray(parsedKey.pseudonyms)
      ? parsedKey.pseudonyms
      : (store && Array.isArray(store.entries) ? store.entries : []);
    const pairs = [];
    for (const e of rawEntries) {
      if (!e || e.enabled === false) continue;
      const pseudo = String(e.pseudonym || e.token || e.code || "").trim();
      if (!pseudo) continue;
      const names = [e.real, e.original, e.realName, ...(Array.isArray(e.aliases) ? e.aliases : [])]
        .map((x) => String(x || "").normalize("NFC").trim())
        .filter((x) => x.length >= 2);
      for (const nm of names) pairs.push({ nm, pseudo });
    }
    pairs.sort((a, b) => b.nm.length - a.nm.length);
    const escRx = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const scrubText = (txt) => {
      if (typeof txt !== "string" || !txt) return txt == null ? "" : String(txt);
      let out = txt.normalize("NFC");
      if (irbMod && typeof irbMod.scrubTextWithShield === "function" && store) {
        const res = irbMod.scrubTextWithShield(out, store, { isExternal: true });
        out = typeof res === "string" ? res : String((res && res.text) != null ? res.text : out);
      }
      for (const { nm, pseudo } of pairs) {
        const pat = nm.split(/[\s_]+/).map(escRx).join("[\\s_]+");
        out = out.replace(new RegExp(pat, "gi"), () => pseudo);
      }
      const low = out.toLowerCase();
      for (const { nm } of pairs) {
        if (low.includes(nm.toLowerCase())) {
          throw new Error("IRB Shield fail-closed: unredacted participant identifier remained in outbound AI prompt.");
        }
      }
      return out;
    };
    return { active: true, scrubText };
  }

  async function invokeSingleTarget(target, opts) {
    const start = Date.now();
    const pid = target.providerId;
    const model = target.model;
    const preset = oCore.getProviderPreset(pid);

    if (preset.kind === "http") {
      const keyInfo = getApiKeyInfo(pid);
      const baseURL = getProviderBaseURL(pid);
      const isExternal = !isLoopbackEndpointUrl(baseURL);
      let sysPrompt = opts.systemPrompt || "";
      let msgs = opts.messages || [{ role: "user", content: opts.userPrompt || "" }];
      if (isExternal) {
        const shield = await loadOrganonIrbScrubberFailClosed();
        if (shield.active) {
          sysPrompt = shield.scrubText(sysPrompt);
          msgs = msgs.map((m) =>
            m && typeof m === "object"
              ? Object.assign({}, m, { content: typeof m.content === "string" ? shield.scrubText(m.content) : m.content })
              : m
          );
        }
      }
      const req = oCore.buildProviderHttpRequest({
        providerId: pid,
        model,
        baseURL,
        apiKey: keyInfo.apiKey,
        systemPrompt: sysPrompt,
        messages: msgs,
        temperature: opts.temperature,
        maxTokens: opts.maxTokens,
      });
      const xhr = await Zotero.HTTP.request(req.method, req.url, {
        headers: req.headers,
        body: JSON.stringify(req.body),
        responseType: "text",
        successCodes: false,
        timeout: 180000,
      });
      const rawText = String((xhr && xhr.responseText) || "");
      let json = null;
      if (rawText) {
        try { json = JSON.parse(rawText); } catch (_) {}
      }
      const parsed = oCore.parseProviderHttpResponse(pid, xhr ? xhr.status : 0, json, rawText);
      return Object.assign({}, parsed, {
        providerId: pid,
        model,
        elapsedMs: Date.now() - start,
        keySource: keyInfo.source,
      });
    }

    // Desktop CLI runner (external cloud CLI egress -> fail-closed IRB scrub, B3-W2-FA-02)
    const cliShield = await loadOrganonIrbScrubberFailClosed();
    const safeCliPrompt = cliShield.active
      ? cliShield.scrubText(opts.fullPrompt || opts.userPrompt || "")
      : (opts.fullPrompt || opts.userPrompt || "");
    const keyInfo = getApiKeyInfo(pid);
    const bin = getCliBinaryPath(pid);
    const spec = oCore.buildCliSpawnSpec({
      providerId: pid,
      binaryPath: bin,
      model,
      mode: "plan",
      prompt: safeCliPrompt,
      useFlatpakHost: Boolean(getPref("cli.useFlatpakHost", false)),
      apiKey: keyInfo.apiKey,
      customArgsTemplate: String(getPref("cli.customArgs", "-p {{prompt}}") || "-p {{prompt}}"),
      resumeSession: false,
    });
    const prepared = prepareFlatpakSubprocessSpec(spec);
    const res = await runSubprocessCommand(
      prepared.bin,
      prepared.args,
      spec.isFlatpakWrapped ? {} : spec.envPatch,
      spec.isFlatpakWrapped ? [] : spec.unsetEnv,
      180000,
      { providerId: pid, envFdStdinPayload: prepared.envFdStdinPayload }
    );
    let text = oCore.stripAnsi(res.stdout || "").trim();
    if (pid === "cli-gemini") text = oCore.cleanGeminiCliNoise(text);
    if (res.exitCode !== 0 || !text) {
      const errOut = oCore.stripAnsi(res.stderr || "").trim();
      return {
        ok: false,
        text: "",
        usage: null,
        finishReason: "error",
        error: errOut || (text ? "" : "Empty reply from " + preset.shortLabel + " (exit " + res.exitCode + ")."),
        providerId: pid,
        model,
        elapsedMs: Date.now() - start,
        keySource: keyInfo.source,
      };
    }
    return {
      ok: true,
      text,
      usage: null,
      finishReason: "stop",
      error: "",
      providerId: pid,
      model,
      elapsedMs: Date.now() - start,
      keySource: keyInfo.source,
    };
  }

  function resolveTarget(opts) {
    if (!oCore) {
      return { providerId: "gemini", model: "gemini-3.5-flash-lite", tier: "active", resolvedTier: "active", reason: "", source: "active", kind: "http" };
    }
    const cfg = opts && typeof opts === "object" ? opts : {};
    const settings = getRoutingSettings();
    return oCore.resolveExecutionTarget({
      tier: cfg.tier || settings.tierMode || "auto",
      blueprint: cfg.blueprint || null,
      settings,
      activeProvider: cfg.activeProvider || settings.defaultProvider,
      activeModel: cfg.activeModel || settings.defaultModel,
      prompt: cfg.prompt || "",
      mode: "plan",
      mentionCount: cfg.mentionCount || 0,
      estimatedTokens: cfg.estimatedTokens || 0,
      hasZoteroContext: Boolean(cfg.hasZoteroContext),
      objectiveCount: cfg.objectiveCount || 0,
    });
  }

  async function runQuery(opts) {
    if (!oCore) throw new Error("OrganonCore not loaded.");
    const cfg = opts && typeof opts === "object" ? opts : {};
    const settings = getRoutingSettings();
    const prompt = String(cfg.prompt || "").trim();
    if (!prompt) throw new Error("Prompt cannot be empty.");

    const suiteCtx = cfg.suiteContext || {};
    const userPieces = [];
    if (cfg.selectionText) {
      userPieces.push("[Selected PDF Passage]:\n" + String(cfg.selectionText).trim().slice(0, 6000));
    }
    if (cfg.zoteroContextText) {
      userPieces.push("[Grounded Zotero Context]:\n" + String(cfg.zoteroContextText));
    }
    userPieces.push(prompt);

    const composed = oCore.buildComposedPrompt({
      mode: "plan",
      includeWriteProtocol: false,
      providerId: cfg.activeProvider || settings.defaultProvider,
      history: Array.isArray(cfg.history) ? cfg.history : [],
      suiteContext: {
        objectives: suiteCtx.objectives || "",
        palette: suiteCtx.palette || "",
      },
      prompt: userPieces.join("\n\n"),
    });

    const target = resolveTarget({
      tier: cfg.tier || settings.tierMode,
      blueprint: cfg.blueprint || null,
      activeProvider: cfg.activeProvider || settings.defaultProvider,
      activeModel: cfg.activeModel || settings.defaultModel,
      prompt,
      estimatedTokens: composed.estimatedTokens,
      hasZoteroContext: Boolean(cfg.zoteroContextText),
      objectiveCount: suiteCtx.objectiveCount || 0,
    });

    const useTwoPhase = Boolean(cfg.twoPhaseOrchestrate !== undefined ? cfg.twoPhaseOrchestrate : settings.twoPhaseOrchestrate);
    const frontierTarget = resolveTarget({ tier: "frontier", activeProvider: settings.frontierProvider, activeModel: settings.frontierModel });
    const fastTarget = resolveTarget({ tier: "fast", activeProvider: settings.fastProvider, activeModel: settings.fastModel });
    const canOrchestrate = useTwoPhase && (frontierTarget.providerId !== fastTarget.providerId || frontierTarget.model !== fastTarget.model);

    if (canOrchestrate) {
      const planPrompt = oCore.buildOrchestratorPlanPrompt({ prompt, mode: "plan" });
      const planFull = [composed.systemPrompt, cfg.zoteroContextText ? "[Grounded Zotero Context]:\n" + cfg.zoteroContextText : "", planPrompt]
        .filter(Boolean)
        .join("\n\n");
      const planRes = await invokeSingleTarget(frontierTarget, {
        systemPrompt: composed.systemPrompt,
        userPrompt: planPrompt,
        fullPrompt: planFull,
      });
      if (!planRes.ok) {
        return Object.assign({}, planRes, {
          tier: "2-phase",
          resolvedTier: "frontier",
          reason: "Phase 1 planning failed",
          planText: "",
          planMeta: null,
        });
      }
      const execUserPrompt = oCore.buildOrchestratorExecutePrompt({
        prompt: userPieces.join("\n\n"),
        planText: planRes.text,
      });
      const execFull = composed.systemPrompt ? composed.systemPrompt + "\n\n" + execUserPrompt : execUserPrompt;
      const execRes = await invokeSingleTarget(fastTarget, {
        systemPrompt: composed.systemPrompt,
        userPrompt: execUserPrompt,
        fullPrompt: execFull,
      });
      return Object.assign({}, execRes, {
        tier: "2-phase",
        resolvedTier: "fast",
        reason: frontierTarget.providerId + " → " + fastTarget.providerId,
        planText: planRes.text,
        planMeta: { providerId: planRes.providerId, model: planRes.model, elapsedMs: planRes.elapsedMs },
      });
    }

    const res = await invokeSingleTarget(target, {
      systemPrompt: composed.systemPrompt,
      userPrompt: composed.userPrompt,
      fullPrompt: composed.fullPrompt,
    });
    return Object.assign({}, res, {
      tier: target.tier,
      resolvedTier: target.resolvedTier,
      reason: target.reason,
      planText: "",
      planMeta: null,
    });
  }

  async function testConnection(providerId, model, baseURL) {
    const pid = String(providerId || getPref("provider", "gemini"));
    const m = String(model || getPref("model", oCore.getProviderPreset(pid).defaultModel));
    if (baseURL && (pid === "ollama" || pid === "lmstudio" || pid === "custom")) {
      setPref("baseURL." + pid, String(baseURL));
    }
    return invokeSingleTarget(
      { providerId: pid, model: m },
      {
        systemPrompt: "Reply with exactly: ORGANON_OK",
        userPrompt: "Ping",
        fullPrompt: "Reply with exactly: ORGANON_OK",
      }
    );
  }

  // ── Silent Zotero Grounding Extractor ────────────────────────────────────

  async function readFulltextSilent(att) {
    if (!att) return "";
    // Tier 1: Silent headless Zotero.PDFWorker
    if (Zotero.PDFWorker && typeof Zotero.PDFWorker.getFullText === "function") {
      try {
        const res = await Zotero.PDFWorker.getFullText(att.id, null, true);
        const text = typeof res === "string" ? res : (res && typeof res.text === "string" ? res.text : "");
        if (text && text.trim()) {
          if (text.includes("\f")) {
            return text.split("\f").map((p, i) => "[Page " + (i + 1) + "]\n" + p.trim()).filter((x) => x.length > 10).join("\n\n");
          }
          return text.trim();
        }
      } catch (_) {}
    }
    // Tier 2: Zotero.Fulltext cache file
    if (Zotero.Fulltext && typeof Zotero.Fulltext.getItemCacheFile === "function") {
      try {
        const cacheFile = Zotero.Fulltext.getItemCacheFile(att);
        if (cacheFile) {
          if (Zotero.File && typeof Zotero.File.getContentsAsync === "function") {
            const c = String((await Zotero.File.getContentsAsync(cacheFile)) || "").trim();
            if (c) return c;
          } else if (typeof IOUtils !== "undefined" && typeof IOUtils.readUTF8 === "function") {
            const p = typeof cacheFile === "string" ? cacheFile : cacheFile.path;
            if (p) {
              const c = String((await IOUtils.readUTF8(p)) || "").trim();
              if (c) return c;
            }
          }
        }
      } catch (_) {}
    }
    // Tier 3: Zotero.Fulltext.getIndexedText
    if (Zotero.Fulltext && typeof Zotero.Fulltext.getIndexedText === "function") {
      try {
        const c = String((await Zotero.Fulltext.getIndexedText(att)) || "").trim();
        if (c) return c;
      } catch (_) {}
    }
    return "";
  }

  async function extractItemGrounding(rawItems, opts) {
    const cfg = opts && typeof opts === "object" ? opts : {};
    const includeFulltext = cfg.includeFulltext !== undefined ? Boolean(cfg.includeFulltext) : Boolean(getPref("context.includeFulltext", true));
    const includeAnnotations = cfg.includeAnnotations !== undefined ? Boolean(cfg.includeAnnotations) : Boolean(getPref("context.includeAnnotations", true));
    const includeNotes = cfg.includeNotes !== undefined ? Boolean(cfg.includeNotes) : Boolean(getPref("context.includeNotes", true));
    const maxItems = Math.max(1, Number(cfg.maxItems || getPref("context.maxItems", 8)));
    const maxCharsPerItem = Math.max(1200, Number(cfg.maxCharsPerItem || getPref("context.maxCharsPerItem", 24000)));

    const list = (Array.isArray(rawItems) ? rawItems : []).slice(0, maxItems);
    const enriched = [];

    for (let i = 0; i < list.length; i++) {
      let it = list[i];
      if (!it || it.deleted) continue;
      if (typeof it.isRegularItem === "function" && !it.isRegularItem()) {
        if (it.parentID && Zotero.Items && typeof Zotero.Items.getAsync === "function") {
          try {
            const parent = await Zotero.Items.getAsync(it.parentID);
            if (parent && parent.isRegularItem && parent.isRegularItem()) it = parent;
            else continue;
          } catch (_) {
            continue;
          }
        } else {
          continue;
        }
      }

      const norm = normalizeZoteroItem(it, Zotero);
      if (!norm) continue;
      const annotations = [];
      const notes = [];
      let fulltext = "";

      if (typeof it.getAttachments === "function") {
        const attIds = it.getAttachments() || [];
        let attObjs = [];
        try {
          const allObjects = attIds.every((x) => typeof x === "object" && x);
          if (allObjects) attObjs = attIds;
          else if (typeof Zotero.Items.getAsync === "function") attObjs = await Zotero.Items.getAsync(attIds);
          else attObjs = attIds.map((id) => Zotero.Items.get(id));
        } catch (_) {
          attObjs = attIds.map((x) => (typeof x === "object" ? x : Zotero.Items.get(x)));
        }
        let pdfAtt = null;
        for (let a = 0; a < attObjs.length; a++) {
          const att = attObjs[a];
          if (!att || att.deleted) continue;
          if (!pdfAtt && isPdfAtt(att)) pdfAtt = att;
          if (includeAnnotations && canReadAnnotations(att)) {
            try {
              const rawAnns = att.getAnnotations() || [];
              for (let k = 0; k < rawAnns.length; k++) {
                const ann = rawAnns[k];
                if (!ann || ann.deleted) continue;
                const txt = String(ann.annotationText || safeGetField(ann, "text") || "").trim();
                const cmt = String(ann.annotationComment || safeGetField(ann, "comment") || "").trim();
                if (!txt && !cmt) continue;
                annotations.push({
                  key: String(ann.key || ""),
                  attachmentKey: String(att.key || ""),
                  pageLabel: ann.annotationPageLabel != null ? String(ann.annotationPageLabel) : "",
                  color: String(ann.annotationColor || ""),
                  text: txt,
                  comment: cmt,
                });
              }
            } catch (_) {}
          }
        }
        if (includeFulltext && pdfAtt) {
          fulltext = await readFulltextSilent(pdfAtt);
        }
      }

      if (includeNotes && typeof it.getNotes === "function") {
        const noteIds = it.getNotes() || [];
        try {
          const noteObjs = typeof Zotero.Items.getAsync === "function"
            ? await Zotero.Items.getAsync(noteIds)
            : noteIds.map((nid) => Zotero.Items.get(nid));
          for (let n = 0; n < noteObjs.length; n++) {
            const no = noteObjs[n];
            if (!no || no.deleted) continue;
            const rawHtml = typeof no.getNote === "function" ? no.getNote() : "";
            if (rawHtml) notes.push({ html: String(rawHtml) });
          }
        } catch (_) {}
      }

      enriched.push(Object.assign({}, norm, { annotations, notes, fulltext }));
    }

    const formatted = zCore.formatZoteroItemsContext(enriched, {
      includeFulltext,
      includeAnnotations,
      includeNotes,
      maxItems,
      maxCharsPerItem,
    });
    return {
      items: enriched,
      contextText: formatted.text,
      stats: formatted.stats,
    };
  }

  function getPassiveSuiteContext() {
    let objectivesText = "";
    let objectiveCount = 0;
    let paletteText = "";
    let slotCount = 0;
    const triageApi = Zotero.TaxonomyTriage && Zotero.TaxonomyTriage.api ? Zotero.TaxonomyTriage.api : null;
    if (triageApi) {
      if (typeof triageApi.getResearchProfiles === "function") {
        try {
          const profs = triageApi.getResearchProfiles() || [];
          const active = profs.filter((p) => p && !p.archived && p.enabled !== false);
          objectiveCount = active.length;
          objectivesText = zCore.formatSuiteObjectivesContext(active);
        } catch (_) {}
      }
      if (typeof triageApi.resolveTaxonomy === "function") {
        try {
          const tax = triageApi.resolveTaxonomy();
          const slots = tax && Array.isArray(tax.slots) ? tax.slots : [];
          slotCount = slots.filter((s) => s && s.enabled !== false && (s.name || s.label)).length;
          paletteText = zCore.formatSuitePaletteContext(slots);
        } catch (_) {}
      }
    }
    return {
      hasTriage: Boolean(triageApi),
      objectivesText,
      objectiveCount,
      paletteText,
      slotCount,
    };
  }

  function getSuiteCompanions() {
    const map = [];
    const checks = [
      ["library-sentinel", "Library Sentinel", Boolean(Zotero.LibrarySentinel)],
      ["taxonomy-notetaker", "Taxonomy Note-Taker", Boolean(Zotero.TaxonomyNotetaker)],
      ["qualitative-studio", "Qualitative Studio", Boolean(Zotero.QualitativeStudio)],
      ["taxonomy-triage", "Taxonomy Triage", Boolean(Zotero.TaxonomyTriage)],
      ["taxonomy-constellation", "Taxonomy Constellation", Boolean(Zotero.TaxonomyConstellation)],
      ["evidence-loom", "Evidence Loom", Boolean(Zotero.EvidenceLoom)],
      ["citation-provenance", "Citation Provenance", Boolean(Zotero.CitationProvenance)],
      ["atelier-organon", "Atelier Organon", true],
    ];
    for (let i = 0; i < checks.length; i++) {
      map.push({ id: checks[i][0], name: checks[i][1], active: checks[i][2] });
    }
    return map;
  }

  // ── Non-Destructive Zotero Write-Back & URI Navigation ───────────────────

  async function saveOutputAsZoteroNote(opts) {
    const cfg = opts && typeof opts === "object" ? opts : {};
    const items = Array.isArray(cfg.items) ? cfg.items.filter(Boolean) : [];
    const payload = buildZoteroNotePayload(cfg.markdown || "", {
      title: cfg.title || "Atelier Organon Synthesis",
      providerId: cfg.providerId || "",
      model: cfg.model || "",
      timestamp: cfg.timestamp || new Date().toISOString().slice(0, 16).replace("T", " "),
      blueprintCmd: cfg.blueprintCmd || "",
      itemTitles: items.map((x) => x.title || x.key || "").filter(Boolean),
      primaryTag: String(getPref("note.tag", "#atelier-organon") || "#atelier-organon"),
    }, zCore);

    const requestedLibID = (items[0] && items[0].libraryID) || Zotero.Libraries.userLibraryID;
    let targetLibID = requestedLibID;
    let fellBackToPersonal = false;
    if (!isLibraryEditable(targetLibID, Zotero)) {
      const fallbackLibID = Zotero.Libraries.userLibraryID;
      if (!isLibraryEditable(fallbackLibID, Zotero)) {
        notify("Atelier Organon", "Target library is read-only — note was not saved.");
        return { ok: false, skippedReadOnly: true, error: "Target library is read-only." };
      }
      targetLibID = fallbackLibID;
      fellBackToPersonal = true;
    }

    const note = new Zotero.Item("note");
    note.libraryID = targetLibID;
    let attachedAsChild = false;
    if (!fellBackToPersonal && items.length === 1 && items[0].itemID) {
      note.parentID = items[0].itemID;
      attachedAsChild = true;
    } else if (cfg.collectionID) {
      try {
        const col = Zotero.Collections
          ? (typeof Zotero.Collections.getAsync === "function"
            ? await Zotero.Collections.getAsync(cfg.collectionID)
            : Zotero.Collections.get(cfg.collectionID))
          : null;
        if (col && col.libraryID === note.libraryID) {
          note.addToCollection(cfg.collectionID);
        }
      } catch (_) {}
    }
    note.setNote(payload.html);
    for (let i = 0; i < payload.tags.length; i++) {
      note.addTag(payload.tags[i]);
    }
    await note.saveTx();
    notify(
      "Atelier Organon",
      fellBackToPersonal
        ? "Target group is read-only — saved standalone note to My Library (" + payload.tags[0] + ")."
        : attachedAsChild
        ? "Saved child note (" + payload.tags[0] + ")."
        : "Saved standalone note (" + payload.tags[0] + ")."
    );
    return { ok: true, noteID: note.id, noteKey: note.key, tags: payload.tags, fellBackToPersonal };
  }

  async function applyTagsToItems(itemIDs, tags) {
    const ids = Array.isArray(itemIDs) ? itemIDs.filter(Boolean) : [];
    const cleanTags = Array.isArray(tags) ? tags.map((t) => String(t || "").trim()).filter(Boolean) : [];
    if (!ids.length || !cleanTags.length) return { updatedItems: 0, addedTags: 0, skippedReadOnly: 0 };
    let updatedItems = 0;
    let addedTags = 0;
    let skippedReadOnly = 0;
    for (let i = 0; i < ids.length; i++) {
      const it = typeof Zotero.Items.getAsync === "function" ? await Zotero.Items.getAsync(ids[i]) : Zotero.Items.get(ids[i]);
      if (!it || it.deleted) continue;
      if (!isLibraryEditable(it.libraryID, Zotero)) {
        skippedReadOnly += 1;
        continue;
      }
      let changed = false;
      for (let j = 0; j < cleanTags.length; j++) {
        if (!it.hasTag(cleanTags[j])) {
          it.addTag(cleanTags[j]);
          addedTags += 1;
          changed = true;
        }
      }
      if (changed) {
        await it.saveTx();
        updatedItems += 1;
      }
    }
    notify("Atelier Organon", "Added " + addedTags + " tag(s) across " + updatedItems + " item(s).");
    return { updatedItems, addedTags, skippedReadOnly };
  }

  async function openZoteroUri(uri) {
    const safe = zCore ? zCore.sanitizeHref(uri) : "";
    if (!safe) return false;
    if (/^zotero:\/\//i.test(safe)) {
      try {
        if (Zotero.URI && typeof Zotero.URI.handleURI === "function") {
          await Zotero.URI.handleURI(Services.io.newURI(safe));
          return true;
        }
      } catch (_) {}
      const m = /^zotero:\/\/(open-pdf|select)\/(library|groups\/(\d+))\/items\/([A-Za-z0-9]{8})(?:\?([^#\s]+))?/i.exec(safe);
      if (m) {
        const mode = m[1].toLowerCase();
        const gid = m[3] ? Number(m[3]) : 0;
        const libID = gid && Zotero.Groups ? Zotero.Groups.getLibraryIDFromGroupID(gid) : Zotero.Libraries.userLibraryID;
        const key = m[4].toUpperCase();
        const target = await Zotero.Items.getByLibraryAndKeyAsync(libID, key);
        if (target) {
          if (mode === "open-pdf" && Zotero.Reader && typeof Zotero.Reader.open === "function") {
            const params = new URLSearchParams(m[5] || "");
            const pageRaw = params.get("page") || "";
            const pageNum = parseInt(pageRaw, 10);
            const ann = params.get("annotation") || undefined;
            const navOpts = {};
            if (ann) navOpts.annotationKey = ann;
            else if (Number.isFinite(pageNum) && pageNum > 0) navOpts.pageIndex = pageNum - 1;
            if (pageRaw) navOpts.pageLabel = pageRaw;
            const r = await Zotero.Reader.open(target.id, undefined, { openInWindow: false, ...navOpts });
            if (r && typeof r.navigate === "function" && (navOpts.annotationKey || navOpts.pageIndex !== undefined)) {
              try {
                if (r._initPromise) await r._initPromise;
                r.navigate(navOpts.annotationKey ? { annotationKey: navOpts.annotationKey } : { pageIndex: navOpts.pageIndex });
              } catch (_) {}
            }
            return true;
          }
          const pane = Zotero.getActiveZoteroPane();
          if (pane && typeof pane.selectItem === "function") {
            pane.selectItem(target.id);
            return true;
          }
        }
      }
      return false;
    }
    try {
      Zotero.launchURL(safe);
      return true;
    } catch (_) {
      return false;
    }
  }

  // ── Window Launching & Command Center Bridge ─────────────────────────────

  function openWindow(initOpts) {
    const opts = initOpts && typeof initOpts === "object" ? initOpts : {};
    if (_workbenchWin && !isDeadWin(_workbenchWin)) {
      _workbenchWin.focus();
      if (_workbenchWin.AtelierOrganonUI && typeof _workbenchWin.AtelierOrganonUI.applyLaunchRequest === "function") {
        _workbenchWin.AtelierOrganonUI.applyLaunchRequest(opts);
      }
      return _workbenchWin;
    }
    const existing = Services.wm.getMostRecentWindow("zao-organon-window");
    if (existing && !isDeadWin(existing)) {
      _workbenchWin = existing;
      existing.focus();
      if (existing.AtelierOrganonUI && typeof existing.AtelierOrganonUI.applyLaunchRequest === "function") {
        existing.AtelierOrganonUI.applyLaunchRequest(opts);
      }
      return existing;
    }
    const mainWin = Zotero.getMainWindow();
    _workbenchWin = mainWin.openDialog(
      "chrome://atelier-organon/content/organon-window.xhtml",
      "zao-organon-window",
      "chrome,dialog=no,resizable=yes,centerscreen,width=1080,height=740",
      opts
    );
    return _workbenchWin;
  }

  function openCommandCenterOrWorkbench(parentWin) {
    const ccFn = Zotero.TaxonomyTriage && Zotero.TaxonomyTriage.api && Zotero.TaxonomyTriage.api.openCommandCenterWindow;
    if (typeof ccFn === "function") {
      try {
        ccFn({ parentWin: parentWin || Zotero.getMainWindow(), tab: "objectives" });
        return "command-center";
      } catch (_) {}
    }
    openWindow({ tab: "workbench" });
    return "workbench";
  }

  function openPreferencesPane() {
    const targetPane = _prefPaneID || "zotero-atelier-organon-prefpane";
    try {
      if (Zotero.Utilities && Zotero.Utilities.Internal && typeof Zotero.Utilities.Internal.openPreferences === "function") {
        Zotero.Utilities.Internal.openPreferences(targetPane);
        return true;
      }
      const mainWin = Zotero.getMainWindow();
      if (mainWin && mainWin.ZoteroPane && typeof mainWin.ZoteroPane.openPreferences === "function") {
        mainWin.ZoteroPane.openPreferences(targetPane);
        return true;
      }
      if (mainWin && mainWin.Zotero_Preferences && typeof mainWin.Zotero_Preferences.open === "function") {
        mainWin.Zotero_Preferences.open(targetPane);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function getSelectedRegularItems() {
    try {
      const pane = Zotero.getActiveZoteroPane();
      if (!pane || typeof pane.getSelectedItems !== "function") return [];
      return (pane.getSelectedItems() || []).filter((it) => it && !it.deleted);
    } catch (_) {
      return [];
    }
  }

  function getSelectedCollection() {
    try {
      const pane = Zotero.getActiveZoteroPane();
      if (!pane) return null;
      if (typeof pane.getSelectedCollections === "function") {
        return pane.getSelectedCollections()?.[0] || null;
      }
      return typeof pane.getSelectedCollection === "function" ? pane.getSelectedCollection() : null;
    } catch (_) {
      return null;
    }
  }

  // ── Menus, PDF Reader Selection Menu & Item Pane Section ─────────────────

  let _menusConsolidated = false;
  let _unsubSuiteRegistry = null;

  function isMenuConsolidated() {
    try {
      return Boolean(
        Zotero.ResearcherSuiteRegistry &&
        typeof Zotero.ResearcherSuiteRegistry.isMenuConsolidated === "function" &&
        Zotero.ResearcherSuiteRegistry.isMenuConsolidated()
      );
    } catch (_) {
      return false;
    }
  }

  function unregisterMenusViaManager() {
    while (_registeredMenuIds.length) {
      const id = _registeredMenuIds.pop();
      try {
        if (Zotero.MenuManager && typeof Zotero.MenuManager.unregisterMenu === "function") {
          Zotero.MenuManager.unregisterMenu(id);
        }
      } catch (_) {}
    }
    _usingMenuManager = false;
  }

  function registerMenusViaManager() {
    if (!Zotero.MenuManager || typeof Zotero.MenuManager.registerMenu !== "function") {
      return false;
    }
    try {
      const iconUrl = (typeof rootURI === "string" ? rootURI : "") + "content/icons/icon.svg";
      const pid = typeof addonID === "string" ? addonID : PLUGIN_ID;
      const toolsMenuId = Zotero.MenuManager.registerMenu({
        menuID: "zao-tools-menu",
        pluginID: pid,
        target: "main/menubar/tools",
        menus: [
          { menuType: "menuitem", l10nID: "atelier-organon-tools-open", icon: iconUrl, onCommand: () => openWindow({ tab: "workbench" }) },
        ],
      });
      if (toolsMenuId) _registeredMenuIds.push(toolsMenuId);

      if (!isMenuConsolidated()) {
        const itemMenuId = Zotero.MenuManager.registerMenu({
          menuID: "zao-item-menu",
          pluginID: pid,
          target: "main/library/item",
          menus: [
            { menuType: "menuitem", l10nID: "atelier-organon-item-open", icon: iconUrl, onCommand: () => openWindow({ tab: "workbench", syncSelection: true }) },
            { menuType: "menuitem", l10nID: "atelier-organon-item-explain", icon: iconUrl, onCommand: () => openWindow({ tab: "workbench", syncSelection: true, blueprintCmd: "/explain-paper", autoRun: true }) },
            { menuType: "menuitem", l10nID: "atelier-organon-item-compare", icon: iconUrl, onCommand: () => openWindow({ tab: "workbench", syncSelection: true, blueprintCmd: "/compare-selected", autoRun: true }) },
          ],
        });
        if (itemMenuId) _registeredMenuIds.push(itemMenuId);

        const colMenuId = Zotero.MenuManager.registerMenu({
          menuID: "zao-collection-menu",
          pluginID: pid,
          target: "main/library/collection",
          menus: [
            {
              menuType: "menuitem",
              l10nID: "atelier-organon-collection-open",
              icon: iconUrl,
              onCommand: () => {
                const col = getSelectedCollection();
                openWindow({ tab: "workbench", collectionID: col ? col.id : null, collectionName: col ? col.name : "" });
              },
            },
          ],
        });
        if (colMenuId) _registeredMenuIds.push(colMenuId);
        if (!itemMenuId || !colMenuId) {
          unregisterMenusViaManager();
          return false;
        }
      }

      if (!toolsMenuId) {
        unregisterMenusViaManager();
        return false;
      }
      _usingMenuManager = true;
      return true;
    } catch (_) {
      unregisterMenusViaManager();
      return false;
    }
  }

  function registerMenusOnWindow(win) {
    if (!win || !win.document || _usingMenuManager) return;
    const doc = win.document;
    const addXulMenu = (parentId, id, label, onCmd) => {
      const parent = doc.getElementById(parentId);
      if (!parent || doc.getElementById(id)) return;
      const mi = doc.createXULElement("menuitem");
      mi.id = id;
      mi.className = MENU_CLASS;
      mi.setAttribute("label", label);
      mi.addEventListener("command", onCmd);
      parent.appendChild(mi);
      _registeredMenus.push({ doc, el: mi });
    };

    addXulMenu("menu_ToolsPopup", "zao-tools-open", "Atelier Organon: Open AI Workbench…", () => openWindow({ tab: "workbench" }));
    if (_menusConsolidated || isMenuConsolidated()) return;
    addXulMenu("zotero-itemmenu", "zao-item-open", "Atelier Organon: Ask About Selected Item(s)…", () => openWindow({ tab: "workbench", syncSelection: true }));
    addXulMenu("zotero-itemmenu", "zao-item-explain", "Atelier Organon: Explain Paper (/explain-paper)", () => openWindow({ tab: "workbench", syncSelection: true, blueprintCmd: "/explain-paper", autoRun: true }));
    addXulMenu("zotero-itemmenu", "zao-item-compare", "Atelier Organon: Compare Selected Papers (/compare-selected)", () => openWindow({ tab: "workbench", syncSelection: true, blueprintCmd: "/compare-selected", autoRun: true }));
    addXulMenu("zotero-collectionmenu", "zao-col-open", "Atelier Organon: Open Workbench on Collection…", () => {
      const col = getSelectedCollection();
      openWindow({ tab: "workbench", collectionID: col ? col.id : null, collectionName: col ? col.name : "" });
    });
  }

  function registerReaderMenu() {
    if (!Zotero.Reader || typeof Zotero.Reader.registerEventListener !== "function") return;
    _readerMenuHandler = (event) => {
      try {
        const { reader, params, append } = event || {};
        const selected = params && typeof params.text === "string" ? params.text.trim() : "";
        if (!selected || !append) return;
        append({
          label: "Atelier Organon: Explain Selected Passage…",
          onCommand: async () => {
            let parentItem = null;
            try {
              const att = await Zotero.Items.getAsync(reader.itemID);
              if (att && att.parentID) parentItem = await Zotero.Items.getAsync(att.parentID);
            } catch (_) {}
            openWindow({
              tab: "workbench",
              itemIDs: parentItem ? [parentItem.id] : [],
              selectionText: selected,
              prompt: "Explain this selected passage in plain scholarly prose, noting key terms, assumptions, and how it connects to the paper's broader argument.",
            });
          },
        });
      } catch (_) {}
    };
    Zotero.Reader.registerEventListener("createViewContextMenu", _readerMenuHandler, addonID || PLUGIN_ID);
  }

  const _paneOrganonState = {
    itemID: null,
    isDemo: false,
    busy: false,
    runToken: 0,
    prompt: "",
    blueprintCmd: "",
    replyText: "",
    planText: "",
    providerId: "",
    model: "",
    metaLabel: "",
    isError: false,
  };

  function copyPlainTextZao(text) {
    const val = String(text || "");
    if (!val) return false;
    try {
      if (Zotero.Utilities?.Internal?.copyTextToClipboard) {
        Zotero.Utilities.Internal.copyTextToClipboard(val);
        return true;
      }
    } catch (_) {}
    try {
      const ch = Components.classes["@mozilla.org/widget/clipboardhelper;1"].getService(Components.interfaces.nsIClipboardHelper);
      ch.copyString(val);
      return true;
    } catch (_) {}
    return false;
  }

  function ensureItemPaneStyle(doc) {
    if (!doc) return;
    const existing = doc.getElementById("zao-pane-style");
    if (existing && (typeof existing.getAttribute === "function" ? existing.getAttribute("data-aa-rev") === "5" : existing._aaRev === "5")) return;
    const style = existing || doc.createElementNS(XHTML_NS, "style");
    style.id = "zao-pane-style";
    style._aaRev = "5";
    if (typeof style.setAttribute === "function") style.setAttribute("data-aa-rev", "5");
    style.textContent = [
      ".zotero-view-item-main { min-width:0; }",
      'item-pane-custom-section[data-pane="' + PANE_SECTION_ID + '"], collapsible-section[data-pane="' + PANE_SECTION_ID + '"], collapsible-section[data-pane="' + PANE_SECTION_ID + '"] > .body, .zao-pane-body { min-width:0; max-width:100%; width:100%; box-sizing:border-box; }',
      ".zao-pane { display:flex; flex-direction:column; gap:6px; padding:3px 2px 6px; font-size:11.5px; width:100%; max-width:100%; min-width:0; box-sizing:border-box; overflow-x:clip; overflow-y:visible; contain:inline-size; }",
      ".zao-pane-head { position:relative; display:flex; align-items:flex-start; justify-content:space-between; gap:6px; padding:6px 7px; border-radius:8px; border:1px solid rgba(167,139,250,0.28); border-left:2.5px solid #c084fc; background:linear-gradient(180deg, rgba(15,23,42,0.76) 0%, rgba(9,14,26,0.90) 100%); box-shadow:inset 0 1px 0 rgba(255,255,255,0.045); width:100%; max-width:100%; min-width:0; box-sizing:border-box; overflow:visible; }",
      '.zao-pane[data-theme="light"] .zao-pane-head { border-color:#cbd5e1; border-left:2.5px solid #7e22ce; background:linear-gradient(180deg, #ffffff 0%, #f8fafc 100%); box-shadow:inset 0 1px 0 rgba(255,255,255,0.9); }',
      ".zao-pane-brand { display:flex; align-items:flex-start; gap:7px; min-width:0; flex:1 1 0; width:0; overflow:hidden; }",
      ".zao-pane-logo-col { display:flex; flex-direction:column; align-items:center; gap:2.5px; flex:0 0 48px; }",
      ".zao-pane-micro-pill { appearance:none; box-sizing:border-box; margin:0; display:inline-flex; align-items:center; justify-content:center; width:48px; height:11.5px; padding:0 2px; border-radius:4px; border:1px solid rgba(192,132,252,0.48); background:rgba(139,92,246,0.16); color:#e9d5ff; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:6.4px; font-weight:800; letter-spacing:0.02em; line-height:1; cursor:pointer; white-space:nowrap; }",
      '.zao-pane[data-theme="light"] .zao-pane-micro-pill { border-color:rgba(126,34,206,0.38); background:rgba(147,51,234,0.09); color:#6b21a8; }',
      ".zao-pane-title-row { display:flex; align-items:center; justify-content:space-between; gap:4px; width:100%; min-width:0; }",
      ".zao-pane-dock { display:flex; flex-wrap:wrap; align-items:center; gap:2px; padding:1px 0; min-width:0; }",
      ".zao-pane-dock-btn { appearance:none; box-sizing:border-box; margin:0; display:inline-flex; align-items:center; justify-content:center; width:18px; height:18px; min-width:18px; padding:0; border-radius:4.5px; border:1px solid rgba(148,163,184,0.22); background:rgba(15,23,42,0.48); cursor:pointer; flex:0 0 18px; }",
      '.zao-pane[data-theme="light"] .zao-pane-dock-btn { background:#ffffff; border-color:#cbd5e1; }',
      ".zao-pane-dock-btn:hover { border-color:currentColor; }",
      ".zao-pane-right { display:inline-flex; align-items:center; gap:2px; flex:0 0 auto; }",
      ".zao-pane-doc-btn { appearance:none; box-sizing:border-box; margin:0; display:inline-flex; align-items:center; justify-content:center; width:18px; height:18px; min-width:18px; padding:0; border-radius:5px; border:1px solid rgba(16,185,129,0.48); background:rgba(16,185,129,0.14); color:#059669; flex:0 0 18px; cursor:pointer; }",
      ".zao-pane-doc-btn:hover { background:rgba(16,185,129,0.26); border-color:rgba(16,185,129,0.82); }",
      ".zao-pane-help-btn { appearance:none; box-sizing:border-box; margin:0; display:inline-flex; align-items:center; justify-content:center; width:18px; height:18px; min-width:18px; padding:0; border-radius:5px; border:1px solid rgba(124,58,237,0.45); background:rgba(124,58,237,0.12); color:#6d28d9; flex:0 0 18px; cursor:pointer; }",
      ".zao-pane-help-btn:hover { background:rgba(124,58,237,0.24); border-color:rgba(139,92,246,0.82); }",
      '.zao-pane[data-theme="dark"] .zao-pane-doc-btn { color:#34d399; }',
      '.zao-pane[data-theme="dark"] .zao-pane-help-btn { color:#c4b5fd; }',
      ".zao-pane-aa-btn { appearance:none; box-sizing:border-box; margin:0; display:inline-flex; align-items:center; justify-content:center; width:19px; height:19px; min-width:19px; padding:0; border-radius:5px; border:1px solid rgba(124,58,237,0.42); background:rgba(124,58,237,0.12); flex:0 0 19px; cursor:pointer; }",
      ".zao-pane-aa-btn:hover { background:rgba(124,58,237,0.22); border-color:rgba(139,92,246,0.72); }",
      ".zao-pane-aa-btn img { display:block; width:13px; height:13px; }",
      '.zao-pane[data-theme="light"] .zao-pane-aa-btn { border-color:rgba(109,40,217,0.32); background:rgba(124,58,237,0.08); }',
      ".zao-pane-logo { width:48px; height:30px; flex:0 0 30px; display:block; border-radius:6.5px; }",
      ".zao-pane-titles { display:flex; flex-direction:column; gap:2px; min-width:0; flex:1 1 0; width:0; overflow:hidden; }",
      ".zao-pane-title { font-size:10.4px; font-weight:800; letter-spacing:0.055em; text-transform:uppercase; color:#c4b5fd; line-height:1.2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }",
      '.zao-pane[data-theme="light"] .zao-pane-title { color:#6d28d9; }',
      ".zao-pane-sub { font-size:10.2px; opacity:0.78; line-height:1.35; padding-bottom:1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }",
      ".zao-pane-pills { display:flex; flex-wrap:wrap; align-items:center; gap:4px; padding:5px 6px; border-radius:7px; border:1px solid rgba(167,139,250,0.22); background:rgba(9,14,26,0.56); min-width:0; }",
      '.zao-pane[data-theme="light"] .zao-pane-pills { border-color:#cbd5e1; background:#f8fafc; }',
      ".zao-pane-pill { display:inline-flex; align-items:center; gap:4px; padding:1.5px 6.5px; border-radius:4.5px; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:9.5px; font-weight:750; font-variant-numeric:tabular-nums; border:1px solid rgba(148,163,184,0.26); background:rgba(15,23,42,0.55); max-width:100%; cursor:default; }",
      '.zao-pane[data-theme="light"] .zao-pane-pill { background:#ffffff; border-color:#cbd5e1; }',
      ".zao-pane-pill.is-ok { border-color:rgba(16,185,129,0.45); background:rgba(16,185,129,0.13); color:#059669; }",
      ".zao-pane-pill.is-route { border-color:rgba(167,139,250,0.52); background:rgba(139,92,246,0.15); color:#5b21b6; }",
      ".zao-pane-pill.is-miss { border-color:rgba(148,163,184,0.28); background:rgba(148,163,184,0.08); opacity:0.75; }",
      ".zao-pane-acts { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:4px; min-width:0; }",
      ".zao-pane-btn { appearance:none; box-sizing:border-box; margin:0; width:100%; min-width:0; font-size:10.3px; font-weight:650; padding:3.5px 7px; border-radius:5.5px; border:1px solid rgba(148,163,184,0.32); background:rgba(15,23,42,0.72); color:#f1f5f9; box-shadow:inset 0 1px 0 rgba(255,255,255,0.035); cursor:pointer; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }",
      '.zao-pane[data-theme="light"] .zao-pane-btn { background:linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%); border-color:#cbd5e1; color:#0f172a; box-shadow:0 1px 2px rgba(15,23,42,0.06); }',
      '.zao-pane[data-theme="dark"] .zao-pane-btn { background:rgba(15,23,42,0.72); border-color:rgba(148,163,184,0.32); color:#f1f5f9; }',
      ".zao-pane-btn:hover { background:rgba(139,92,246,0.18); border-color:rgba(167,139,250,0.58); }",
      '.zao-pane[data-theme="light"] .zao-pane-btn:hover { background:#f3e8ff; border-color:rgba(126,34,206,0.48); color:#4c1d95; }',
      ".zao-pane-ask { display:flex; gap:5px; align-items:center; width:100%; max-width:100%; min-width:0; box-sizing:border-box; padding:4px 5px; border-radius:7px; border:1px solid rgba(167,139,250,0.24); background:rgba(9,14,26,0.52); }",
      '.zao-pane[data-theme="light"] .zao-pane-ask { border-color:#cbd5e1; background:#f8fafc; }',
      ".zao-pane-input { flex:1 1 auto; width:auto; min-width:0; padding:4px 7px; border-radius:5px; border:1px solid rgba(148,163,184,0.28); background:rgba(15,23,42,0.65); color:inherit; font-size:11px; box-sizing:border-box; }",
      '.zao-pane[data-theme="light"] .zao-pane-input { background:#ffffff; border-color:#cbd5e1; color:#0f172a; }',
      ".zao-pane-ask .zao-pane-btn { width:auto; flex:0 0 auto; padding:4px 10px; border-color:rgba(167,139,250,0.48); background:rgba(139,92,246,0.18); }",
      '.zao-pane[data-theme="light"] .zao-pane-ask .zao-pane-btn { border-color:rgba(126,34,206,0.42); background:rgba(147,51,234,0.10); color:#5b21b6; }',
      ".zao-pane-route-bar { display:flex; align-items:center; justify-content:space-between; gap:4px; padding:4px 5.5px; border-radius:7px; border:1px solid rgba(167,139,250,0.24); background:rgba(9,14,26,0.56); min-width:0; }",
      '.zao-pane[data-theme="light"] .zao-pane-route-bar { border-color:#cbd5e1; background:#f8fafc; }',
      ".zao-pane-tier-sel { appearance:none; min-height:22px; padding:1px 6px; border-radius:5.5px; border:1px solid rgba(167,139,250,0.45); background:rgba(15,23,42,0.75); color:#e9d5ff; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:9.3px; font-weight:750; flex:0 0 auto; max-width:142px; cursor:pointer; }",
      '.zao-pane[data-theme="light"] .zao-pane-tier-sel { background:#ffffff; border-color:#cbd5e1; color:#5b21b6; }',
      ".zao-pane-prov-btn { appearance:none; margin:0; padding:1.5px 6px; border-radius:5px; border:1px solid rgba(148,163,184,0.3); background:rgba(15,23,42,0.55); color:inherit; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:9.2px; font-weight:700; cursor:pointer; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }",
      '.zao-pane[data-theme="light"] .zao-pane-prov-btn { background:#ffffff; border-color:#cbd5e1; color:#0f172a; }',
      ".zao-pane-prov-btn:hover { border-color:#c084fc; }",
      ".zao-pane-btn.is-demo-on { border-color:rgba(52,211,153,0.62); background:rgba(16,185,129,0.2); color:#6ee7b7; }",
      '.zao-pane[data-theme="light"] .zao-pane-btn.is-demo-on { color:#047857; background:rgba(16,185,129,0.14); }',
      ".zao-pane-drawer { display:flex; flex-direction:column; gap:5px; padding:6px 7px; border-radius:7.5px; border:1px solid rgba(167,139,250,0.36); border-left:2.5px solid #c084fc; background:rgba(9,14,26,0.68); min-width:0; }",
      '.zao-pane[data-theme="light"] .zao-pane-drawer { background:#f8fafc; border-color:#cbd5e1; border-left-color:#7e22ce; }',
      ".zao-pane-drawer.is-err { border-color:rgba(248,113,113,0.5); border-left-color:#ef4444; }",
      ".zao-pane-drawer-head { display:flex; align-items:center; justify-content:space-between; gap:5px; min-width:0; }",
      ".zao-pane-drawer-meta { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:8.9px; font-weight:750; color:#c4b5fd; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }",
      '.zao-pane[data-theme="light"] .zao-pane-drawer-meta { color:#6d28d9; }',
      ".zao-pane-drawer-plan { padding:4px 6px; border-radius:5px; border:1px solid rgba(167,139,250,0.24); background:rgba(139,92,246,0.09); font-size:9.8px; line-height:1.35; }",
      ".zao-pane-drawer-plan summary { cursor:pointer; font-weight:700; }",
      ".zao-pane-drawer-body { max-height:210px; overflow-y:auto; font-size:10.5px; line-height:1.42; white-space:pre-wrap; overflow-wrap:anywhere; padding:2px 1px; }",
      ".zao-pane-drawer-foot { display:flex; flex-wrap:wrap; align-items:center; gap:3.5px; padding-top:3px; border-top:1px solid rgba(148,163,184,0.18); }",
      ".zao-pane-mini-btn { appearance:none; box-sizing:border-box; margin:0; padding:2px 6px; border-radius:4.5px; border:1px solid rgba(148,163,184,0.3); background:rgba(15,23,42,0.65); color:inherit; font-size:9.4px; font-weight:650; cursor:pointer; white-space:nowrap; }",
      '.zao-pane[data-theme="light"] .zao-pane-mini-btn { background:#ffffff; border-color:#cbd5e1; color:#0f172a; }',
      ".zao-pane-mini-btn:hover { border-color:#c084fc; background:rgba(139,92,246,0.16); }",
      ".zao-pane-muted { font-size:10.8px; opacity:0.78; line-height:1.35; overflow-wrap:anywhere; }",
      '.zao-pane[data-theme="dark"] .zao-pane-pill.is-ok { color:#34d399; }',
      '.zao-pane[data-theme="dark"] .zao-pane-pill.is-route { color:#c4b5fd; }',
    ].join("\n");
    if (!existing) (doc.head || doc.documentElement).appendChild(style);
  }

  function formatItemByline(norm) {
    if (!norm) return "";
    const parts = [];
    if (norm.creators) {
      const list = norm.creators.split(",").map((s) => s.trim()).filter(Boolean);
      parts.push(list.length > 2 ? list[0] + " et al." : list.join(" & "));
    }
    if (norm.year) parts.push(norm.year);
    return parts.join(" · ");
  }

  function registerItemPaneSection() {
    if (!Zotero.ItemPaneManager || typeof Zotero.ItemPaneManager.registerSection !== "function") return;
    try { ((typeof AporiaPipelineGuideZotero !== "undefined" && AporiaPipelineGuideZotero) || Zotero.AporiaPipelineGuideZotero)?.seedCalmItemPaneDefault?.(Zotero, addonID || PLUGIN_ID, PANE_SECTION_ID, false); } catch (_) {}
    _paneRegisteredID = Zotero.ItemPaneManager.registerSection({
      paneID: PANE_SECTION_ID,
      pluginID: addonID || PLUGIN_ID,
      header: { l10nID: "atelier-organon-pane-header", icon: rootURI + "content/icons/organon-sidenav.svg" },
      sidenav: { l10nID: "atelier-organon-pane-sidenav", icon: rootURI + "content/icons/organon-sidenav.svg" },
      bodyXHTML: '<div xmlns="' + XHTML_NS + '" class="zao-pane-body" id="zao-pane-content"></div>',
      onInit({ doc }) {
        ensureItemPaneStyle(doc);
      },
      onItemChange({ item, setEnabled, setSectionSummary }) {
        const eligible = Boolean(item && !item.deleted && item.isRegularItem && item.isRegularItem());
        if (typeof setEnabled === "function") setEnabled(eligible);
        if (eligible && typeof setSectionSummary === "function") {
          const settings = getRoutingSettings();
          const label = settings.tierMode === "auto" ? "Auto" : (oCore ? oCore.getProviderPreset(settings.defaultProvider).shortLabel : "Ready");
          setSectionSummary(label);
        }
        return eligible;
      },
      onRender: function renderOrganonPaneSection({ doc, body, item }) {
        const targetDoc = doc || body.ownerDocument;
        ensureItemPaneStyle(targetDoc);
        const winForWatch = targetDoc.defaultView || Zotero.getMainWindow();
        body._zaoLiveCtx = { doc: targetDoc, body, item };
        if (!body._zaoThemeWatchBound && winForWatch && targetDoc.documentElement) {
          body._zaoThemeWatchBound = true;
          const rerenderOnTheme = () => {
            const ctx = body._zaoLiveCtx;
            if (!ctx || !ctx.item || ctx.item.deleted || !body.isConnected) return;
            renderOrganonPaneSection(ctx);
          };
          const pgZotWatch = (typeof AporiaPipelineGuideZotero !== "undefined" && AporiaPipelineGuideZotero) || Zotero.AporiaPipelineGuideZotero || null;
          if (pgZotWatch && typeof pgZotWatch.bindZoteroThemeWatcher === "function") {
            pgZotWatch.bindZoteroThemeWatcher(targetDoc, rerenderOnTheme, body, { persistent: true });
          } else {
            try {
              if (typeof winForWatch.MutationObserver === "function") {
                const mo = new winForWatch.MutationObserver(rerenderOnTheme);
                mo.observe(targetDoc.documentElement, { attributes: true, attributeFilter: ["data-color-scheme"] });
                winForWatch.addEventListener("unload", () => { try { mo.disconnect(); } catch (_) {} }, { once: true });
              }
              if (typeof winForWatch.matchMedia === "function") {
                const mq = winForWatch.matchMedia("(prefers-color-scheme: dark)");
                if (typeof mq.addEventListener === "function") {
                  mq.addEventListener("change", rerenderOnTheme);
                  winForWatch.addEventListener("unload", () => { try { mq.removeEventListener("change", rerenderOnTheme); } catch (_) {} }, { once: true });
                }
              }
            } catch (_) {}
          }
        }
        const host = body.querySelector("#zao-pane-content") || body;
        while (host.firstChild) host.removeChild(host.firstChild);
        const mk = (tag, cls, text) => {
          const el = targetDoc.createElementNS(XHTML_NS, tag);
          if (cls) el.className = cls;
          if (text != null) el.textContent = String(text);
          return el;
        };
        if (!item || !item.isRegularItem || !item.isRegularItem()) {
          host.appendChild(mk("div", "zao-pane-muted", "Select a scholarly item to ground Atelier Organon queries, blueprints, and page-linked synthesis."));
          return;
        }
        if (_paneOrganonState.itemID !== item.id && !_paneOrganonState.busy) {
          _paneOrganonState.itemID = item.id;
          _paneOrganonState.replyText = "";
          _paneOrganonState.planText = "";
          _paneOrganonState.metaLabel = "";
          _paneOrganonState.isError = false;
        }
        const norm = normalizeZoteroItem(item, Zotero);
        const settings = getRoutingSettings();
        const suiteCtx = getPassiveSuiteContext();
        const provShort = oCore ? oCore.getProviderPreset(settings.defaultProvider).shortLabel : settings.defaultProvider;
        const approxBaseChars =
          String(norm.title || "").length +
          String(norm.abstractNote || "").length +
          (norm.hasPdf ? 14000 : 0) +
          (Number(norm.annotationCount || 0) * 220) +
          (Number(norm.noteCount || 0) * 600) +
          String(suiteCtx.objectivesText || "").length;
        const approxTokens = oCore && typeof oCore.estimateTokens === "function"
          ? oCore.estimateTokens("x".repeat(Math.min(48000, approxBaseChars)))
          : Math.max(80, Math.round(Math.min(48000, approxBaseChars) / 4));
        const tokDisplay = approxTokens >= 1000 ? `~${(approxTokens / 1000).toFixed(1)}k tok` : `~${approxTokens} tok`;

        const wrap = mk("div", "zao-pane");

        // Header matching suite Bento + 24×24 clickable Aporia Atelier seal (inline SVG — immune to JAR hot-swap cache)
        const SVG_NS = "http://www.w3.org/2000/svg";
        const mkSvgEl = (tag, attrs) => {
          const el = targetDoc.createElementNS(SVG_NS, tag);
          for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
          return el;
        };
        const win = targetDoc.defaultView || Zotero.getMainWindow();
        const pgZot = (typeof AporiaPipelineGuideZotero !== "undefined" && AporiaPipelineGuideZotero) || Zotero.AporiaPipelineGuideZotero || null;
        const isDark = pgZot && typeof pgZot.detectTheme === "function"
          ? pgZot.detectTheme(targetDoc) === "dark"
          : Boolean(
              targetDoc.documentElement?.getAttribute("data-color-scheme") === "dark" ||
              win?.matchMedia?.("(prefers-color-scheme: dark)")?.matches
            );
        wrap.setAttribute("data-theme", isDark ? "dark" : "light");
        const head = mk("div", "zao-pane-head");
        const brand = mk("div", "zao-pane-brand");
        const logoCol = mk("div", "zao-pane-logo-col");
        const logoSvg = mkSvgEl("svg", { viewBox: "0 0 48 30", width: 48, height: 30, class: "zao-pane-logo", "aria-hidden": "true" });
        logoSvg.appendChild(mkSvgEl("rect", { x: 0.75, y: 0.75, width: 46.5, height: 28.5, rx: 6.5, fill: isDark ? "#0b101b" : "#f8fafc", stroke: isDark ? "#3b2363" : "#cbd5e1", "stroke-width": 1.15 }));
        logoSvg.appendChild(mkSvgEl("rect", { x: 3.5, y: 3.5, width: 18.5, height: 23, rx: 4.5, fill: isDark ? "#7c3aed" : "#9333ea" }));
        logoSvg.appendChild(mkSvgEl("circle", { cx: 12.75, cy: 15, r: 6.2, fill: "rgba(255,255,255,0.14)", stroke: "#ffffff", "stroke-width": 1.35 }));
        logoSvg.appendChild(mkSvgEl("path", { d: "M15.4 12.3L13.7 16.0L10.1 17.7L11.8 14.0Z", fill: "#ffffff" }));
        logoSvg.appendChild(mkSvgEl("rect", { x: 25, y: 4.5, width: 19, height: 6.8, rx: 2.3, fill: isDark ? "#111827" : "#ffffff", stroke: "#c084fc", "stroke-opacity": 0.58 }));
        logoSvg.appendChild(mkSvgEl("rect", { x: 27.5, y: 7, width: 10.5, height: 1.8, rx: 0.9, fill: "#c084fc" }));
        logoSvg.appendChild(mkSvgEl("circle", { cx: 41, cy: 7.9, r: 1.3, fill: "#e879f9" }));
        logoSvg.appendChild(mkSvgEl("rect", { x: 25, y: 13.3, width: 19, height: 12.2, rx: 2.5, fill: isDark ? "#111827" : "#ffffff", stroke: isDark ? "#334155" : "#cbd5e1" }));
        logoSvg.appendChild(mkSvgEl("rect", { x: 27.5, y: 16.1, width: 13.5, height: 1.9, rx: 0.95, fill: isDark ? "#a78bfa" : "#7e22ce" }));
        logoSvg.appendChild(mkSvgEl("rect", { x: 27.5, y: 20.1, width: 9.5, height: 1.8, rx: 0.9, fill: isDark ? "#64748b" : "#94a3b8" }));
        logoCol.appendChild(logoSvg);
        const microPill = mk("button", "zao-pane-micro-pill", "L5 ORGANON");
        microPill.setAttribute("type", "button");
        microPill.setAttribute("title", "L5 · Atelier Organon — Click to open Multi-Model AI Workbench");
        microPill.addEventListener("click", () => openWindow({ tab: "workbench" }));
        logoCol.appendChild(microPill);
        brand.appendChild(logoCol);

        const titles = mk("div", "zao-pane-titles");
        const titleRow = mk("div", "zao-pane-title-row");
        titleRow.appendChild(mk("div", "zao-pane-title", "Atelier Organon"));

        const rightCluster = mk("div", "zao-pane-right");
        const mkSvgIcon = (kind) => {
          const svg = targetDoc.createElementNS(SVG_NS, "svg");
          svg.setAttribute("width", "12");
          svg.setAttribute("height", "12");
          svg.setAttribute("aria-hidden", "true");
          if (kind === "doctor") {
            svg.setAttribute("viewBox", "0 0 24 24");
            svg.setAttribute("fill", "none");
            svg.setAttribute("stroke", "currentColor");
            svg.setAttribute("stroke-width", "2.15");
            svg.setAttribute("stroke-linecap", "round");
            svg.setAttribute("stroke-linejoin", "round");
            const p1 = targetDoc.createElementNS(SVG_NS, "path");
            p1.setAttribute("d", "M3.5 3.5h2.5 M12 3.5h2.5 M4.8 3.5v4.7a4.2 4.2 0 0 0 8.4 0V3.5");
            const p2 = targetDoc.createElementNS(SVG_NS, "path");
            p2.setAttribute("d", "M9 12.4v3.1a4.8 4.8 0 0 0 9.6 0v-2.7");
            const c = targetDoc.createElementNS(SVG_NS, "circle");
            c.setAttribute("cx", "18.6");
            c.setAttribute("cy", "10.2");
            c.setAttribute("r", "2.3");
            svg.appendChild(p1);
            svg.appendChild(p2);
            svg.appendChild(c);
          } else {
            svg.setAttribute("viewBox", "0 0 16 16");
            const txt = targetDoc.createElementNS(SVG_NS, "text");
            txt.setAttribute("x", "8");
            txt.setAttribute("y", "12.5");
            txt.setAttribute("text-anchor", "middle");
            txt.setAttribute("font-family", "Inter, system-ui, -apple-system, sans-serif");
            txt.setAttribute("font-size", "13");
            txt.setAttribute("font-weight", "900");
            txt.setAttribute("fill", "currentColor");
            txt.textContent = "?";
            svg.appendChild(txt);
          }
          return svg;
        };

        const docBtn = mk("button", "zao-pane-doc-btn");
        docBtn.setAttribute("type", "button");
        docBtn.setAttribute("title", "Organon Suite Doctor (F4) — Troubleshoot Atelier Organon or report a privacy-scrubbed GitHub issue");
        docBtn.setAttribute("aria-label", "Organon Suite Doctor");
        docBtn.appendChild(mkSvgIcon("doctor"));
        docBtn.addEventListener("click", () => {
          if (typeof AporiaPipelineGuideZotero !== "undefined" && typeof AporiaPipelineGuideZotero.openSuiteDoctorDialog === "function") {
            AporiaPipelineGuideZotero.openSuiteDoctorDialog(targetDoc, {
              cssUri: (typeof rootURI === "string" ? rootURI : "chrome://atelier-organon/content/") + "content/pipeline-guide-zotero.css",
              stageId: "l5-ai",
              sourcePluginId: "zotero-atelier-organon@asstrole",
              sourcePluginName: "Atelier Organon (Zotero)",
            });
          } else {
            openWindow({ tab: "workbench", openDoctor: true, stageId: "l5-ai", sourcePluginId: "zotero-atelier-organon@asstrole", sourcePluginName: "Atelier Organon (Zotero)" });
          }
        });
        rightCluster.appendChild(docBtn);

        const helpBtn = mk("button", "zao-pane-help-btn");
        helpBtn.setAttribute("type", "button");
        helpBtn.setAttribute("title", "Open 60-Second Atelier Organon & Blueprint Studio Guide");
        helpBtn.setAttribute("aria-label", "Atelier Organon Quick Guide");
        helpBtn.appendChild(mkSvgIcon("help"));
        helpBtn.addEventListener("click", () => {
          if (typeof AporiaPipelineGuideZotero !== "undefined" && typeof AporiaPipelineGuideZotero.openStudioGuideDialog === "function") {
            AporiaPipelineGuideZotero.openStudioGuideDialog(targetDoc, "atelier-organon", {
              cssUri: (typeof rootURI === "string" ? rootURI : "chrome://atelier-organon/content/") + "content/pipeline-guide-zotero.css",
              actions: [
                {
                  label: "↗ Open AI Workbench",
                  accent: true,
                  closeOnClick: true,
                  onClick: () => openWindow({ tab: "workbench", itemIDs: [item.id] }),
                },
              ],
            });
          } else {
            openWindow({ tab: "workbench", showGuide: true });
          }
        });
        rightCluster.appendChild(helpBtn);

        const unifiedOrganonOrbTip =
          (pgZot && pgZot.ZOTERO_UNIFIED_ORB_TIP) ||
          "Aporia Atelier — Click for Suite Cockpit & Plugins · Right-click for Organon Suite Doctor";
        const aaBtn = mk("button", "zao-pane-aa-btn");
        aaBtn.setAttribute("type", "button");
        aaBtn.setAttribute("title", unifiedOrganonOrbTip);
        aaBtn.setAttribute("aria-label", unifiedOrganonOrbTip);
        const onOrb = (ev) => {
          if (ev && ev.defaultPrevented) return;
          const pg = (win && win.AporiaPipelineGuideZotero) || pgZot || Zotero.AporiaPipelineGuideZotero;
          if (pg && pg.handleZoteroAporiaOrbActivation) return pg.handleZoteroAporiaOrbActivation(win, targetDoc, aaBtn, ev);
          openCommandCenterOrWorkbench(win);
        };
        aaBtn.addEventListener("click", onOrb);
        aaBtn.addEventListener("contextmenu", onOrb);
        const aaSvg = mkSvgEl("svg", { viewBox: "0 0 28 28", width: 13, height: 13, "aria-hidden": "true" });
        aaSvg.appendChild(mkSvgEl("path", { d: "M 19.8 4.2 A 11.4 11.4 0 1 0 23.8 8.2", fill: "none", stroke: isDark ? "#818cf8" : "#4f46e5", "stroke-width": 1.9, "stroke-linecap": "round" }));
        aaSvg.appendChild(mkSvgEl("circle", { cx: 22.3, cy: 5.7, r: 1.6, fill: isDark ? "#c4b5fd" : "#7c3aed" }));
        aaSvg.appendChild(mkSvgEl("path", { d: "M 8.6 20.4 L 14 7.0 L 19.4 20.4", fill: "none", stroke: isDark ? "#a78bfa" : "#6d28d9", "stroke-width": 2.05, "stroke-linecap": "round", "stroke-linejoin": "round" }));
        aaSvg.appendChild(mkSvgEl("line", { x1: 10.6, y1: 15.8, x2: 17.4, y2: 15.8, stroke: "#7c3aed", "stroke-width": 1.5, "stroke-linecap": "round" }));
        aaSvg.appendChild(mkSvgEl("circle", { cx: 14, cy: 15.8, r: 1.75, fill: "#7c3aed", stroke: "#ddd6fe", "stroke-width": 0.9 }));
        aaBtn.appendChild(aaSvg);
        rightCluster.appendChild(aaBtn);
        titleRow.appendChild(rightCluster);
        titles.appendChild(titleRow);

        const dockDefs = [
          {
            ok: Boolean(Zotero.LibrarySentinel),
            color: isDark ? "#34d399" : "#047857",
            tip: "L0 · Library Sentinel — Open 5-Tab Hygiene & Citation Chaser",
            path: "M12 2.8L19 5.8v5.8c0 4.6-3.1 7.9-7 9.4-3.9-1.5-7-4.8-7-9.4V5.8L12 2.8z M9.2 12.2l2 2 3.8-4",
            run: () => {
              const api = Zotero.LibrarySentinel && (Zotero.LibrarySentinel.api || Zotero.LibrarySentinel);
              if (api && typeof api.openWindow === "function") api.openWindow("My Library");
            },
          },
          {
            ok: Boolean(Zotero.TaxonomyNotetaker),
            color: isDark ? "#f59e0b" : "#d97706",
            tip: "L1 · Taxonomy Note-Taker — Open Nested Tag Tree Explorer",
            path: "M12 3l7 7-8.5 8.5H4v-6.5L12 3z M4 21h16",
            run: () => {
              const api = Zotero.TaxonomyNotetaker && (Zotero.TaxonomyNotetaker.api || Zotero.TaxonomyNotetaker);
              if (api && typeof api.openNestedTagTreeWindow === "function") api.openNestedTagTreeWindow({ win });
              else if (api && typeof api.openDigestForCollectionOrLibrary === "function") api.openDigestForCollectionOrLibrary(null, { win });
            },
          },
          {
            ok: Boolean(Zotero.QualitativeStudio),
            color: isDark ? "#e879f9" : "#a21caf",
            tip: "L1.5 · Qualitative Studio — Open CAQDAS, Transcripts & REFI-QDA",
            path: "M9 5H2v7l6.29 6.29c.94.94 2.48.94 3.42 0l3.58-3.58c.94-.94.94-2.48 0-3.42L9 5Z M6 9.01V9 M15 5l6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19",
            run: () => {
              const api = Zotero.QualitativeStudio && (Zotero.QualitativeStudio.openWindow ? Zotero.QualitativeStudio : Zotero.QualitativeStudio.api);
              if (api && typeof api.openWindow === "function") api.openWindow({ parentWin: win });
            },
          },
          {
            ok: Boolean(Zotero.TaxonomyTriage && Zotero.TaxonomyTriage.api && Zotero.TaxonomyTriage.api.openCommandCenterWindow),
            color: isDark ? "#38bdf8" : "#0284c7",
            tip: "Aporia Atelier Command Center",
            path: "M3 3h7v7H3z M14 3h7v7h-7z M14 14h7v7h-7z M3 14h7v7H3z",
            run: () => Zotero.TaxonomyTriage.api.openCommandCenterWindow({ parentWin: win, tab: "objectives" }),
          },
          {
            ok: Boolean(Zotero.TaxonomyConstellation),
            color: isDark ? "#a78bfa" : "#6d28d9",
            tip: "L3 · Taxonomy Constellation — Open Epistemic Graph",
            path: "M12 3l2.2 5.3L19.5 10.5l-5.3 2.2L12 18l-2.2-5.3L4.5 10.5l5.3-2.2z",
            run: () => {
              const api = Zotero.TaxonomyConstellation && (Zotero.TaxonomyConstellation.api || Zotero.TaxonomyConstellation);
              if (api && typeof api.openWindow === "function") api.openWindow({ parentWin: win });
              else if (api && typeof api.openConstellationWindow === "function") api.openConstellationWindow(win);
            },
          },
          {
            ok: Boolean(Zotero.EvidenceLoom),
            color: isDark ? "#fb923c" : "#c2410c",
            tip: "L3.5 · Evidence Loom — Open Manuscript Outliner & R&R Studio",
            path: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z M22 17.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65 M22 12.65l-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65",
            run: () => {
              const api = Zotero.EvidenceLoom && (Zotero.EvidenceLoom.openWindow ? Zotero.EvidenceLoom : Zotero.EvidenceLoom.api);
              if (api && typeof api.openWindow === "function") api.openWindow({ parentWin: win });
            },
          },
          {
            ok: Boolean(Zotero.CitationProvenance),
            color: isDark ? "#fbbf24" : "#b45309",
            tip: "L4 · Citation Provenance — Open Quote & Retraction Auditor",
            path: "M12 2.8L19 5.8v5.8c0 4.6-3.1 7.9-7 9.4-3.9-1.5-7-4.8-7-9.4V5.8L12 2.8z",
            run: () => {
              const api = Zotero.CitationProvenance && (Zotero.CitationProvenance.api || Zotero.CitationProvenance);
              if (api && typeof api.openAuditWindow === "function") api.openAuditWindow({ tab: "findings" });
              else if (api && typeof api.openWindow === "function") api.openWindow();
            },
          },
        ].filter((d) => d.ok);
        let organonDockEl = null;
        if (dockDefs.length) {
          const dock = mk("div", "zao-pane-dock");
          for (const d of dockDefs) {
            const b = mk("button", "zao-pane-dock-btn");
            b.setAttribute("type", "button");
            b.setAttribute("title", d.tip);
            b.style.color = d.color;
            const sv = mkSvgEl("svg", { viewBox: "0 0 24 24", width: 11, height: 11, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" });
            sv.appendChild(mkSvgEl("path", { d: d.path }));
            b.appendChild(sv);
            b.addEventListener("click", () => { try { d.run(); } catch (_) {} });
            dock.appendChild(b);
          }
          organonDockEl = dock;
          titles.appendChild(dock);
        }

        titles.appendChild(mk("div", "zao-pane-sub", formatItemByline(norm) || norm.itemType || "Scholarly item"));
        brand.appendChild(titles);
        head.appendChild(brand);
        if (
          organonDockEl &&
          typeof AporiaPipelineGuideZotero !== "undefined" &&
          typeof AporiaPipelineGuideZotero.attachZoteroPaneFloatingAppsBar === "function"
        ) {
          AporiaPipelineGuideZotero.attachZoteroPaneFloatingAppsBar(targetDoc, {
            headEl: head,
            rightClusterEl: rightCluster,
            dockEl: organonDockEl,
            isDark,
            accentDark: "#c084fc",
            accentLight: "#7e22ce",
          });
        }
        wrap.appendChild(head);

        // Interactive Route & Grounded Context Strip (1:1 parity with Obsidian OrganonView)
        const routeBar = mk("div", "zao-pane-route-bar");
        const curRouteMode = settings.twoPhaseOrchestrate ? "2-phase" : (settings.tierMode || "auto");
        const tierOpts = [
          { value: "auto", label: "⚡ Auto Tier", badge: "AUTO", desc: "Heuristic Fast / Frontier ($0 extra)" },
          { value: "fast", label: "🏃 Fast Tier", badge: "FAST", desc: "Low-latency extraction tier" },
          { value: "frontier", label: "🧠 Frontier", badge: "DEEP", desc: "Deep multi-paper synthesis tier" },
          { value: "active", label: "🎯 Active", badge: "PINNED", desc: "Always use selected provider/model" },
          { value: "2-phase", label: "🔀 2-Phase", badge: "2-STEP", desc: "Frontier plans → Fast executes" },
        ];
        const applyRouteTier = (rawVal) => {
          const v = String(rawVal || "auto");
          if (v === "2-phase") {
            setPref("twoPhaseOrchestrate", true);
          } else {
            setPref("twoPhaseOrchestrate", false);
            setPref("tierMode", v);
          }
          renderOrganonPaneSection({ doc: targetDoc, body, item });
        };
        if (pgZot && typeof pgZot.createZoteroAvionicsSelect === "function") {
          const tierSelBtn = pgZot.createZoteroAvionicsSelect(targetDoc, {
            cls: "zao-pane-tier-sel",
            compact: true,
            heading: "ROUTING TIER",
            title: "Switch routing tier inline (Auto / Fast / Frontier / Active / 2-Phase)",
            ariaLabel: "Select Atelier Organon model routing tier",
            value: curRouteMode,
            options: tierOpts,
            onChange: applyRouteTier,
          });
          if (tierSelBtn) routeBar.appendChild(tierSelBtn);
        } else {
          const curEntry = tierOpts.find((o) => o.value === curRouteMode) || tierOpts[0];
          const tierFallbackBtn = mk("button", "zao-pane-tier-sel", curEntry.label);
          tierFallbackBtn.setAttribute("type", "button");
          tierFallbackBtn.setAttribute("aria-label", "Select Atelier Organon model routing tier");
          tierFallbackBtn.addEventListener("click", () => {
            const idx = tierOpts.findIndex((o) => o.value === curRouteMode);
            const next = tierOpts[(idx + 1) % tierOpts.length];
            applyRouteTier(next.value);
          });
          routeBar.appendChild(tierFallbackBtn);
        }

        const provBtn = mk("button", "zao-pane-prov-btn", _paneOrganonState.isDemo ? "🧪 Offline Demo ($0.00)" : `${provShort} · ${settings.defaultModel}`);
        provBtn.setAttribute("type", "button");
        provBtn.setAttribute("title", "Click to configure provider, model, or CLI agent in Atelier Organon Workbench");
        provBtn.addEventListener("click", () => openWindow({ tab: "workbench", itemIDs: [item.id] }));
        routeBar.appendChild(provBtn);
        wrap.appendChild(routeBar);

        // Grounding Context Telemetry Pills
        const pills = mk("div", "zao-pane-pills");
        pills.appendChild(mk("span", "zao-pane-pill " + (norm.hasPdf ? "is-ok" : "is-miss"), norm.hasPdf ? "PDF" : "No PDF"));
        pills.appendChild(mk("span", "zao-pane-pill " + (norm.annotationCount ? "is-ok" : "is-miss"), norm.annotationCount + " HL"));
        pills.appendChild(mk("span", "zao-pane-pill " + (norm.noteCount ? "is-ok" : "is-miss"), norm.noteCount + " Note" + (norm.noteCount === 1 ? "" : "s")));
        if (suiteCtx.objectiveCount > 0) {
          pills.appendChild(mk("span", "zao-pane-pill is-ok", suiteCtx.objectiveCount + " Obj"));
        }
        pills.appendChild(mk("span", "zao-pane-pill is-route", tokDisplay));
        wrap.appendChild(pills);

        const runInlineOrganon = async ({ promptText, blueprintCmd = "" }) => {
          const token = ++_paneOrganonState.runToken;
          _paneOrganonState.itemID = item.id;
          _paneOrganonState.busy = true;
          _paneOrganonState.isError = false;
          _paneOrganonState.blueprintCmd = blueprintCmd;
          _paneOrganonState.prompt = promptText;
          renderOrganonPaneSection({ doc: targetDoc, body, item });
          try {
            let finalPrompt = String(promptText || "").trim();
            let bpObj = null;
            if (blueprintCmd) {
              const allBps = getAllBlueprints();
              bpObj = allBps.find((b) => b && (b.slashCommand === blueprintCmd || b.id === blueprintCmd)) || null;
              if (bpObj && bpObj.promptLead) {
                finalPrompt = bpObj.promptLead + (finalPrompt ? "\n\n" + finalPrompt : "");
              } else if (!finalPrompt) {
                finalPrompt = `Run ${blueprintCmd} grounded on "${norm.title || item.key}".`;
              }
            }
            const curSettings = getRoutingSettings();
            const resolvedPreview = resolveTarget({
              tier: curSettings.tierMode,
              blueprint: bpObj,
              activeProvider: curSettings.defaultProvider,
              activeModel: curSettings.defaultModel,
              prompt: finalPrompt,
              hasZoteroContext: true,
              objectiveCount: suiteCtx.objectiveCount || 0,
            });
            const preset = oCore ? oCore.getProviderPreset(resolvedPreview.providerId) : null;
            const keyInfo = preset && preset.kind === "http" ? getApiKeyInfo(resolvedPreview.providerId) : { apiKey: "cli" };
            const needsCloudKey = Boolean(
              preset &&
                preset.kind === "http" &&
                !["ollama", "lmstudio", "custom"].includes(resolvedPreview.providerId) &&
                !keyInfo.apiKey
            );

            const autoSwitchedToDemo = Boolean(!_paneOrganonState.isDemo && needsCloudKey);
            if (_paneOrganonState.isDemo || needsCloudKey) {
              if (autoSwitchedToDemo) {
                _paneOrganonState.isDemo = true;
              }
              const demoRes = oCore && typeof oCore.buildDemoInteractiveReply === "function"
                ? oCore.buildDemoInteractiveReply(finalPrompt || blueprintCmd || norm.title)
                : {
                    providerId: "demo",
                    model: "offline-demo",
                    content: `### Offline Demo Synthesis ($0.00)\n\nGrounded preview for **${norm.title || item.key}**. Configure an API key or local CLI/Ollama model in Atelier Organon Settings to run live queries.`,
                  };
              if (_paneOrganonState.runToken !== token) return;
              const ckAnchor = norm.citekey ? `@${norm.citekey}` : (norm.year ? `${(norm.creators || "Source").split(",")[0]} ${norm.year}` : item.key);
              const groundedHeader = `> **Grounded Item:** *${norm.title || item.key}* (\`${ckAnchor}\`)${autoSwitchedToDemo ? " · *Auto-switched to $0.00 Offline Sample (no API key configured for " + resolvedPreview.providerId + ")*" : ""}\n> **Cross-Corpus Anchors:** \`[p. 14 | @newman2019]\` · \`[p. 8 | @lincoln1985]\`\n\n`;
              _paneOrganonState.busy = false;
              _paneOrganonState.replyText = groundedHeader + String(demoRes.content || "");
              _paneOrganonState.planText = String(demoRes.planText || "");
              _paneOrganonState.providerId = "offline-sample";
              _paneOrganonState.model = "$0.00";
              _paneOrganonState.metaLabel = "🧪 Sample · $0.00 Offline Demo";
              renderOrganonPaneSection({ doc: targetDoc, body, item });
              return;
            }

            const grounded = await extractItemGrounding([item]);
            if (_paneOrganonState.runToken !== token) return;
            const res = await runQuery({
              prompt: finalPrompt,
              blueprint: bpObj,
              zoteroContextText: grounded.contextText,
              suiteContext: {
                objectives: suiteCtx.objectivesText,
                palette: suiteCtx.paletteText,
                objectiveCount: suiteCtx.objectiveCount,
              },
            });
            if (_paneOrganonState.runToken !== token) return;
            _paneOrganonState.busy = false;
            if (!res || !res.ok) {
              _paneOrganonState.isError = true;
              _paneOrganonState.replyText = String((res && res.error) || "Query failed. Check provider credentials or click 🧪 Demo ($0.00).");
              _paneOrganonState.planText = "";
              _paneOrganonState.metaLabel = "Error";
            } else {
              const pShort = oCore ? oCore.getProviderPreset(res.providerId).shortLabel : res.providerId;
              _paneOrganonState.replyText = String(res.text || "");
              _paneOrganonState.planText = String(res.planText || "");
              _paneOrganonState.providerId = res.providerId || "";
              _paneOrganonState.model = res.model || "";
              _paneOrganonState.metaLabel = `${pShort} · ${res.model || ""} (${Math.max(0.1, ((res.elapsedMs || 0) / 1000)).toFixed(1)}s)`;
            }
            renderOrganonPaneSection({ doc: targetDoc, body, item });
          } catch (err) {
            if (_paneOrganonState.runToken !== token) return;
            _paneOrganonState.busy = false;
            _paneOrganonState.isError = true;
            _paneOrganonState.replyText = String((err && err.message) || err);
            _paneOrganonState.metaLabel = "Blocked / Error";
            renderOrganonPaneSection({ doc: targetDoc, body, item });
          }
        };

        // Quick Blueprint & Demo buttons (click runs inline in sidebar; Shift+Click opens full Workbench)
        const acts = mk("div", "zao-pane-acts");
        const quickBps = [
          ["📖 Explain", "/explain-paper", "Explain core thesis, contributions & limitations inline (Shift+Click for full Workbench)"],
          ["🔬 Methods", "/extract-methods", "Extract research design, sample & analytic methods inline (Shift+Click for full Workbench)"],
          ["📚 Annot. Bib", "/draft-annotated-bib", "Draft APA 7 / scholarly annotated bibliography entry inline (Shift+Click for full Workbench)"],
          ["🏷️ Tags", "/suggest-tags", "Suggest 9-slot & Zotero tags inline (Shift+Click for full Workbench)"],
        ];
        for (let i = 0; i < quickBps.length; i++) {
          const [lbl, cmd, tip] = quickBps[i];
          const b = mk("button", "zao-pane-btn", lbl);
          b.setAttribute("type", "button");
          b.setAttribute("title", tip);
          b.addEventListener("click", (ev) => {
            if (ev && ev.shiftKey) {
              openWindow({ tab: "workbench", itemIDs: [item.id], blueprintCmd: cmd, autoRun: true });
              return;
            }
            void runInlineOrganon({ promptText: "", blueprintCmd: cmd });
          });
          acts.appendChild(b);
        }
        const demoBtn = mk("button", "zao-pane-btn" + (_paneOrganonState.isDemo ? " is-demo-on" : ""), _paneOrganonState.isDemo ? "Exit Sample" : "🧪 Sample ($0.00)");
        demoBtn.setAttribute("type", "button");
        demoBtn.setAttribute(
          "title",
          _paneOrganonState.isDemo
            ? "Exit $0.00 Offline Demo mode and return to your configured provider"
            : "Preview grounded synthesis inline at $0.00 cost (zero API key or network traffic)"
        );
        demoBtn.addEventListener("click", () => {
          if (_paneOrganonState.isDemo) {
            _paneOrganonState.isDemo = false;
            _paneOrganonState.replyText = "";
            _paneOrganonState.planText = "";
            renderOrganonPaneSection({ doc: targetDoc, body, item });
          } else {
            _paneOrganonState.isDemo = true;
            void runInlineOrganon({
              promptText: "Compare Fast vs. Frontier synthesis and highlight key methodological rigor takeaways",
              blueprintCmd: "",
            });
          }
        });
        acts.appendChild(demoBtn);

        const wbBtn = mk("button", "zao-pane-btn", "↗ Workbench");
        wbBtn.setAttribute("type", "button");
        wbBtn.setAttribute("title", "Open full Multi-Model AI Workbench & Visual Blueprint Studio window");
        wbBtn.addEventListener("click", () => openWindow({ tab: "workbench", itemIDs: [item.id] }));
        acts.appendChild(wbBtn);
        wrap.appendChild(acts);

        // Inline quick-question composer (runs directly inside sidebar; Shift+Enter opens full Workbench)
        const askRow = mk("div", "zao-pane-ask");
        const inp = mk("input", "zao-pane-input");
        inp.setAttribute("type", "text");
        inp.setAttribute("size", "1");
        inp.setAttribute("placeholder", _paneOrganonState.isDemo ? "Ask in $0.00 Offline Demo…" : "Ask about this paper…");
        const go = mk("button", "zao-pane-btn", _paneOrganonState.busy ? "Stop" : "Ask");
        go.setAttribute("type", "button");
        const launchAsk = (openFull = false) => {
          if (_paneOrganonState.busy) {
            _paneOrganonState.runToken++;
            _paneOrganonState.busy = false;
            renderOrganonPaneSection({ doc: targetDoc, body, item });
            return;
          }
          const q = String(inp.value || "").trim();
          if (!q) {
            if (openFull) openWindow({ tab: "workbench", itemIDs: [item.id] });
            else void runInlineOrganon({ promptText: "Summarize the central thesis, methods, and scholarly implications of this item.", blueprintCmd: "" });
            return;
          }
          inp.value = "";
          if (openFull) {
            openWindow({ tab: "workbench", itemIDs: [item.id], prompt: q, autoRun: true });
            return;
          }
          void runInlineOrganon({ promptText: q, blueprintCmd: "" });
        };
        inp.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") launchAsk(Boolean(ev.shiftKey));
        });
        go.addEventListener("click", (ev) => launchAsk(Boolean(ev && ev.shiftKey)));
        askRow.appendChild(inp);
        askRow.appendChild(go);
        wrap.appendChild(askRow);

        // Inline Response & Child-Note Drawer (1:1 parity with Obsidian Organon sidebar)
        if (_paneOrganonState.busy || _paneOrganonState.replyText) {
          const drawer = mk("div", "zao-pane-drawer" + (_paneOrganonState.isError ? " is-err" : ""));
          const dHead = mk("div", "zao-pane-drawer-head");
          dHead.appendChild(
            mk(
              "span",
              "zao-pane-drawer-meta",
              _paneOrganonState.busy
                ? "⚡ Grounding & synthesizing…"
                : (_paneOrganonState.metaLabel || "Atelier Organon")
            )
          );
          const clearBtn = mk("button", "zao-pane-mini-btn", _paneOrganonState.busy ? "Cancel" : "×");
          clearBtn.setAttribute("type", "button");
          clearBtn.setAttribute("title", _paneOrganonState.busy ? "Cancel in-flight request" : "Clear inline response");
          clearBtn.addEventListener("click", () => {
            _paneOrganonState.runToken++;
            _paneOrganonState.busy = false;
            _paneOrganonState.replyText = "";
            _paneOrganonState.planText = "";
            _paneOrganonState.isError = false;
            renderOrganonPaneSection({ doc: targetDoc, body, item });
          });
          dHead.appendChild(clearBtn);
          drawer.appendChild(dHead);

          if (!_paneOrganonState.busy && _paneOrganonState.planText) {
            const planDet = mk("details", "zao-pane-drawer-plan");
            planDet.appendChild(mk("summary", "", "Phase 1 · Architect Plan"));
            planDet.appendChild(mk("div", "", _paneOrganonState.planText));
            drawer.appendChild(planDet);
          }

          if (!_paneOrganonState.busy && _paneOrganonState.replyText) {
            drawer.appendChild(mk("div", "zao-pane-drawer-body", _paneOrganonState.replyText));

            const foot = mk("div", "zao-pane-drawer-foot");
            const cpBtn = mk("button", "zao-pane-mini-btn", "📋 Copy");
            cpBtn.setAttribute("type", "button");
            cpBtn.addEventListener("click", () => {
              if (copyPlainTextZao(_paneOrganonState.replyText)) cpBtn.textContent = "✓ Copied";
            });
            foot.appendChild(cpBtn);

            if (!_paneOrganonState.isError) {
              const saveBtn = mk("button", "zao-pane-mini-btn", "💾 Save Note");
              saveBtn.setAttribute("type", "button");
              saveBtn.setAttribute("title", "Save synthesis non-destructively as a Zotero Child Note on this item");
              saveBtn.addEventListener("click", async () => {
                const res = await saveOutputAsZoteroNote({
                  items: [norm],
                  markdown: _paneOrganonState.replyText,
                  providerId: _paneOrganonState.providerId || settings.defaultProvider,
                  model: _paneOrganonState.model || settings.defaultModel,
                  blueprintCmd: _paneOrganonState.blueprintCmd || "",
                  title: `Atelier Organon — ${norm.title || item.key}`,
                });
                if (res && res.ok) saveBtn.textContent = "✓ Child Note";
              });
              foot.appendChild(saveBtn);

              const pgz =
                (win && win.AporiaPipelineGuideZotero) ||
                (typeof AporiaPipelineGuideZotero !== "undefined" && AporiaPipelineGuideZotero) ||
                Zotero.AporiaPipelineGuideZotero;
              const triageApi = Zotero.TaxonomyTriage && Zotero.TaxonomyTriage.api;
              if ((pgz && typeof pgz.stageZoteroShareKitAssets === "function") || (triageApi && typeof triageApi.stageAssetsInShareKit === "function")) {
                const skBtn = mk("button", "zao-pane-mini-btn", "🎁 + Share Kit");
                skBtn.setAttribute("type", "button");
                skBtn.setAttribute("title", "Stage IRB-scrubbed synthesis (.md) into your 🛒 Colleague Share Kit");
                skBtn.addEventListener("click", async () => {
                  const safeKey = String(item.key || item.id).replace(/[^a-zA-Z0-9_-]+/g, "_");
                  const payload = [
                    {
                      id: `zao_synth_${safeKey}`,
                      title: `Organon Synthesis — ${norm.title || item.key}`,
                      fileName: `Organon_Synthesis_${safeKey}.md`,
                      ext: ".md",
                      stageId: "l5",
                      collection: "L5 Atelier Organon",
                      sourceLabel: "Atelier Organon",
                      content: _paneOrganonState.replyText,
                    },
                  ];
                  if (pgz && typeof pgz.stageZoteroShareKitAssets === "function") {
                    await pgz.stageZoteroShareKitAssets(win, payload, {
                      stageId: "l5",
                      sourceLabel: "Atelier Organon",
                      openShareTab: false,
                    });
                  } else {
                    await triageApi.stageAssetsInShareKit(payload, { parentWin: win, openShareTab: false });
                  }
                  skBtn.textContent = "✓ In 🛒 Kit";
                });
                foot.appendChild(skBtn);
              }
            }

            const popBtn = mk("button", "zao-pane-mini-btn", "🧩 Blueprints");
            popBtn.setAttribute("type", "button");
            popBtn.setAttribute("title", "Open Visual Blueprint Studio grounded on this item");
            popBtn.addEventListener("click", () => openWindow({ tab: "studio", itemIDs: [item.id] }));
            foot.appendChild(popBtn);
            drawer.appendChild(foot);
          }

          wrap.appendChild(drawer);
        }

        host.appendChild(wrap);
      },
    });
  }

  async function registerPrefPane() {
    if (!Zotero.PreferencePanes || typeof Zotero.PreferencePanes.register !== "function") return;
    try {
      _prefPaneID = await Zotero.PreferencePanes.register({
        pluginID: addonID || PLUGIN_ID,
        src: rootURI + "content/preferences.xhtml",
        scripts: [
          rootURI + "content/pipeline-guide-core.js",
          rootURI + "content/pipeline-guide-zotero.js",
          rootURI + "content/preferences.js",
        ],
        stylesheets: [
          rootURI + "content/preferences.css",
          rootURI + "content/pipeline-guide-zotero.css",
        ],
        label: "Atelier Organon",
        image: rootURI + "content/icons/icon.svg",
      });
    } catch (e) {
      try { Zotero.logError(e); } catch (_) {}
    }
  }

  function syncConsolidatedMenus() {
    const nextConsolidated = isMenuConsolidated();
    if (nextConsolidated === _menusConsolidated && (_usingMenuManager || _registeredMenus.length > 0)) return;
    _menusConsolidated = nextConsolidated;
    unregisterMenusViaManager();
    for (const entry of _registeredMenus) {
      try { entry.el.remove(); } catch (_) {}
    }
    _registeredMenus.length = 0;
    if (!registerMenusViaManager()) {
      for (const win of Zotero.getMainWindows?.() || []) {
        registerMenusOnWindow(win);
      }
    }
  }

  function registerWithSuiteRegistry() {
    const reg = ensureResearcherSuiteRegistry(Zotero, "ResearcherSuiteRegistry");
    if (reg && typeof reg.registerPlugin === "function") {
      reg.registerPlugin({
        id: PLUGIN_ID,
        name: "Atelier Organon",
        layer: 5,
        version: typeof addonVersion !== "undefined" ? addonVersion : DEFAULT_VERSION,
        getHealth: () => ({
          id: PLUGIN_ID,
          active: true,
          coreVersion: oCore ? oCore.CORE_VERSION : "",
          provider: getPref("provider", "gemini"),
          tierMode: getPref("tierMode", "auto"),
        }),
        openWindow,
        runQuery,
        getActions: () => [
          {
            id: "open-organon-workbench",
            label: "Open Atelier Organon AI Workbench…",
            run: (win) => openWindow({ parentWin: win || Zotero.getMainWindow?.() }),
          },
          {
            id: "open-blueprint-studio",
            label: "Open Visual Blueprint Studio…",
            run: (win) => openWindow({ parentWin: win || Zotero.getMainWindow?.(), initialTab: "blueprints" }),
          },
        ],
      });
    }
    if (reg && typeof reg.subscribe === "function" && !_unsubSuiteRegistry) {
      _unsubSuiteRegistry = reg.subscribe((_ev, detail) => {
        if (!detail || detail.id !== PLUGIN_ID) {
          syncConsolidatedMenus();
        }
      });
    }
  }

  Zotero.AtelierOrganon = {
    version: typeof addonVersion !== "undefined" ? addonVersion : DEFAULT_VERSION,
    core: oCore,
    oCore,
    bpCore,
    zCore,
    getPref,
    setPref,
    getApiKeyInfo,
    getProviderBaseURL,
    getCliBinaryPath,
    getRoutingSettings,
    getCustomBlueprints,
    saveCustomBlueprints,
    getAllBlueprints,
    getLastAgyUsage: () => _lastAgyUsage,
    loadAgyUsage,
    listOllamaModels,
    resolveTarget,
    runQuery,
    testConnection,
    extractItemGrounding,
    getPassiveSuiteContext,
    getSuiteCompanions,
    getSelectedRegularItems,
    getSelectedCollection,
    saveOutputAsZoteroNote,
    applyTagsToItems,
    openZoteroUri,
    openWindow,
    openCommandCenterOrWorkbench,
    openPreferencesPane,
    hooks: {
      async onStartup() {
        registerReaderMenu();
        await registerPrefPane();
        for (const win of Zotero.getMainWindows()) {
          win?.MozXULElement?.insertFTLIfNeeded?.("atelier-organon.ftl");
        }
        _menusConsolidated = isMenuConsolidated();
        if (!registerMenusViaManager()) {
          for (const win of Zotero.getMainWindows()) {
            registerMenusOnWindow(win);
          }
        }
        registerItemPaneSection();
        registerWithSuiteRegistry();
        try { ((typeof AporiaPipelineGuideZotero !== "undefined" && AporiaPipelineGuideZotero) || Zotero.AporiaPipelineGuideZotero)?.registerAporiaLocalBridgeOwner?.(Zotero, { ownerId: addonID || PLUGIN_ID, addonVersion: typeof addonVersion !== "undefined" ? addonVersion : "1.1.0" }); } catch (_) {}
      },
      async onMainWindowLoad(win) {
        win?.MozXULElement?.insertFTLIfNeeded?.("atelier-organon.ftl");
        if (!_usingMenuManager) {
          registerMenusOnWindow(win);
        }
        try {
          const pgz =
            win?.AporiaPipelineGuideZotero ||
            (typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null) ||
            Zotero?.AporiaPipelineGuideZotero;
          if (pgz && typeof pgz.bindF4DoctorShortcut === "function" && win?.document) {
            pgz.bindF4DoctorShortcut(win, win.document, {
              cssUri: (typeof rootURI === "string" ? rootURI : "chrome://atelier-organon/content/") + "content/pipeline-guide-zotero.css",
              stageId: "l5-ai",
              sourcePluginId: "zotero-atelier-organon@asstrole",
              sourcePluginName: "Atelier Organon (Zotero)",
            });
          }
        } catch (_) {}
      },
      async onMainWindowUnload(win) {
        try {
          const pg = win?.AporiaPipelineGuideZotero || (typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null);
          pg?.teardownZoteroWindowOverlays?.(win);
        } catch (_) {}
        for (let i = _registeredMenus.length - 1; i >= 0; i--) {
          const entry = _registeredMenus[i];
          if (entry.doc === win.document) {
            try { entry.el.remove(); } catch (_) {}
            _registeredMenus.splice(i, 1);
          }
        }
      },
      async onShutdown() {
        _menusConsolidated = false;
        if (typeof _unsubSuiteRegistry === "function") {
          try { _unsubSuiteRegistry(); } catch (_) {}
          _unsubSuiteRegistry = null;
        }
        for (const proc of [..._activeProcs]) {
          try { proc.kill(0); } catch (_) {}
        }
        _activeProcs.clear();
        unregisterMenusViaManager();
        for (const entry of _registeredMenus) {
          try { entry.el.remove(); } catch (_) {}
        }
        _registeredMenus.length = 0;
        if (_readerMenuHandler && Zotero.Reader && typeof Zotero.Reader.unregisterEventListener === "function") {
          try { Zotero.Reader.unregisterEventListener("createViewContextMenu", _readerMenuHandler); } catch (_) {}
          _readerMenuHandler = null;
        }
        if (_workbenchWin && !isDeadWin(_workbenchWin)) {
          try { _workbenchWin.close(); } catch (_) {}
          _workbenchWin = null;
        }
        for (const win of Zotero.getMainWindows?.() || []) {
          try {
            const pg = win?.AporiaPipelineGuideZotero || (typeof AporiaPipelineGuideZotero !== "undefined" ? AporiaPipelineGuideZotero : null);
            pg?.teardownZoteroWindowOverlays?.(win);
          } catch (_) {}
          try { win?.document?.getElementById?.("zao-pane-style")?.remove?.(); } catch (_) {}
        }
        if (_paneRegisteredID && Zotero.ItemPaneManager && typeof Zotero.ItemPaneManager.unregisterSection === "function") {
          try { Zotero.ItemPaneManager.unregisterSection(_paneRegisteredID); } catch (_) {}
          _paneRegisteredID = null;
        }
        if (_prefPaneID && Zotero.PreferencePanes && typeof Zotero.PreferencePanes.unregister === "function") {
          try { Zotero.PreferencePanes.unregister(_prefPaneID); } catch (_) {}
          _prefPaneID = null;
        }
        try { ((typeof AporiaPipelineGuideZotero !== "undefined" && AporiaPipelineGuideZotero) || Zotero.AporiaPipelineGuideZotero)?.unregisterAporiaLocalBridgeOwner?.(Zotero, addonID || PLUGIN_ID); } catch (_) {}
        if (Zotero.ResearcherSuiteRegistry && typeof Zotero.ResearcherSuiteRegistry.unregisterPlugin === "function") {
          try { Zotero.ResearcherSuiteRegistry.unregisterPlugin(PLUGIN_ID); } catch (_) {}
        }
      },
    },
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
