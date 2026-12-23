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

  /**
   * Percentual no padrão das referências MOBILE (ref-mobile-*.png):
   * valores a partir de 10% aparecem arredondados ("65%", "114%"); abaixo de
   * 10% mantêm uma casa decimal ("9,6%"). Só muda o texto — o desktop continua
   * usando fmtPercent.
   */
  function fmtPercentMobile(p) {
    var v = isFiniteNumber(p) ? p : 0;
    var abs = Math.abs(v);
    var sign = v < 0 ? "-" : "";
    var text;
    if (abs >= 10) {
      text = String(Math.round(abs));
    } else {
      text = String(Math.round(abs * 10) / 10).replace(".", ",");
      if (/,0$/.test(text)) text = text.slice(0, -2);   // "9,0%" → "9%"
    }
    return sign + text + "%";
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

  /**
   * Trava de dias 29/30/31: ajusta o dia desejado para o último dia válido
   * do mês (31 em Fev/2026 -> 28; em Abr -> 30). O dayOfMonth original do
   * modelo recorrente NÃO é alterado — meses futuros voltam ao dia cheio.
   * @param {number} year @param {number} month (1-12) @param {number} desiredDay
   * @returns {number} dia válido (1..último dia do mês)
   */
  function clampDueDate(year, month, desiredDay) {
    var y = parseInt(year, 10);
    var m = parseInt(month, 10);
    var d = parseInt(desiredDay, 10);
    if (!isFinite(y)) y = new Date().getFullYear();
    if (!isFinite(m) || m < 1 || m > 12) m = 1;
    if (!isFinite(d) || d < 1) d = 1;
    var lastDay = new Date(y, m, 0).getDate();
    return Math.min(d, lastDay);
  }

  function clampDay(key, day) {
    var p = parseMonthKey(key);
    if (!p) return clampDueDate(0, 1, day);
    return clampDueDate(p.year, p.month, day);
  }

  /** Diferença em meses entre duas chaves "YYYY-MM" (b - a). */
  function monthDiff(aKey, bKey) {
    var a = parseMonthKey(aKey);
    var b = parseMonthKey(bKey);
    if (!a || !b) return 0;
    return (b.year - a.year) * 12 + (b.month - a.month);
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
        activeMonth: currentMonthKey(),
        theme: "system"          // "light" | "dark" | "system" (Aparência)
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
      var theme = String(data.settings.theme || "");
      db.settings.theme = (theme === "light" || theme === "dark") ? theme : "system";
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
      if (!Array.isArray(m.skippedRecurringIds)) m.skippedRecurringIds = [];
      if (!Array.isArray(m.skippedInstallmentNumbers)) m.skippedInstallmentNumbers = [];
    });

    // Saneia modelos recorrentes/parcelamentos vindos de backup.
    db.recurringExpenses = db.recurringExpenses.filter(function (t) { return t && typeof t === "object"; })
      .map(function (t) {
        t.amount = isFiniteNumber(t.amount) ? t.amount : 0;
        t.dayOfMonth = clampDueDate(2026, 1, t.dayOfMonth || 1);
        t.active = t.active !== false;
        if (!isValidMonthKey(t.startMonth)) t.startMonth = db.settings.activeMonth;
        if (typeof t.notes !== "string") t.notes = "";
        return t;
      });
    db.recurringRevenues = db.recurringRevenues.filter(function (t) { return t && typeof t === "object"; })
      .map(function (t) {
        t.amount = isFiniteNumber(t.amount) ? t.amount : 0;
        t.dayOfMonth = clampDueDate(2026, 1, t.dayOfMonth || 1);
        t.active = t.active !== false;
        if (!isValidMonthKey(t.startMonth)) t.startMonth = db.settings.activeMonth;
        return t;
      });
    db.installmentPlans = db.installmentPlans.filter(function (p) { return p && typeof p === "object"; })
      .map(function (p) {
        p.totalAmount = isFiniteNumber(p.totalAmount) ? p.totalAmount : 0;
        p.totalInstallments = Math.max(1, parseInt(p.totalInstallments, 10) || 1);
        p.dueDay = clampDueDate(2026, 1, p.dueDay || 10);
        if (!isValidMonthKey(p.startMonth)) p.startMonth = db.settings.activeMonth;
        if (typeof p.notes !== "string") p.notes = "";
        if (p.activeUntilNumber != null) {
          p.activeUntilNumber = Math.max(0, parseInt(p.activeUntilNumber, 10) || 0);
        }
        return p;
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
      db.months[key] = {
        key: key, status: "open", revenues: [], expenses: [],
        skippedRecurringIds: [], skippedInstallmentNumbers: []
      };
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

  /** Gera as despesas fixas ativas do mês (sem duplicar, respeitando skipped). */
  function generateRecurringExpenses(db, key) {
    var month = ensureMonth(db, key);
    if (month.status === "closed") return 0;
    if (!Array.isArray(month.skippedRecurringIds)) month.skippedRecurringIds = [];
    var created = 0;
    (db.recurringExpenses || []).forEach(function (item) {
      if (!item.active) return;
      if (item.startMonth && item.startMonth > key) return;
      if (month.skippedRecurringIds.indexOf(item.id) >= 0) return;
      var exists = (month.expenses || []).some(function (e) { return e.recurringId === item.id; });
      if (exists) return;
      month.expenses.push({
        id: uid("exp"), name: item.name, categoryId: item.categoryId || null,
        amount: isFiniteNumber(item.amount) ? item.amount : 0,
        dueDate: monthDateString(key, item.dayOfMonth || 1),
        status: "pending", paymentDate: null, notes: item.notes || "",
        recurringId: item.id, installmentPlanId: null, installmentNumber: null,
        totalInstallments: null, isOverridden: false
      });
      created++;
    });
    month.expenses.sort(function (a, b) {
      return String(a.dueDate || "").localeCompare(String(b.dueDate || ""));
    });
    return created;
  }

  /**
   * Valor da parcela N (1-based) com arredondamento exato em centavos:
   * a última parcela absorve o resto para a soma ser idêntica ao total.
   */
  function installmentAmount(plan, number) {
    var n = Math.max(1, parseInt(plan && plan.totalInstallments, 10) || 1);
    var totalCents = Math.round((isFiniteNumber(plan && plan.totalAmount) ? plan.totalAmount : 0) * 100);
    var baseCents = Math.floor(totalCents / n);
    var remainder = totalCents - baseCents * n;
    var cents = number >= n ? baseCents + remainder : baseCents;
    return cents / 100;
  }

  function installmentValues(plan) {
    var values = [];
    var n = Math.max(1, parseInt(plan && plan.totalInstallments, 10) || 1);
    for (var i = 1; i <= n; i++) values.push(installmentAmount(plan, i));
    return values;
  }

  function planInstances(db, planId) {
    var found = [];
    Object.keys(db.months).sort().forEach(function (key) {
      (db.months[key].expenses || []).forEach(function (exp) {
        if (exp.installmentPlanId === planId) found.push({ monthKey: key, expense: exp });
      });
    });
    return found;
  }

  /**
   * Progresso de um parcelamento na competência de referência:
   * decorridas = parcelas cujo mês já chegou (1ª parcela conta como 1).
   */
  function installmentProgress(db, plan, refKey) {
    var total = Math.max(1, parseInt(plan.totalInstallments, 10) || 1);
    var ref = isValidMonthKey(refKey) ? refKey : currentMonthKey();
    var byDate = monthDiff(plan.startMonth, ref) + 1;
    var elapsed = Math.max(0, Math.min(total, byDate));
    if (plan.activeUntilNumber != null) {
      elapsed = Math.min(elapsed, Math.max(0, plan.activeUntilNumber));
    }
    var paidSum = 0;
    for (var i = 1; i <= elapsed; i++) paidSum += installmentAmount(plan, i);
    var instances = planInstances(db, plan.id);
    var allPaid = instances.length > 0 &&
      instances.every(function (inst) { return inst.expense.status === "paid"; });
    var finishedByDate = byDate >= total;
    return {
      elapsed: elapsed,
      total: total,
      percent: total > 0 ? (elapsed / total) * 100 : 0,
      currentNumber: elapsed >= 1 ? elapsed : 1,
      currentAmount: elapsed >= 1 ? installmentAmount(plan, elapsed) : installmentAmount(plan, 1),
      remainingAmount: Math.max(0, (isFiniteNumber(plan.totalAmount) ? plan.totalAmount : 0) - paidSum),
      finished: finishedByDate || (plan.activeUntilNumber != null && byDate > plan.activeUntilNumber),
      quitada: finishedByDate && allPaid,
      activeInRef: elapsed >= 1 && byDate <= total &&
        !(plan.activeUntilNumber != null && byDate > plan.activeUntilNumber)
    };
  }

  /** Gera a parcela vigente do mês para cada plano (sem duplicar/skip). */
  function generateInstallments(db, key) {
    var month = ensureMonth(db, key);
    if (month.status === "closed") return 0;
    if (!Array.isArray(month.skippedInstallmentNumbers)) month.skippedInstallmentNumbers = [];
    var created = 0;
    (db.installmentPlans || []).forEach(function (plan) {
      var number = monthDiff(plan.startMonth, key) + 1;
      var total = Math.max(1, parseInt(plan.totalInstallments, 10) || 1);
      if (number < 1 || number > total) return;
      if (plan.activeUntilNumber != null && number > plan.activeUntilNumber) return;
      if (month.skippedInstallmentNumbers.indexOf(number) >= 0) return;
      var exists = (month.expenses || []).some(function (e) {
        return e.installmentPlanId === plan.id && e.installmentNumber === number;
      });
      if (exists) return;
      month.expenses.push({
        id: uid("exp"), name: plan.name, categoryId: plan.categoryId || null,
        amount: installmentAmount(plan, number),
        dueDate: monthDateString(key, plan.dueDay || 10),
        status: "pending", paymentDate: null, notes: plan.notes || "",
        recurringId: null, installmentPlanId: plan.id, installmentNumber: number,
        totalInstallments: total, isOverridden: false
      });
      created++;
    });
    month.expenses.sort(function (a, b) {
      return String(a.dueDate || "").localeCompare(String(b.dueDate || ""));
    });
    return created;
  }

  /** Gera receitas fixas + despesas fixas + parcelas do mês (se aberto). */
  function generateAllRecurring(db, key) {
    var month = ensureMonth(db, key);
    if (month.status === "closed") return 0;
    return generateRecurringRevenues(db, key) +
      generateRecurringExpenses(db, key) +
      generateInstallments(db, key);
  }

  /**
   * Sincroniza instâncias já lançadas de uma despesa fixa a partir do
   * template, apenas em meses ABERTOS (fechados nunca são alterados).
   * fromKey limita a partir de qual mês; force inclui sobrescritas locais.
   */
  function syncRecurringInstances(db, template, fromKey, force) {
    var updated = 0;
    Object.keys(db.months).sort().forEach(function (key) {
      var month = db.months[key];
      if (!month || month.status !== "open") return;
      if (fromKey && key < fromKey) return;
      (month.expenses || []).forEach(function (exp) {
        if (exp.recurringId !== template.id) return;
        if (exp.isOverridden && !force) return;
        exp.name = template.name;
        exp.categoryId = template.categoryId || null;
        exp.amount = isFiniteNumber(template.amount) ? template.amount : 0;
        exp.dueDate = monthDateString(key, template.dayOfMonth || 1);
        exp.notes = template.notes || "";
        updated++;
      });
    });
    return updated;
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
    fmtPercentMobile: fmtPercentMobile,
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
    clampDueDate: clampDueDate,
    monthDiff: monthDiff,
    generateRecurringRevenues: generateRecurringRevenues,
    generateRecurringExpenses: generateRecurringExpenses,
    installmentAmount: installmentAmount,
    installmentValues: installmentValues,
    installmentProgress: installmentProgress,
    planInstances: planInstances,
    generateInstallments: generateInstallments,
    generateAllRecurring: generateAllRecurring,
    syncRecurringInstances: syncRecurringInstances,
    applyAutoClose: applyAutoClose,
    closeMonth: closeMonth,
    reopenMonth: reopenMonth,
    pendingExpenses: pendingExpenses
  };
})();
