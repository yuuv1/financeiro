/* ============================================================================
   CASHFLOW — ESTADO E REGRAS DE NEGÓCIO (js/state.js)
   ----------------------------------------------------------------------------
   Modela o estado principal já pensando nas próximas etapas (blocos,
   recorrentes, fluxo e relatórios). Nenhuma função aqui toca o DOM:
   recebe o objeto de dados (`db`) e o altera/devolve valores.
   ============================================================================ */
(function () {
  "use strict";

  var SCHEMA_VERSION = 1;

  var MONTHS_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  var MONTHS_LONG = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

  var NO_CATEGORY = { id: null, name: "Sem categoria", color: "#6B7280" };

  /* ------------------------------------------------------------- Utilidades */
  function uid(prefix) {
    return (prefix || "id") + "-" + Date.now().toString(36) + "-" +
      Math.random().toString(36).slice(2, 9);
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function isFiniteNumber(v) {
    return typeof v === "number" && isFinite(v);
  }

  /**
   * Converte o texto digitado pelo usuário em número.
   * Aceita "1.234,56", "1234,56", "1234.56", "100", "-50,00", "R$ 10,00".
   * Retorna NaN quando não dá para interpretar.
   */
  function parseMoneyInput(text) {
    if (typeof text === "number") return text;
    if (text == null) return NaN;
    var s = String(text).replace(/R\$/gi, "").replace(/\s+/g, "");
    if (s === "") return NaN;
    var negative = false;
    if (s.charAt(0) === "-") { negative = true; s = s.slice(1); }
    if (s.indexOf(",") >= 0) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
      s = s.replace(/\./g, "");
    }
    var value = parseFloat(s);
    if (!isFinite(value)) return NaN;
    return negative ? -value : value;
  }

  /** Formata número como moeda pt-BR. Se hidden, mascara como "R$ ••••". */
  function fmtMoney(value, hidden) {
    if (hidden) return "R$ ••••";
    var v = isFiniteNumber(value) ? value : 0;
    var prefix = v < 0 ? "- R$ " : "R$ ";
    return prefix + Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /**
   * Moeda curta para blocos/listas densas: "R$ 2.400" (sem centavos quando
   * o valor é inteiro; com centavos quando fracionado). Respeita a máscara.
   */
  function fmtMoneyShort(value, hidden) {
    if (hidden) return "R$ ••••";
    var v = isFiniteNumber(value) ? value : 0;
    var prefix = v < 0 ? "- R$ " : "R$ ";
    var abs = Math.abs(v);
    var hasCents = Math.round(abs * 100) !== Math.round(abs) * 100;
    return prefix + abs.toLocaleString("pt-BR", {
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: hasCents ? 2 : 0
    });
  }

  /** Percentual seguro: nunca NaN/Infinity (receita zero => 0%). */
  function safePercent(part, total) {
    if (!isFiniteNumber(part) || !isFiniteNumber(total) || total <= 0) return 0;
    var p = (part / total) * 100;
    return isFinite(p) ? p : 0;
  }

  function fmtPercent(p) {
    var v = isFiniteNumber(p) ? p : 0;
    var rounded = Math.round(v * 10) / 10;
    var text = String(rounded).replace(".", ",");
    if (text.indexOf(",") > 0 && text.slice(-2) === ",0") text = text.slice(0, -2);
    return text + "%";
  }

  /* ---------------------------------------------------------------- Meses */
  function currentMonthKey() {
    var now = new Date();
    return now.getFullYear() + "-" + pad2(now.getMonth() + 1);
  }

  function parseMonthKey(key) {
    var parts = String(key || "").split("-");
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    if (!isFinite(y) || !isFinite(m) || m < 1 || m > 12) return null;
    return { year: y, month: m };
  }

  function isValidMonthKey(key) { return parseMonthKey(key) !== null; }

  function addMonths(key, delta) {
    var p = parseMonthKey(key) || parseMonthKey(currentMonthKey());
    var total = p.year * 12 + (p.month - 1) + (delta || 0);
    var y = Math.floor(total / 12);
    var m = (total % 12) + 1;
    return y + "-" + pad2(m);
  }

  function daysInMonth(key) {
    var p = parseMonthKey(key);
    if (!p) return 31;
    return new Date(p.year, p.month, 0).getDate();
  }

  function clampDay(key, day) {
    var d = parseInt(day, 10);
    if (!isFinite(d) || d < 1) d = 1;
    return Math.min(d, daysInMonth(key));
  }

  /** "YYYY-MM" + dia => "YYYY-MM-DD" (dia limitado ao tamanho do mês). */
  function monthDateString(key, day) {
    return key + "-" + pad2(clampDay(key, day));
  }

  /** "2026-12-05" => "05/12/2026" */
  function formatDateBR(iso) {
    if (!iso) return "—";
    var parts = String(iso).split("-");
    if (parts.length !== 3) return String(iso);
    return parts[2] + "/" + parts[1] + "/" + parts[0];
  }

  function monthLabelShort(key) {
    var p = parseMonthKey(key);
    if (!p) return String(key || "");
    return MONTHS_SHORT[p.month - 1] + " " + p.year;
  }

  function monthLabelLong(key) {
    var p = parseMonthKey(key);
    if (!p) return String(key || "");
    return MONTHS_LONG[p.month - 1] + " " + p.year;
  }

  function monthLabelShortLower(key) {
    var s = monthLabelShort(key);
    return s.charAt(0).toLowerCase() + s.slice(1);
  }

  /* -------------------------------------------------------- Estado virgem */
  function createEmptyState() {
    return {
      schemaVersion: SCHEMA_VERSION,
      settings: {
        privacyHidden: false,
        autoCloseMonth: true,
        initialSavedBalance: 0,
        lastClosedMonth: null,
        activeMonth: currentMonthKey()
      },
      categories: [],
      recurringRevenues: [],
      recurringExpenses: [],
      installmentPlans: [],
      months: {}
    };
  }

  /**
   * Garante que um objeto importado/carregado tenha todas as chaves
   * obrigatórias com tipos corretos (defensivo contra backups antigos).
   */
  function normalizeState(data) {
    var db = createEmptyState();
    if (!data || typeof data !== "object") return db;

    if (data.settings && typeof data.settings === "object") {
      db.settings.privacyHidden = !!data.settings.privacyHidden;
      db.settings.autoCloseMonth = data.settings.autoCloseMonth !== false;
      var initial = Number(data.settings.initialSavedBalance);
      db.settings.initialSavedBalance = isFiniteNumber(initial) ? initial : 0;
      db.settings.lastClosedMonth = isValidMonthKey(data.settings.lastClosedMonth)
        ? data.settings.lastClosedMonth : null;
      if (isValidMonthKey(data.settings.activeMonth)) {
        db.settings.activeMonth = data.settings.activeMonth;
      }
    }
    db.categories = Array.isArray(data.categories) ? data.categories : [];
    db.recurringRevenues = Array.isArray(data.recurringRevenues) ? data.recurringRevenues : [];
    db.recurringExpenses = Array.isArray(data.recurringExpenses) ? data.recurringExpenses : [];
    db.installmentPlans = Array.isArray(data.installmentPlans) ? data.installmentPlans : [];
    db.months = (data.months && typeof data.months === "object") ? data.months : {};

    Object.keys(db.months).forEach(function (key) {
      var m = db.months[key];
      if (!m || typeof m !== "object") {
        db.months[key] = { key: key, status: "open", revenues: [], expenses: [] };
        return;
      }
      m.key = key;
      if (m.status !== "closed") m.status = "open";
      if (!Array.isArray(m.revenues)) m.revenues = [];
      if (!Array.isArray(m.expenses)) m.expenses = [];
    });

    return db;
  }

  /* -------------------------------------------------------------- Categorias */
  function categoryById(db, categoryId) {
    if (!categoryId) return NO_CATEGORY;
    for (var i = 0; i < db.categories.length; i++) {
      if (db.categories[i].id === categoryId) return db.categories[i];
    }
    return NO_CATEGORY;
  }

  function countCategoryLinks(db, categoryId) {
    var count = 0;
    Object.keys(db.months).forEach(function (key) {
      (db.months[key].expenses || []).forEach(function (exp) {
        if (exp.categoryId === categoryId) count++;
      });
    });
    (db.recurringExpenses || []).forEach(function (item) {
      if (item.categoryId === categoryId) count++;
    });
    (db.installmentPlans || []).forEach(function (item) {
      if (item.categoryId === categoryId) count++;
    });
    return count;
  }

  /** Move todas as despesas vinculadas de uma categoria para "Sem categoria". */
  function detachCategory(db, categoryId) {
    var moved = 0;
    Object.keys(db.months).forEach(function (key) {
      (db.months[key].expenses || []).forEach(function (exp) {
        if (exp.categoryId === categoryId) { exp.categoryId = null; moved++; }
      });
    });
    (db.recurringExpenses || []).forEach(function (item) {
      if (item.categoryId === categoryId) { item.categoryId = null; moved++; }
    });
    (db.installmentPlans || []).forEach(function (item) {
      if (item.categoryId === categoryId) { item.categoryId = null; moved++; }
    });
    return moved;
  }

  /* ----------------------------------------------------------------- Meses */
  function getMonth(db, key) {
    return db.months[key] || null;
  }

  function ensureMonth(db, key) {
    if (!isValidMonthKey(key)) key = currentMonthKey();
    if (!db.months[key]) {
      db.months[key] = { key: key, status: "open", revenues: [], expenses: [] };
    }
    return db.months[key];
  }

  function monthTotals(month) {
    var revenues = 0;
    var expenses = 0;
    if (month) {
      (month.revenues || []).forEach(function (r) {
        if (isFiniteNumber(r.amount)) revenues += r.amount;
      });
      (month.expenses || []).forEach(function (e) {
        if (isFiniteNumber(e.amount)) expenses += e.amount;
      });
    }
    return { revenues: revenues, expenses: expenses, balance: revenues - expenses };
  }

  function monthTotalsByKey(db, key) {
    return monthTotals(getMonth(db, key));
  }

  /**
   * Regra exata do Saldo Economizado:
   * initialSavedBalance + soma(receita - despesa) dos meses FECHADOS.
   * Ele nunca entra como receita de um mês seguinte.
   */
  function savedBalance(db) {
    var total = isFiniteNumber(db.settings.initialSavedBalance)
      ? db.settings.initialSavedBalance : 0;
    Object.keys(db.months).forEach(function (key) {
      var m = db.months[key];
      if (m && m.status === "closed") {
        total += monthTotals(m).balance;
      }
    });
    return total;
  }

  function totalMonthlyRecurringRevenues(db) {
    var total = 0;
    (db.recurringRevenues || []).forEach(function (r) {
      if (r.active && isFiniteNumber(r.amount)) total += r.amount;
    });
    return total;
  }

  /**
   * Gera no mês as entradas das receitas padrão ativas cuja competência já
   * começou (startMonth <= mês). Nunca duplica: ignora quem já tem um
   * lançamento com o mesmo recurringId naquele mês.
   */
  function generateRecurringRevenues(db, key) {
    var month = ensureMonth(db, key);
    if (month.status === "closed") return 0;
    var created = 0;
    (db.recurringRevenues || []).forEach(function (item) {
      if (!item.active) return;
      if (item.startMonth && item.startMonth > key) return;
      var exists = (month.revenues || []).some(function (r) {
        return r.recurringId === item.id;
      });
      if (exists) return;
      var date = monthDateString(key, item.dayOfMonth || 1);
      month.revenues.push({
        id: uid("rev"),
        name: item.name,
        amount: isFiniteNumber(item.amount) ? item.amount : 0,
        dayOfMonth: clampDay(key, item.dayOfMonth || 1),
        recurringId: item.id,
        date: date
      });
      created++;
    });
    // Mantém a lista em ordem cronológica dentro do mês.
    month.revenues.sort(function (a, b) {
      return String(a.date || "").localeCompare(String(b.date || ""));
    });
    return created;
  }

  /**
   * Fechamento automático: todo mês aberto anterior ao mês corrente é
   * fechado na virada. Retorna quantos meses foram fechados.
   */
  function applyAutoClose(db) {
    if (!db.settings.autoCloseMonth) return 0;
    var current = currentMonthKey();
    var closed = 0;
    Object.keys(db.months).sort().forEach(function (key) {
      var m = db.months[key];
      if (m && m.status === "open" && key < current) {
        m.status = "closed";
        db.settings.lastClosedMonth = key;
        closed++;
      }
    });
    return closed;
  }

  function closeMonth(db, key) {
    var month = ensureMonth(db, key);
    month.status = "closed";
    db.settings.lastClosedMonth = key;
    return month;
  }

  function reopenMonth(db, key) {
    var month = ensureMonth(db, key);
    month.status = "open";
    if (db.settings.lastClosedMonth === key) {
      var last = null;
      Object.keys(db.months).forEach(function (k) {
        if (db.months[k].status === "closed" && (!last || k > last)) last = k;
      });
      db.settings.lastClosedMonth = last;
    }
    return month;
  }

  function pendingExpenses(db, key) {
    var month = getMonth(db, key);
    if (!month) return [];
    return (month.expenses || []).filter(function (e) { return e.status !== "paid"; });
  }

  /** Data de hoje no fuso local como "YYYY-MM-DD" (comparável lexicograficamente). */
  function todayISO() {
    var now = new Date();
    return now.getFullYear() + "-" + pad2(now.getMonth() + 1) + "-" + pad2(now.getDate());
  }

  /**
   * Status de exibição de uma despesa:
   * "paid" | "overdue" (pendente com vencimento antes de hoje) | "pending".
   */
  function expenseDisplayStatus(expense, todayStr) {
    if (!expense || expense.status === "paid") return "paid";
    var today = todayStr || todayISO();
    if (expense.dueDate && expense.dueDate < today) return "overdue";
    return "pending";
  }

  function expenseStatusLabel(expense, todayStr) {
    var s = expenseDisplayStatus(expense, todayStr);
    if (s === "paid") return "Pago";
    if (s === "overdue") return "Atrasado";
    return "Pendente";
  }

  /** Contagem de alertas do mês: { overdue, pending, total } (total = não pagas). */
  function countAlerts(db, key) {
    var result = { overdue: 0, pending: 0, total: 0 };
    var today = todayISO();
    pendingExpenses(db, key).forEach(function (exp) {
      if (expenseDisplayStatus(exp, today) === "overdue") result.overdue++;
      else result.pending++;
      result.total++;
    });
    return result;
  }

  /** Despesas atrasadas + pendentes vencendo em até `withinDays` dias (sininho). */
  function urgentExpenses(db, withinDays) {
    var today = todayISO();
    var limitDate = new Date();
    limitDate.setDate(limitDate.getDate() + (withinDays || 3));
    var limit = limitDate.getFullYear() + "-" + pad2(limitDate.getMonth() + 1) + "-" + pad2(limitDate.getDate());
    var list = [];
    Object.keys(db.months).sort().forEach(function (key) {
      (db.months[key].expenses || []).forEach(function (exp) {
        if (exp.status === "paid" || !exp.dueDate) return;
        var status = expenseDisplayStatus(exp, today);
        if (status === "overdue" || exp.dueDate <= limit) {
          list.push({ monthKey: key, expense: exp, displayStatus: status });
        }
      });
    });
    list.sort(function (a, b) {
      return String(a.expense.dueDate).localeCompare(String(b.expense.dueDate));
    });
    return list;
  }

  /* ------------------------------------------------------------- API pública */
  window.CashFlow = window.CashFlow || {};
  window.CashFlow.state = {
    SCHEMA_VERSION: SCHEMA_VERSION,
    MONTHS_SHORT: MONTHS_SHORT,
    MONTHS_LONG: MONTHS_LONG,
    NO_CATEGORY: NO_CATEGORY,
    uid: uid,
    escapeHtml: escapeHtml,
    pad2: pad2,
    parseMoneyInput: parseMoneyInput,
    fmtMoney: fmtMoney,
    fmtMoneyShort: fmtMoneyShort,
    todayISO: todayISO,
    expenseDisplayStatus: expenseDisplayStatus,
    expenseStatusLabel: expenseStatusLabel,
    countAlerts: countAlerts,
    urgentExpenses: urgentExpenses,
    safePercent: safePercent,
    fmtPercent: fmtPercent,
    currentMonthKey: currentMonthKey,
    parseMonthKey: parseMonthKey,
    isValidMonthKey: isValidMonthKey,
    addMonths: addMonths,
    daysInMonth: daysInMonth,
    clampDay: clampDay,
    monthDateString: monthDateString,
    formatDateBR: formatDateBR,
    monthLabelShort: monthLabelShort,
    monthLabelLong: monthLabelLong,
    monthLabelShortLower: monthLabelShortLower,
    createEmptyState: createEmptyState,
    normalizeState: normalizeState,
    categoryById: categoryById,
    countCategoryLinks: countCategoryLinks,
    detachCategory: detachCategory,
    getMonth: getMonth,
    ensureMonth: ensureMonth,
    monthTotals: monthTotals,
    monthTotalsByKey: monthTotalsByKey,
    savedBalance: savedBalance,
    totalMonthlyRecurringRevenues: totalMonthlyRecurringRevenues,
    generateRecurringRevenues: generateRecurringRevenues,
    applyAutoClose: applyAutoClose,
    closeMonth: closeMonth,
    reopenMonth: reopenMonth,
    pendingExpenses: pendingExpenses
  };
})();
