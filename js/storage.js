/* ============================================================================
   CASHFLOW — CAMADA DE DADOS (js/storage.js)
   ----------------------------------------------------------------------------
   ÚNICO ponto do app que acessa localStorage. Todo o restante do sistema
   usa apenas CashFlow.storage, para que no futuro possamos trocar a
   implementação por Supabase/Firebase sem tocar em nenhuma tela.

   COMO CONECTAR UM BANCO NA NUVEM (Supabase / Firebase / API REST):
   basta reescrever estes 5 métodos trocando localStorage por chamadas de
   rede (fetch/SDK) — nenhuma tela precisa mudar:
   1) loadAll()        → SELECT/GET do documento completo do usuário;
   2) saveAll(data)    → UPSERT/PUT do documento completo (mesmo formato);
   3) resetAll()       → zera tudo (grava doc vazio; propaga na nuvem);
   4) exportJSON(data) → pode continuar local (gera o arquivo de backup);
   5) importJSON(text) → pode continuar local (valida o backup importado).
   Os utilitários de download (downloadFile/downloadBlob) continuam locais.

   SINCRONIZAÇÃO NA NUVEM (2026): este arquivo também ORQUESTRA quando o
   documento vai/vém da nuvem (js/cloud.js só fala HTTP). Offline-first:
   salvar grava local na hora e agenda o push; syncNow() faz pull-then-push
   com "última escrita vence" (LWW). Sessão e metadados de sync moram no
   meta store deste arquivo (localStorage continua só aqui).
   ============================================================================ */
