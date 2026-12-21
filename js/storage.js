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
   3) resetAll()       → DELETE dos dados do usuário;
   4) exportJSON(data) → pode continuar local (gera o arquivo de backup);
   5) importJSON(text) → pode continuar local (valida o backup importado).
   Os utilitários de download (downloadFile/downloadBlob) continuam locais.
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
   */
  function saveAll(data) {
    try {
      var copy = JSON.parse(JSON.stringify(data));
      copy.schemaVersion = SCHEMA_VERSION;
      copy.exportedAt = nowISO();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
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
  function resetAll() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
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
    setMeta: setMeta
  };
})();
