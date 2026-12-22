/* ============================================================================
   CASHFLOW — TEMA CLARO/ESCURO (js/theme.js)
   ----------------------------------------------------------------------------
   "Aparência" (Configurações): tema em db.settings.theme =
   "light" | "dark" | "system" (padrão). Este módulo:
   - resolve "system" via prefers-color-scheme;
   - aplica o modo em <html data-theme="..."> + color-scheme + meta theme-color;
   - aplica o tema salvo ANTES da primeira pintura (anti-flash), lendo o
     estado por CashFlow.storage (único ponto de acesso a localStorage).
   ============================================================================ */
(function () {
  "use strict";

  function systemMode() {
    try {
      return (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches)
        ? "dark" : "light";
    } catch (e) {
      return "light";
    }
  }

  /** "light" | "dark" | "system" → "light" | "dark". */
  function resolve(theme) {
    return theme === "dark" || theme === "light" ? theme : systemMode();
  }

  /** Aplica o tema (aceita "system") em <html>. Retorna o modo efetivo. */
  function apply(theme) {
    var mode = resolve(theme);
    var root = document.documentElement;
    root.setAttribute("data-theme", mode);
    try { root.style.colorScheme = mode; } catch (e) { /* ignorado */ }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", mode === "dark" ? "#0E1319" : "#111827");
    return mode;
  }

  /** Reaplica quando o tema do sistema muda e o app está em "system". */
  function watchSystem(getTheme, onChange) {
    try {
      var mq = window.matchMedia("(prefers-color-scheme: dark)");
      var handler = function () {
        if (getTheme() === "system") {
          apply("system");
          if (typeof onChange === "function") onChange();
        }
      };
      if (mq.addEventListener) mq.addEventListener("change", handler);
      else if (mq.addListener) mq.addListener(handler);
    } catch (e) { /* ignorado */
    }
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.theme = {
    resolve: resolve,
    apply: apply,
    watchSystem: watchSystem
  };

  /* Anti-flash: aplica o tema persistido assim que o script carrega. */
  var saved = null;
  try {
    saved = window.CashFlow.storage.loadAll(function () { return null; });
  } catch (e) {
    saved = null;
  }
  apply(saved && saved.settings ? saved.settings.theme : "system");
})();