(function () {
  "use strict";

  var STORAGE_KEY = "cashflow:data:v1";
  var SCHEMA_VERSION = 1;

  function nowISO() {
    return new Date().toISOString();
  }

  /**
   * Carrega o estado completo salvo.
   * @param {Object} fallbackFactory - função que retorna o estado virgem.
   * @returns {Object|null} o objeto salvo (com exportedAt ignorado) ou null
   *                        quando ainda não existe nada salvo.
   */
  function loadAll(fallbackFactory) {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      delete parsed.exportedAt;
      return parsed;
    } catch (e) {
      // JSON corrompido ou storage indisponível: começa do zero.
      return null;
    }
    void fallbackFactory;
  }

  /**
   * Salva o estado completo. Adiciona schemaVersion e exportedAt na cópia
   * gravada (o objeto em memória do app não é alterado).
   *
   * opts.track === false → salvamento ESTRUTURAL (abrir o app, trocar de mês):
   * grava local mas NÃO mexe no relógio do LWW nem marca pendente. Só EDIÇÃO
   * REAL do usuário pode tornar este aparelho "o mais novo" — senão o aparelho
   * que abriu o app por último venceria a comparação e ignoraria as mudanças
   * feitas no outro aparelho (bug de 2026-12: "atualizei no PC e o celular não
   * atualizou").
   */
  function saveAll(data, opts) {
    opts = opts || {};
    try {
      var copy = JSON.parse(JSON.stringify(data));
      copy.schemaVersion = SCHEMA_VERSION;
      copy.exportedAt = nowISO();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
      // Nuvem: gravação local primeiro; o push é agendado (offline-first).
      // Durante a adoção de um doc remoto não há o que subir (senão viraria loop).
      try {
        if (!applyingRemote && opts.track !== false) {
          var meta = getSyncMeta();
          meta.docUpdatedAt = nowISO();
          saveSyncMeta(meta);
          schedulePush();
        }
      } catch (e2) { /* sync nunca quebra o salvamento local */ }
      return true;
    } catch (e) {
      return false;
    }
  }

  /** Gera o texto JSON do backup (com schemaVersion + exportedAt). */
  function exportJSON(data) {
    var copy = JSON.parse(JSON.stringify(data));
    copy.schemaVersion = SCHEMA_VERSION;
    copy.exportedAt = nowISO();
    return JSON.stringify(copy, null, 2);
  }

  /**
   * Valida e interpreta um backup recebido.
   * @returns {Object} { ok:true, data } ou { ok:false, error:"..." }
   */
  function importJSON(jsonText) {
    var parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (e) {
      return { ok: false, error: "O arquivo não é um JSON válido." };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Estrutura inválida: o backup precisa ser um objeto." };
    }
    if (parsed.schemaVersion !== SCHEMA_VERSION) {
      return {
        ok: false,
        error: "Versão de backup não suportada (" + (parsed.schemaVersion == null ? "sem versão" : parsed.schemaVersion) + "). Este app espera a versão " + SCHEMA_VERSION + "."
      };
    }
    if (!parsed.settings || typeof parsed.settings !== "object") {
      return { ok: false, error: "Estrutura inválida: campo \"settings\" ausente." };
    }
    if (!Array.isArray(parsed.categories)) {
      return { ok: false, error: "Estrutura inválida: campo \"categories\" ausente." };
    }
    if (!Array.isArray(parsed.recurringRevenues)) {
      return { ok: false, error: "Estrutura inválida: campo \"recurringRevenues\" ausente." };
    }
    if (!Array.isArray(parsed.recurringExpenses)) {
      return { ok: false, error: "Estrutura inválida: campo \"recurringExpenses\" ausente." };
    }
    if (!parsed.months || typeof parsed.months !== "object" || Array.isArray(parsed.months)) {
      return { ok: false, error: "Estrutura inválida: campo \"months\" ausente." };
    }
    delete parsed.exportedAt;
    return { ok: true, data: parsed };
  }

  /** Resumo legível de um estado/backup (usado na confirmação de importação). */
  function summarize(data) {
    var months = data && data.months ? Object.keys(data.months) : [];
    var revenues = 0;
    var expenses = 0;
    months.forEach(function (key) {
      var m = data.months[key] || {};
      revenues += Array.isArray(m.revenues) ? m.revenues.length : 0;
      expenses += Array.isArray(m.expenses) ? m.expenses.length : 0;
    });
    return {
      categories: data && Array.isArray(data.categories) ? data.categories.length : 0,
      months: months.length,
      recurringRevenues: data && Array.isArray(data.recurringRevenues) ? data.recurringRevenues.length : 0,
      recurringExpenses: data && Array.isArray(data.recurringExpenses) ? data.recurringExpenses.length : 0,
      revenues: revenues,
      expenses: expenses
    };
  }

  /** Apaga todos os dados salvos (volta ao estado virgem). */
  /**
   * Zera TUDO gravando um documento vazio válido (em vez de apagar a chave):
   * assim a limpeza também sobe para a nuvem e chega aos outros aparelhos.
   * Se apenas apagasse a chave, o doc antigo voltaria no próximo pull.
   */
  function resetAll() {
    try {
      saveAll(normalize({}));
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Preferências pequenas de UI fora do modelo de dados (ex.: dispensa do
   * banner de instalação do PWA). Mantém TODO o localStorage neste arquivo.
   */
  function getMeta(key) {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY + ":meta:" + key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function setMeta(key, value) {
    try {
      window.localStorage.setItem(STORAGE_KEY + ":meta:" + key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  /** Baixa um arquivo de texto no navegador (backup .json / .csv). */
  function downloadFile(filename, text, mime) {
    var blob = new Blob([text], { type: (mime || "application/json") + ";charset=utf-8" });
    downloadBlob(filename, blob);
  }

  /** Download de conteúdo binário (ex.: PNG gerado em canvas). */
  function downloadBlob(filename, blob) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }

  /* ============================================ Sincronização na nuvem (LWW) */
  var SYNC_INTERVAL_MS = 60 * 1000;   // puxa novidades a cada minuto
  var PUSH_DEBOUNCE_MS = 900;         // agrupa salvamentos rápidos
  var syncStatus = {
    configured: false,
    authed: false,
    online: true,
    state: "unconfigured",   // unconfigured | auth | offline | syncing | synced | error
    lastSyncAt: null,
    lastError: "",
    pending: false
  };
  var statusListeners = [];
  var remoteDocHandler = null;
  var applyingRemote = false;
  var pushTimer = null;
  var syncInFlight = null;
  var syncStarted = false;

  function notifyStatus() {
    syncStatus.online = (typeof navigator !== "undefined" && navigator.onLine !== false);
    var snapshot = getSyncStatus();
    statusListeners.forEach(function (cb) {
      try { cb(snapshot); } catch (e) { /* listener com erro não interrompe */ }
    });
  }

  function setSyncState(state, errorMsg) {
    syncStatus.state = state;
    syncStatus.lastError = errorMsg ? String(errorMsg) : "";
    if (state === "synced") syncStatus.lastSyncAt = nowISO();
    notifyStatus();
  }

  function getSyncStatus() {
    var snapshot = JSON.parse(JSON.stringify(syncStatus));
    snapshot.online = (typeof navigator !== "undefined" && navigator.onLine !== false);
    var session = getSession();
    snapshot.email = (session && session.user && session.user.email) || "";
    // configured/authed são lidos AO VIVO: o cache do syncStatus pode estar
    // defasado logo após entrar/sair da conta (o sync roda em seguida).
    snapshot.configured = !!(cloud() && cloud().isConfigured());
    snapshot.authed = !!session;
    snapshot.pending = !!getSyncMeta().dirty;   // lido do meta (fonte da verdade)
    if (!snapshot.configured) {
      snapshot.state = "unconfigured";
    } else if (snapshot.authed && (snapshot.state === "unconfigured" || snapshot.state === "auth")) {
      snapshot.state = "synced";   // sessão ativa sem pendência conhecida
    }
    return snapshot;
  }

  function onSyncStatus(cb) {
    if (typeof cb === "function") statusListeners.push(cb);
  }

  function setRemoteDocHandler(fn) {
    remoteDocHandler = typeof fn === "function" ? fn : null;
  }

  function getSyncMeta() {
    var meta = getMeta("cloudSync");
    return meta && typeof meta === "object" ? meta : { docUpdatedAt: "", rev: 0, dirty: false };
  }

  function saveSyncMeta(meta) {
    setMeta("cloudSync", meta);
    syncStatus.pending = !!meta.dirty;
  }

  function getSession() {
    var s = getMeta("cloudSession");
    return s && typeof s === "object" && s.access_token ? s : null;
  }

  function deviceId() {
    var id = getMeta("deviceId");
    if (!id) {
      id = "dev-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      setMeta("deviceId", id);
    }
    return id;
  }

  function cloud() { return window.CashFlow && window.CashFlow.cloud; }

  function toMillis(iso) {
    var t = Date.parse(iso || "");
    return isFinite(t) ? t : 0;
  }

  /** Login (e-mail/senha). Sucesso → sincroniza e adota o doc mais novo. */
  function signIn(email, password) {
    var c = cloud();
    if (!c || !c.isConfigured()) return Promise.reject(new Error("Nuvem não configurada."));
    return c.signIn(email, password).then(function (session) {
      setMeta("cloudSession", session);
      syncStatus.authed = true;
      return syncNow().then(function () { return session; });
    });
  }

  /** Cria conta; se já vier confirmada, já salva o doc atual na nuvem. */
  function signUp(email, password) {
    var c = cloud();
    if (!c || !c.isConfigured()) return Promise.reject(new Error("Nuvem não configurada."));
    return c.signUp(email, password).then(function (result) {
      if (result.session) {
        setMeta("cloudSession", result.session);
        syncStatus.authed = true;
        return syncNow().then(function () { return result; });
      }
      // Alguns servidores não devolvem sessão no cadastro mesmo já confirmada:
      // tenta entrar direto; só se não der é que pedimos confirmação de e-mail.
      return c.signIn(email, password).then(function (session) {
        setMeta("cloudSession", session);
        syncStatus.authed = true;
        return syncNow().then(function () {
          return { session: session, needsConfirm: false };
        });
      }, function () {
        return result;   // precisa confirmar e-mail
      });
    });
  }

  function signOut() {
    var session = getSession();
    var c = cloud();
    var done = function () {
      setMeta("cloudSession", null);
      syncStatus.authed = false;
      setSyncState("auth");
    };
    if (c && session) {
      return c.signOut(session).then(done, done);
    }
    done();
    return Promise.resolve(true);
  }

  /**
   * Um ciclo de sincronização: pull → adota se a nuvem for mais nova; senão
   * push do documento local (quando sujo/novo). Nunca quebra o app.
   */
  function syncNow() {
    if (syncInFlight) return syncInFlight;
    var c = cloud();
    syncStatus.configured = !!(c && c.isConfigured());

    if (!c || !c.isConfigured()) {
      setSyncState("unconfigured");
      return Promise.resolve(false);
    }
    var session = getSession();
    syncStatus.authed = !!session;
    if (!session) {
      setSyncState("auth");
      return Promise.resolve(false);
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setSyncState("offline");
      return Promise.resolve(false);
    }

    setSyncState("syncing");
    syncInFlight = c.ensureSession(session).then(function (fresh) {
      if (fresh !== session) setMeta("cloudSession", fresh);
      return c.pullDoc(fresh);
    }).then(function (remote) {
      var meta = getSyncMeta();
      var localUpdatedAt = toMillis(meta.docUpdatedAt);

      // Adota o remoto quando ele é mais novo OU quando ESTE aparelho nunca
      // sincronizou (rev 0): no primeiro login a nuvem é a verdade — inclusive
      // para recuperar aparelhos que rodaram a versão antiga do bug do LWW
      // (relógio local "falso" da hora de abrir o app).
      var neverSynced = !meta.rev;
      if (remote && (neverSynced || toMillis(remote.updatedAt) > localUpdatedAt)) {
        // Nuvem mais nova → adota (o handler do app normaliza e re-renderiza).
        if (typeof remoteDocHandler === "function" && remote.doc) {
          applyingRemote = true;
          try { remoteDocHandler(remote.doc); } finally { applyingRemote = false; }
        }
        saveSyncMeta({ docUpdatedAt: remote.updatedAt, rev: remote.rev || 0, dirty: false });
        setSyncState("synced");
        return true;
      }

      var local = loadAll(function () { return null; });
      if (local && (meta.dirty || !remote || localUpdatedAt > toMillis(remote.updatedAt))) {
        var when = meta.docUpdatedAt || nowISO();
        var rev = (remote && remote.rev ? remote.rev : 0) + 1;
        return c.pushDoc(getSession(), local, when, rev, deviceId()).then(function () {
          saveSyncMeta({ docUpdatedAt: when, rev: rev, dirty: false });
          setSyncState("synced");
          return true;
        });
      }

      saveSyncMeta({
        docUpdatedAt: meta.docUpdatedAt || (remote ? remote.updatedAt : ""),
        rev: remote ? remote.rev : meta.rev,
        dirty: false
      });
      setSyncState("synced");
      return true;
    }).catch(function (err) {
      var status = err && err.status;
      if (status === 401 || status === 403) {
        setMeta("cloudSession", null);
        syncStatus.authed = false;
        setSyncState("auth", err.message);
      } else if (status === 0 || (typeof navigator !== "undefined" && navigator.onLine === false)) {
        setSyncState("offline");
      } else {
        setSyncState("error", err && err.message);
      }
      return false;
    }).then(function (result) {
      syncInFlight = null;
      return result;
    }, function (err) {
      syncInFlight = null;
      throw err;
    });
    return syncInFlight;
  }

  /** Agenda um push (offline-first: o local já está salvo). */
  function schedulePush() {
    if (applyingRemote) return;          // acabou de adotar o doc da nuvem
    var meta = getSyncMeta();
    meta.dirty = true;
    saveSyncMeta(meta);
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(function () {
      pushTimer = null;
      syncNow();
    }, PUSH_DEBOUNCE_MS);
  }

  /** Liga os gatilhos automáticos: online/aba visível/a cada minuto. */
  function startSync() {
    if (syncStarted) return;
    syncStarted = true;
    syncStatus.configured = !!(cloud() && cloud().isConfigured());
    syncStatus.authed = !!getSession();

    if (typeof window !== "undefined") {
      window.addEventListener("online", function () { syncNow(); });
      window.addEventListener("offline", function () { setSyncState("offline"); });
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") {
          syncNow();
        } else if (syncStatus.pending) {
          // Saiu do app com alteração pendente: tenta subir já (offline-first,
          // mas sem deixar a última edição presa no debounce de 900ms).
          syncNow();
        }
      });
      setInterval(function () {
        if (typeof document === "undefined" || document.visibilityState === "visible") syncNow();
      }, SYNC_INTERVAL_MS);
    }
    syncNow();
    notifyStatus();
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.storage = {
    STORAGE_KEY: STORAGE_KEY,
    SCHEMA_VERSION: SCHEMA_VERSION,
    loadAll: loadAll,
    saveAll: saveAll,
    exportJSON: exportJSON,
    importJSON: importJSON,
    summarize: summarize,
    resetAll: resetAll,
    downloadFile: downloadFile,
    downloadBlob: downloadBlob,
    getMeta: getMeta,
    setMeta: setMeta,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    syncNow: syncNow,
    startSync: startSync,
    getSyncStatus: getSyncStatus,
    onSyncStatus: onSyncStatus,
    setRemoteDocHandler: setRemoteDocHandler
  };
})();
