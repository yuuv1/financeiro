/* ============================================================================
   CASHFLOW — FLUXO DE CAIXA (js/ui-cashflow.js) — ETAPA 04
   ----------------------------------------------------------------------------
   Aba Fluxo de Caixa (ref-fluxo-de-caixa.png):
   - KPIs compactos (Receita Total, Total Despesas, Saldo do Mês, Saldo Economizado)
   - filtros por status (Todas/Pendentes/Atrasadas/Pagas), busca e categoria
   - ordenação por select "Ordenar por:" e pelos cabeçalhos da tabela
   - tabela de lançamentos com ação rápida "✓ Pagar" (1 clique, data de hoje)
   - rodapé dinâmico "Exibindo X lançamentos • Total listado: R$ Y"
   - exportação CSV pt-BR compartilhada (CashFlow.exportCSV)
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;

  var ICON_PENCIL = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
  var ICON_TRASH = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/></svg>';
  var ICON_NOTE = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M9 13h6M9 17h4"/></svg>';
  var ICON_WALLET = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.3" fill="currentColor" stroke="none"/></svg>';

  /* Opções do select "Ordenar por:" (rótulos exatos) + rótulo curto colapsado. */
  var SORT_OPTIONS = [
    { key: "due", dir: "asc", label: "Vencimento (mais próximo → mais distante)", short: "Vencimento" },
    { key: "due", dir: "desc", label: "Vencimento (decrescente)", short: "Vencimento (decrescente)" },
    { key: "paid", dir: "desc", label: "Data de Pagamento (mais recente → mais antiga)", short: "Data de Pagamento" },
    { key: "amount", dir: "desc", label: "Valor (maior → menor)", short: "Valor (maior → menor)" },
    { key: "amount", dir: "asc", label: "Valor (menor → maior)", short: "Valor (menor → maior)" },
    { key: "name", dir: "asc", label: "Descrição (A → Z)", short: "Descrição (A → Z)" },
    { key: "status", dir: "asc", label: "Status (Atrasadas → Pendentes → Pagas)", short: "Status (Atrasadas → Pendentes → Pagas)" }
  ];

  var ctx = null;
  var filterStatus = "all";   // all | pending | overdue | paid
  var query = "";
  var sortKey = "due";
  var sortDir = "asc";
  var catFilter = "all";      // all | none | <categoryId>

  function db() { return ctx.getDB(); }
  function money(v) { return S.fmtMoney(v, db().settings.privacyHidden); }
  function $(id) { return document.getElementById(id); }
  function activeKey() { return db().settings.activeMonth; }
  function modals() { return window.CashFlow.modals; }

  /* ------------------------------------------------------------- Utilidades */
  function withAlpha(hex, alpha) {
    var h = String(hex || "#6B7280").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16) || 0;
    var g = parseInt(h.slice(2, 4), 16) || 0;
    var b = parseInt(h.slice(4, 6), 16) || 0;
    return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
  }

  /** "Fixa" | "Avulsa" | "Parcela X/Y" (com flag de badge cinza). */
  function typeInfo(exp) {
    if (exp.installmentPlanId && exp.installmentNumber) {
      var total = exp.totalInstallments;
      if (!total) {
        var plan = (db().installmentPlans || []).filter(function (p) {
          return p.id === exp.installmentPlanId;
        })[0];
        total = plan ? plan.totalInstallments : "?";
      }
      return { badge: true, label: "Parcela " + exp.installmentNumber + "/" + total };
    }
    if (exp.recurringId) return { badge: false, label: "Fixa" };
    return { badge: false, label: "Avulsa" };
  }

  function statusRank(exp) {
    var st = S.expenseDisplayStatus(exp);
    return st === "overdue" ? 0 : st === "pending" ? 1 : 2;
  }

  function sortShortLabel(key, dir) {
    for (var i = 0; i < SORT_OPTIONS.length; i++) {
      if (SORT_OPTIONS[i].key === key && SORT_OPTIONS[i].dir === dir) return SORT_OPTIONS[i].short;
    }
    if (key === "due") return dir === "desc" ? "Vencimento (decrescente)" : "Vencimento";
    if (key === "paid") return dir === "asc" ? "Data de Pagamento (antiga → recente)" : "Data de Pagamento";
    if (key === "amount") return dir === "asc" ? "Valor (menor → maior)" : "Valor (maior → menor)";
    if (key === "name") return dir === "desc" ? "Descrição (Z → A)" : "Descrição (A → Z)";
    return dir === "desc" ? "Status (Pagas → Pendentes → Atrasadas)" : "Status (Atrasadas → Pendentes → Pagas)";
  }

  /* ------------------------------------------------- Filtro + ordenação */
  function visibleItems() {
    var key = activeKey();
    var month = S.getMonth(db(), key);
    var q = query.trim().toLowerCase();
    var items = [];
    (month && month.expenses ? month.expenses : []).forEach(function (exp) {
      var st = S.expenseDisplayStatus(exp);
      if (filterStatus === "pending" && st !== "pending") return;
      if (filterStatus === "overdue" && st !== "overdue") return;
      if (filterStatus === "paid" && st !== "paid") return;
      if (q) {
        var name = String(exp.name || "").toLowerCase();
        var notes = String(exp.notes || "").toLowerCase();
        if (name.indexOf(q) < 0 && notes.indexOf(q) < 0) return;
      }
      if (catFilter === "none") {
        if (exp.categoryId) return;
      } else if (catFilter !== "all" && exp.categoryId !== catFilter) {
        return;
      }
      items.push({ monthKey: key, exp: exp });
    });

    var dir = sortDir === "desc" ? -1 : 1;
    items.sort(function (a, b) {
      var ea = a.exp, eb = b.exp, cmp = 0;
      if (sortKey === "name") {
        cmp = String(ea.name || "").localeCompare(String(eb.name || ""), "pt-BR");
      } else if (sortKey === "amount") {
        cmp = (ea.amount || 0) - (eb.amount || 0);
      } else if (sortKey === "paid") {
        cmp = String(ea.paymentDate || "9999-99-99").localeCompare(String(eb.paymentDate || "9999-99-99"));
      } else if (sortKey === "status") {
        cmp = statusRank(ea) - statusRank(eb);
      } else {
        cmp = String(ea.dueDate || "9999-99-99").localeCompare(String(eb.dueDate || "9999-99-99"));
      }
      if (!cmp) cmp = String(ea.dueDate || "").localeCompare(String(eb.dueDate || ""));
      if (!cmp) cmp = String(ea.name || "").localeCompare(String(eb.name || ""), "pt-BR");
      return dir * cmp;
    });
    return items;
  }

  /* ---------------------------------------------------------------- KPIs */
  function lastClosedMonthKey() {
    var data = db();
    var last = null;
    Object.keys(data.months).forEach(function (key) {
      if (data.months[key] && data.months[key].status === "closed" && (!last || key > last)) last = key;
    });
    return last || data.settings.lastClosedMonth || null;
  }

  function renderKPIs() {
    var data = db();
    var key = activeKey();
    var totals = S.monthTotalsByKey(data, key);
    var saved = S.savedBalance(data);
    var lastClosed = lastClosedMonthKey();

    $("fluxoKpiReceita").textContent = money(totals.revenues);
    $("fluxoKpiDespesas").textContent = money(totals.expenses);
    var saldoEl = $("fluxoKpiSaldo");
    saldoEl.textContent = money(totals.balance);
    saldoEl.parentNode.classList.toggle("is-negative", totals.balance < 0);
    $("fluxoKpiSaved").textContent = money(saved);
    $("fluxoKpiSavedSub").textContent = lastClosed
      ? "Acumulado até " + S.monthLabelShort(lastClosed)
      : "Aguardando o primeiro mês fechado";
    $("fluxoMonthLabel").textContent = "Mês: " + S.monthLabelShort(key);
    var shortEl = $("fluxoMonthLabelShort");
    if (shortEl) shortEl.textContent = S.monthLabelShort(key);
  }

  /* --------------------------------------------------------------- Tabela */
  function rowHTML(item) {
    var exp = item.exp;
    var data = db();
    var cat = S.categoryById(data, exp.categoryId);
    var type = typeInfo(exp);
    var st = S.expenseDisplayStatus(exp);

    var statusPill = st === "paid"
      ? '<span class="fluxo-status fluxo-status--paid">Pago ✓</span>'
      : st === "overdue"
        ? '<span class="fluxo-status fluxo-status--overdue">Atrasado ⚠</span>'
        : '<span class="fluxo-status fluxo-status--pending">Pendente</span>';

    var editBtn = '<button class="row-icon-btn" data-action="edit" title="Editar" aria-label="Editar">' + ICON_PENCIL + "</button>";
    var actions = st === "paid"
      ? editBtn + '<button class="row-icon-btn row-icon-btn--danger" data-action="delete" title="Excluir" aria-label="Excluir">' + ICON_TRASH + "</button>"
      : '<button class="pay-btn" data-action="pay" title="Marcar como paga">✓ Pagar</button>' + editBtn;

    var notesHint = exp.notes
      ? '<span class="notes-hint" title="' + S.escapeHtml(exp.notes) + '">' + ICON_NOTE + "</span>"
      : "";

    return '<tr class="fluxo-row" data-id="' + S.escapeHtml(exp.id) + '">' +
      '<td class="fluxo-td-name">' + S.escapeHtml(exp.name) + notesHint + "</td>" +
      '<td><span class="fluxo-cat" style="background:' + withAlpha(cat.color, 0.13) +
        ";color:" + S.escapeHtml(cat.color) + '"><span class="dot" style="background:' +
        S.escapeHtml(cat.color) + '"></span>' + S.escapeHtml(cat.name) + "</span></td>" +
      "<td>" + (type.badge
        ? '<span class="type-badge">' + S.escapeHtml(type.label) + "</span>"
        : '<span class="type-plain">' + S.escapeHtml(type.label) + "</span>") + "</td>" +
      "<td>" + S.formatDateBR(exp.dueDate) + "</td>" +
      "<td>" + (exp.paymentDate ? S.formatDateBR(exp.paymentDate) : "-") + "</td>" +
      '<td class="fluxo-td-value">' + money(exp.amount) + "</td>" +
      "<td>" + statusPill + "</td>" +
      '<td class="fluxo-td-actions"><span class="fluxo-actions">' + actions + "</span></td>" +
      "</tr>";
  }

  /* ------------------------------------------------- Cards empilhados (mobile) */
  function cardHTML(item) {
    var exp = item.exp;
    var data = db();
    var cat = S.categoryById(data, exp.categoryId);
    var type = typeInfo(exp);
    var st = S.expenseDisplayStatus(exp);

    var statusPill = st === "paid"
      ? '<span class="fluxo-status fluxo-status--paid">Pago ✓</span>'
      : st === "overdue"
        ? '<span class="fluxo-status fluxo-status--overdue">Atrasado ⚠</span>'
        : '<span class="fluxo-status fluxo-status--pending">Pendente</span>';

    var tag = type.badge ? String(type.label).replace("Parcela ", "") : type.label;
    var dueText = st === "paid" && exp.paymentDate
      ? "Pago em " + S.formatDateBR(exp.paymentDate).slice(0, 5)
      : "Venc. " + S.formatDateBR(exp.dueDate).slice(0, 5);

    return '<article class="cf-card" data-id="' + S.escapeHtml(exp.id) + '">' +
      '<div class="cf-card__row1">' +
        '<span class="cf-card__name">' + S.escapeHtml(exp.name) + "</span>" +
        '<span class="cf-card__value">' + money(exp.amount) + "</span>" +
      "</div>" +
      '<div class="cf-card__row2">' +
        '<span class="cf-card__cat"><span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
          S.escapeHtml(cat.name) + ' <span class="type-badge">' + S.escapeHtml(tag) + "</span></span>" +
        '<span class="cf-card__due">' + dueText + "</span>" +
      "</div>" +
      '<div class="cf-card__row3">' + statusPill +
        (st === "paid" ? "" : '<button class="pay-btn cf-card__pay" data-action="pay" title="Marcar como paga">✓ Pagar</button>') +
      "</div>" +
    "</article>";
  }

  function renderRows() {
    var items = visibleItems();
    var body = $("fluxoTableBody");
    body.innerHTML = items.map(rowHTML).join("");

    var cards = $("fluxoCards");
    if (cards) cards.innerHTML = items.map(cardHTML).join("");

    var hasRows = items.length > 0;
    $("fluxoTableWrap").hidden = !hasRows;
    $("fluxoFooter").hidden = !hasRows;
    $("fluxoEmpty").hidden = hasRows;

    var total = 0;
    items.forEach(function (item) {
      if (typeof item.exp.amount === "number" && isFinite(item.exp.amount)) total += item.exp.amount;
    });
    $("fluxoFooter").innerHTML =
      '<span class="hide-mobile">Exibindo <strong>' + items.length + "</strong> " +
      (items.length === 1 ? "lançamento" : "lançamentos") +
      " • Total listado: <strong>" + money(total) + "</strong></span>" +
      '<span class="only-mobile"><strong>' + items.length + "</strong> exibidos · Total: <strong>" +
      money(total) + "</strong></span>";

    // Setinhas de ordenação no cabeçalho
    document.querySelectorAll(".fluxo-th").forEach(function (th) {
      var arrow = th.querySelector(".fluxo-th-arrow");
      if (!arrow) return;
      if (th.getAttribute("data-sort") === sortKey) {
        arrow.textContent = sortDir === "asc" ? "▲" : "▼";
      } else {
        arrow.textContent = "";
      }
    });
  }

  function renderFilterControls() {
    document.querySelectorAll("#fluxoStatusPills .fluxo-pill").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-status") === filterStatus);
    });

    // Categorias (Todas + cadastradas + Sem categoria)
    var select = $("fluxoCatSelect");
    var options = ['<option value="all">Todas</option>'];
    db().categories.forEach(function (c) {
      options.push('<option value="' + S.escapeHtml(c.id) + '">' + S.escapeHtml(c.name) + "</option>");
    });
    options.push('<option value="none">Sem categoria</option>');
    select.innerHTML = options.join("");
    if ([].some.call(select.options, function (o) { return o.value === catFilter; })) {
      select.value = catFilter;
    } else {
      catFilter = "all";
      select.value = "all";
    }

    // Ordenação: rótulo colapsado + marca de checagem no menu
    $("fluxoSortValue").textContent = sortShortLabel(sortKey, sortDir);
    document.querySelectorAll("#fluxoSortMenu [data-sort]").forEach(function (btn) {
      var parts = btn.getAttribute("data-sort").split("-");
      var active = parts[0] === sortKey && parts[1] === sortDir;
      btn.classList.toggle("is-active", active);
      var check = btn.querySelector(".dd-check");
      if (check) check.hidden = !active;
    });
  }

  /* ---------------------------------------------------------- Render geral */
  function render(context) {
    if (context) ctx = context;
    if (!ctx) return;
    renderKPIs();
    renderFilterControls();
    renderRows();
  }

  /* ------------------------------------------------------- Ações da tabela */
  function findExpense(id) {
    var month = S.getMonth(db(), activeKey());
    return (month && month.expenses ? month.expenses : []).filter(function (e) {
      return e.id === id;
    })[0] || null;
  }

  function markPaid(id) {
    var month = S.ensureMonth(db(), activeKey());
    var exp = (month.expenses || []).filter(function (e) { return e.id === id; })[0];
    if (!exp || exp.status === "paid") return;
    exp.status = "paid";
    exp.paymentDate = S.todayISO();
    ctx.save();
    ctx.refresh();
    ctx.toast("Despesa \"" + exp.name + "\" marcada como paga.", "ok");
    if (month.status === "closed") {
      ctx.toast("Mês fechado: o Saldo Economizado será recalculado automaticamente.", "ok");
    }
  }

  function deleteRow(id) {
    modals().deleteExpenseWithUndo(activeKey(), id);
    if (S.getMonth(db(), activeKey()).status === "closed") {
      ctx.toast("Mês fechado: o Saldo Economizado será recalculado automaticamente.", "ok");
    }
  }

  /* -------------------------------- Bottom sheet de filtros/ordenação (mobile) */
  var ICON_X_SHEET = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  function openFilterSheet() {
    var sortOpts = SORT_OPTIONS.map(function (o) {
      var active = o.key === sortKey && o.dir === sortDir;
      return '<option value="' + o.key + "-" + o.dir + '"' + (active ? " selected" : "") + ">" +
        S.escapeHtml(o.label) + "</option>";
    }).join("");
    var catOpts = ['<option value="all"' + (catFilter === "all" ? " selected" : "") + ">Todas</option>"];
    db().categories.forEach(function (c) {
      catOpts.push('<option value="' + S.escapeHtml(c.id) + '"' + (catFilter === c.id ? " selected" : "") +
        ">" + S.escapeHtml(c.name) + "</option>");
    });
    catOpts.push('<option value="none"' + (catFilter === "none" ? " selected" : "") + ">Sem categoria</option>");

    var html =
      '<div class="modal-card__head">' +
        "<div><h2 class=\"modal-card__title\">Filtrar e Ordenar</h2>" +
        '<p class="modal-card__sub">Ajuste a ordenação e a categoria</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X_SHEET + "</button>" +
      "</div>" +
      '<div class="modal-card__body sheet-fields">' +
        '<label class="field-label" for="fluxoSheetSort">Ordenar por</label>' +
        '<select class="input" id="fluxoSheetSort">' + sortOpts + "</select>" +
        '<label class="field-label" for="fluxoSheetCat">Categoria</label>' +
        '<select class="input" id="fluxoSheetCat">' + catOpts.join("") + "</select>" +
      "</div>" +
      '<div class="modal-card__actions modal-card__actions--spread">' +
        '<button class="btn btn-secondary" type="button" id="fluxoSheetClear">Limpar filtros</button>' +
        '<button class="btn btn-primary" type="button" id="fluxoSheetDone">Concluído</button>' +
      "</div>";

    ctx.openModal(html, {});

    $("fluxoSheetSort").addEventListener("change", function () {
      var parts = this.value.split("-");
      sortDir = parts.pop();
      sortKey = parts.join("-");
      renderFilterControls();
      renderRows();
    });
    $("fluxoSheetCat").addEventListener("change", function () {
      catFilter = this.value;
      renderFilterControls();
      renderRows();
    });
    $("fluxoSheetClear").addEventListener("click", function () {
      filterStatus = "all";
      query = "";
      catFilter = "all";
      sortKey = "due";
      sortDir = "asc";
      var input = $("fluxoSearchInput");
      if (input) input.value = "";
      renderFilterControls();
      renderRows();
      ctx.closeModal();
    });
    $("fluxoSheetDone").addEventListener("click", function () { ctx.closeModal(); });
  }

  /* ----------------------------------------------------------- CSV (pt-BR) */
  function csvEscape(val) {
    var s = String(val == null ? "" : val);
    if (s.indexOf(";") >= 0 || s.indexOf('"') >= 0 || s.indexOf("\n") >= 0 || s.indexOf("\r") >= 0) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function amountBR(v) {
    var n = typeof v === "number" && isFinite(v) ? v : 0;
    return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /**
   * Exportação CSV compartilhada (pt-BR, separador ";", BOM UTF-8):
   * colunas Mês;Descrição;Categoria;Tipo/Parcela;Vencimento;Data Pagamento;
   * Valor (R$);Status;Observações. Arquivo: cashflow-YYYY-MM.csv.
   * @param {string} monthKey mês "YYYY-MM"
   * @param {Array=} optionalItems lista opcional de {monthKey, expense} ou despesas
   */
  function exportCSV(monthKey, optionalItems) {
    var data = ctx.getDB();
    var rows = [];
    if (Array.isArray(optionalItems)) {
      optionalItems.forEach(function (item) {
        if (item && item.exp) rows.push({ monthKey: item.monthKey || monthKey, exp: item.exp });
        else if (item) rows.push({ monthKey: monthKey, exp: item });
      });
    } else {
      var month = S.getMonth(data, monthKey);
      (month && month.expenses ? month.expenses : []).forEach(function (exp) {
        rows.push({ monthKey: monthKey, exp: exp });
      });
      rows.sort(function (a, b) {
        return String(a.exp.dueDate || "").localeCompare(String(b.exp.dueDate || ""));
      });
    }

    var lines = ["Mês;Descrição;Categoria;Tipo/Parcela;Vencimento;Data Pagamento;Valor (R$);Status;Observações"];
    rows.forEach(function (row) {
      var exp = row.exp;
      lines.push([
        csvEscape(S.monthLabelShort(row.monthKey)),
        csvEscape(exp.name),
        csvEscape(S.categoryById(data, exp.categoryId).name),
        csvEscape(typeInfo(exp).label),
        csvEscape(S.formatDateBR(exp.dueDate)),
        csvEscape(exp.paymentDate ? S.formatDateBR(exp.paymentDate) : ""),
        csvEscape(amountBR(exp.amount)),
        csvEscape(S.expenseStatusLabel(exp)),
        csvEscape(exp.notes || "")
      ].join(";"));
    });

    var text = "\uFEFF" + lines.join("\r\n");
    var fileKey = S.isValidMonthKey(monthKey) ? monthKey : S.currentMonthKey();
    window.CashFlow.storage.downloadFile("cashflow-" + fileKey + ".csv", text, "text/csv");
  }

  /* ----------------------------------------------------------------- Bind */
  function bind(getCtxFn) {
    ctx = getCtxFn();

    // Pílulas de status
    document.querySelectorAll("#fluxoStatusPills .fluxo-pill").forEach(function (btn) {
      btn.addEventListener("click", function () {
        filterStatus = btn.getAttribute("data-status");
        render();
      });
    });

    // Busca em tempo real (nome + observação)
    var search = $("fluxoSearchInput");
    search.addEventListener("input", function () {
      query = search.value;
      renderFilterControls();
      renderRows();
    });

    // Filtro de categoria
    $("fluxoCatSelect").addEventListener("change", function () {
      catFilter = $("fluxoCatSelect").value;
      renderRows();
    });

    // Select "Ordenar por:" (menu customizado com os rótulos exatos)
    var sortBtn = $("fluxoSortBtn");
    var sortMenu = $("fluxoSortMenu");
    sortBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      sortMenu.hidden = !sortMenu.hidden;
    });
    sortMenu.querySelectorAll("[data-sort]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var parts = btn.getAttribute("data-sort").split("-");
        sortKey = parts[0];
        sortDir = parts[1];
        sortMenu.hidden = true;
        renderFilterControls();
        renderRows();
      });
    });
    document.addEventListener("click", function (event) {
      if (!sortMenu.hidden && !event.target.closest("#fluxoSortBtn") && !event.target.closest("#fluxoSortMenu")) {
        sortMenu.hidden = true;
      }
    });

    // Clique nos cabeçalhos ordenáveis (alterna ascendente/descendente)
    document.querySelectorAll(".fluxo-th").forEach(function (th) {
      th.addEventListener("click", function () {
        var key = th.getAttribute("data-sort");
        if (!key) return;
        if (sortKey === key) {
          sortDir = sortDir === "asc" ? "desc" : "asc";
        } else {
          sortKey = key;
          sortDir = (key === "paid" || key === "amount") ? "desc" : "asc";
        }
        renderFilterControls();
        renderRows();
      });
    });

    // Linhas: ✓ Pagar (1 clique), editar/excluir e popup ao clicar na linha
    $("fluxoTableBody").addEventListener("click", function (event) {
      var actionBtn = event.target.closest("[data-action]");
      var row = event.target.closest(".fluxo-row");
      if (!row) return;
      var id = row.getAttribute("data-id");
      if (actionBtn) {
        event.stopPropagation();
        var action = actionBtn.getAttribute("data-action");
        if (action === "pay") markPaid(id);
        else if (action === "delete") deleteRow(id);
        else if (action === "edit") modals().openExpenseEditor(id, activeKey());
        return;
      }
      modals().openExpenseEditor(id, activeKey());
    });

    // Estado vazio: limpar filtros
    $("fluxoClearFilters").addEventListener("click", function () {
      filterStatus = "all";
      query = "";
      catFilter = "all";
      sortKey = "due";
      sortDir = "asc";
      $("fluxoSearchInput").value = "";
      render();
    });

    // Exportar CSV do mês ativo
    // Bottom sheet de filtros (mobile) + cards empilhados (mobile)
    var filterSheetBtn = $("btnFluxoFilterSheet");
    if (filterSheetBtn) filterSheetBtn.addEventListener("click", function () { openFilterSheet(); });

    var cardsWrap = $("fluxoCards");
    if (cardsWrap) cardsWrap.addEventListener("click", function (event) {
      var card = event.target.closest(".cf-card");
      if (!card) return;
      var id = card.getAttribute("data-id");
      if (event.target.closest('[data-action="pay"]')) {
        event.stopPropagation();
        markPaid(id);
      } else {
        modals().openExpenseEditor(id, activeKey());
      }
    });

    $("btnExportCSVFluxo").addEventListener("click", function () {
      exportCSV(activeKey());
      ctx.toast("CSV exportado.", "ok");
    });

    // Mês sincronizado com o mês ativo global (picker + setas)
    var monthInput = $("fluxoMonthInput");
    function openPicker() {
      try {
        if (typeof monthInput.showPicker === "function") monthInput.showPicker();
        else monthInput.click();
      } catch (e) {
        monthInput.click();
      }
    }
    $("fluxoMonthPicker").addEventListener("click", openPicker);
    monthInput.addEventListener("change", function () {
      if (S.isValidMonthKey(monthInput.value)) ctx.setActiveMonth(monthInput.value);
    });
    $("fluxoPrevMonth").addEventListener("click", function () {
      ctx.setActiveMonth(S.addMonths(activeKey(), -1));
    });
    $("fluxoNextMonth").addEventListener("click", function () {
      ctx.setActiveMonth(S.addMonths(activeKey(), 1));
    });
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.uiCashflow = {
    bind: bind,
    render: render,
    exportCSV: exportCSV
  };
  // Função utilitária compartilhada (usada também por Configurações).
  window.CashFlow.exportCSV = exportCSV;
})();
