/* ============================================================================
   CASHFLOW — DASHBOARD INÍCIO (js/ui-dashboard.js)
   ----------------------------------------------------------------------------
   Renderização completa da aba Início na Etapa 02:
   - faixa de estouro + 5 KPIs dinâmicos (variação, alertas atrasadas)
   - bloco mestre de blocos proporcionais (js/blocks.js) + legenda/filtro
   - carrossel de 5 cartões de mês (receita + pílula de status/estouro)
   - Planejamento de Despesas em tabela, com busca e sync com os blocos
   - Despesas Recorrentes (painel) e Linha do Tempo em barras por faixa
   A edição de despesas/receitas vive em js/modals.js.
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var ICON_TRASH = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/></svg>';
  var ICON_PENCIL = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
  var ICON_ALERT = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>';
  var ICON_WALLET = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.3" fill="currentColor" stroke="none"/></svg>';
  var ICON_CLIPBOARD = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="17" rx="2"/><rect x="9" y="2.5" width="6" height="3.5" rx="1"/><path d="M9.5 10h5M9.5 14h5"/></svg>';

  var ctx = null;
  var zoom = 1;
  var timelineZoom = 1;
  var timelineKey = null;
  var selectedExpenseId = null;
  var sidebarQuery = "";
  var filterHover = undefined;   // undefined | categoryId | null (Sem categoria)
  var filterLocked = undefined;

  function db() { return ctx.getDB(); }
  function money(v) { return S.fmtMoney(v, db().settings.privacyHidden); }
  function moneyShort(v) { return S.fmtMoneyShort(v, db().settings.privacyHidden); }
  function $(id) { return document.getElementById(id); }
  function activeKey() { return db().settings.activeMonth; }
  function activeMonth() { return S.ensureMonth(db(), activeKey()); }
  function modals() { return window.CashFlow.modals; }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function setSelectedExpense(id) {
    selectedExpenseId = id || null;
    if (!db()) return;
    renderBlocksArea(activeMonth());
    renderSidebar(activeMonth());
  }
  function getSelectedExpenseId() { return selectedExpenseId; }
  function setTimelineMonth(key) {
    timelineKey = key;
    renderTimeline();
  }

  /* ==================================================================== */
  function render(context) {
    ctx = context;
    var data = db();
    var key = activeKey();
    var month = activeMonth();
    var totals = S.monthTotals(month);
    var alerts = S.countAlerts(data, key);
    var pctUsed = S.safePercent(totals.expenses, totals.revenues);
    var isOverflow = totals.expenses > totals.revenues && totals.expenses > 0;
    var hasExpenses = month.expenses.length > 0;
    var hasData = hasExpenses || month.revenues.length > 0;

    if (!timelineKey) timelineKey = key;
    if (selectedExpenseId &&
        !month.expenses.some(function (e) { return e.id === selectedExpenseId; })) {
      selectedExpenseId = null;
    }

    /* Faixa de estouro */
    var banner = $("overflowBanner");
    if (banner) {
      banner.hidden = !isOverflow;
      if (isOverflow) {
        var over = totals.expenses - totals.revenues;
        var pctText = totals.revenues > 0
          ? "(" + S.fmtPercent(S.safePercent(totals.expenses, totals.revenues)) + " da capacidade total)"
          : "(receita zerada)";
        banner.innerHTML = ICON_ALERT +
          '<span>Orçamento Estourado: As despesas excederam a receita em +' +
          S.escapeHtml(money(over)) + " " + pctText + "</span>";
      } else {
        banner.innerHTML = "";
      }
    }

    /* Layout: virgem = Etapa 01; preenchido = sidebar no topo (refs Etapa 02) */
    var homeTop = $("homeTop");
    if (homeTop) homeTop.classList.toggle("is-filled", hasData);

    /* KPIs */
    var monthInput = $("monthInput");
    if (monthInput) monthInput.value = key;

    $("kpiReceita").textContent = money(totals.revenues);

    var varPill = $("kpiReceitaVar");
    if (varPill) {
      var prevMonth = S.getMonth(data, S.addMonths(key, -1));
      var prevRevenue = prevMonth ? S.monthTotals(prevMonth).revenues : 0;
      if (!prevMonth || prevRevenue <= 0) {
        varPill.textContent = "--";
        varPill.className = "kpi-pill kpi-pill--gray";
        varPill.title = "Sem mês anterior para comparar";
      } else {
        var variation = ((totals.revenues - prevRevenue) / prevRevenue) * 100;
        var sign = variation > 0 ? "+" : "";
        varPill.textContent = sign + S.fmtPercent(variation);
        varPill.className = "kpi-pill " + (variation > 0 ? "kpi-pill--green" : variation < 0 ? "kpi-pill--red" : "kpi-pill--gray");
      }
    }

    $("kpiDespesas").textContent = money(totals.expenses);
    var despPct = $("kpiDespesasPct");
    if (despPct) {
      despPct.textContent = S.fmtPercent(pctUsed);
      despPct.className = "kpi-pill " + (pctUsed > 100 ? "kpi-pill--red" : "kpi-pill--gray");
    }

    $("kpiSaldo").textContent = money(totals.balance);
    var saldoPill = $("kpiSaldoPill");
    if (saldoPill) {
      if (totals.balance < 0) {
        saldoPill.textContent = "Negativo";
        saldoPill.className = "kpi-pill kpi-pill--red";
      } else {
        saldoPill.textContent = S.fmtPercent(S.safePercent(totals.balance, totals.revenues));
        saldoPill.className = "kpi-pill kpi-pill--green";
      }
    }

    $("kpiEconomizado").textContent = money(S.savedBalance(data));
    var savedSub = $("kpiEconomizadoSub");
    if (savedSub) {
      savedSub.textContent = month.status === "closed" ? "Acumula meses fechados" : "Não inclui mês atual";
    }

    var alertLabel = $("kpiAlertasLabel");
    if (alertLabel) alertLabel.textContent = hasExpenses ? "Alertas / Pendências" : "Alertas";
    $("kpiAlertas").textContent = !hasExpenses
      ? "0 Pendências"
      : alerts.overdue + (alerts.overdue === 1 ? " Atrasada" : " Atrasadas") + " • " +
        alerts.pending + (alerts.pending === 1 ? " Pendente" : " Pendentes");
    var alertPill = $("kpiAlertasPill");
    if (alertPill) {
      var totalAlerts = alerts.total;
      alertPill.hidden = totalAlerts === 0;
      if (totalAlerts > 0) {
        alertPill.innerHTML = ICON_ALERT + "<span>" + totalAlerts + "</span>";
        alertPill.className = "alert-count-pill " +
          (alerts.overdue > 0 ? "alert-count-pill--danger" : "alert-count-pill--warn");
      }
    }

    /* Legenda de capacidade */
    var caption = $("capacityCaption");
    if (caption) {
      if (!hasData) {
        caption.textContent = "Capacidade total de receita: " + money(totals.revenues) +
          " (" + S.fmtPercent(pctUsed) + ")";
      } else if (isOverflow) {
        caption.textContent = "Capacidade total de receita: " + money(totals.revenues) + " (100% Limite)";
      } else {
        caption.textContent = "Capacidade total de receita: " + money(totals.revenues) + " (100%)";
      }
    }

    renderBlocksArea(month);
    renderSidebar(month);
    renderMonthStrip();
    renderRecurringExpensesPanel();
    renderTimeline();
  }

  /* --------------------------------------------------------------- Blocos */
  function currentFilter() {
    return typeof filterHover !== "undefined" ? filterHover : filterLocked;
  }

  function renderBlocksArea(month) {
    var area = $("blocksArea");
    var legend = $("blocksLegend");
    if (!area) return;
    var totals = S.monthTotals(month);

    if (!month.revenues.length && !month.expenses.length) {
      area.innerHTML =
        '<div class="dashed-area">' +
          '<div class="dashed-area__icon">' + ICON_WALLET + "</div>" +
          '<p class="dashed-area__title">Nenhuma receita cadastrada neste mês</p>' +
          '<p class="dashed-area__text">Defina sua receita e crie categorias para visualizar os blocos proporcionais</p>' +
          '<div class="dashed-area__actions">' +
            '<button class="btn btn-primary btn-sm" id="btnAddRevenueEmpty" type="button">+ Adicionar Receita</button>' +
            '<button class="btn btn-secondary btn-sm" id="btnConfigCategoriesEmpty" type="button">Configurar Categorias</button>' +
          "</div>" +
        "</div>";
      if (legend) legend.innerHTML = "";
      var btnAdd = $("btnAddRevenueEmpty");
      if (btnAdd) btnAdd.addEventListener("click", function () { modals().openRevenueEditor(null, activeKey()); });
      var btnConfig = $("btnConfigCategoriesEmpty");
      if (btnConfig) btnConfig.addEventListener("click", function () { ctx.switchTab("configuracoes"); });
      return;
    }

    var prepared = month.expenses.map(function (exp) {
      var cat = S.categoryById(db(), exp.categoryId);
      return {
        id: exp.id, name: exp.name, amount: exp.amount,
        color: cat.color, categoryId: exp.categoryId, categoryName: cat.name,
        statusLabel: S.expenseStatusLabel(exp)
      };
    });

    var width = Math.max(280, (area.clientWidth || 700) - 20); // desconta padding da caixa
    var result = window.CashFlow.blocks.layout({
      expenses: prepared, revenue: totals.revenues, width: width, zoom: zoom
    });

    var inner = window.CashFlow.blocks.renderHTML({
      result: result,
      money: function (v) { return money(v); },
      moneyShort: function (v) { return moneyShort(v); },
      fmtPct: S.fmtPercent,
      selectedId: selectedExpenseId,
      filterCategoryId: currentFilter()
    });

    if (!prepared.length && totals.revenues > 0) {
      inner += '<div class="blocks-area__hint">' +
        '<span>Nenhuma despesa lançada — todo o valor está livre.</span>' +
        '<button class="btn btn-secondary btn-sm" id="btnAddExpenseEmpty" type="button">+ Nova Despesa</button></div>';
    }
    area.innerHTML = inner;

    var btnExp = $("btnAddExpenseEmpty");
    if (btnExp) btnExp.addEventListener("click", function () { modals().openExpenseEditor(null, activeKey()); });

    renderLegend(prepared);
  }

  function renderLegend(prepared) {
    var legend = $("blocksLegend");
    if (!legend) return;
    var byCat = {};
    var order = [];
    prepared.forEach(function (item) {
      var key = item.categoryId || "__none__";
      if (!byCat[key]) {
        byCat[key] = { categoryId: item.categoryId, name: item.categoryName, color: item.color, total: 0 };
        order.push(key);
      }
      byCat[key].total += item.amount;
    });
    if (order.length < 2) { legend.innerHTML = ""; return; }

    var lockedKey = typeof filterLocked === "undefined" ? "" :
      (filterLocked === null ? "__none__" : String(filterLocked));

    legend.innerHTML = '<span class="legend__label">Categorias:</span>' + order.map(function (key) {
      var entry = byCat[key];
      var isActive = lockedKey === key;
      return '<button type="button" class="legend-chip' + (isActive ? " is-active" : "") +
        '" data-cat-filter="' + S.escapeHtml(key) + '" title="Destacar ' + S.escapeHtml(entry.name) + '">' +
        '<span class="dot" style="background:' + S.escapeHtml(entry.color) + '"></span>' +
        S.escapeHtml(entry.name) + ' <span class="legend-chip__value">' + S.escapeHtml(moneyShort(entry.total)) + "</span>" +
      "</button>";
    }).join("") +
    (lockedKey ? '<button type="button" class="legend-chip legend-chip--clear" data-cat-clear>Limpar filtro</button>' : "");
  }

  /* ------------------------------------------------- Planejamento (tabela) */
  function dueShort(iso) {
    var parts = String(iso || "").split("-");
    if (parts.length !== 3) return "—";
    var monthIdx = parseInt(parts[1], 10) - 1;
    return parts[2] + "/" + (S.MONTHS_SHORT[monthIdx] || "");
  }

  function renderSidebar(month) {
    var body = $("expensePlanningBody");
    if (!body) return;

    var btnRemove = $("btnRemoveSelected");
    var btnClear = $("btnClearMonth");
    if (btnRemove) btnRemove.disabled = !selectedExpenseId;
    if (btnClear) btnClear.disabled = !month.expenses.length;

    if (!month.expenses.length) {
      body.innerHTML =
        '<div class="empty-state">' +
          '<span aria-hidden="true">' + ICON_CLIPBOARD + "</span>" +
          '<p class="empty-state__title">Nenhuma despesa lançada</p>' +
          '<p class="empty-state__text">Adicione despesas para planejar seu mês</p>' +
        "</div>";
      return;
    }

    var q = sidebarQuery.trim().toLowerCase();
    var filtered = month.expenses.filter(function (exp) {
      if (!q) return true;
      var cat = S.categoryById(db(), exp.categoryId);
      return String(exp.name).toLowerCase().indexOf(q) >= 0 ||
        String(cat.name).toLowerCase().indexOf(q) >= 0 ||
        String(exp.notes || "").toLowerCase().indexOf(q) >= 0;
    }).slice().sort(function (a, b) {
      var byDate = String(a.dueDate || "").localeCompare(String(b.dueDate || ""));
      if (byDate !== 0) return byDate;
      if (b.amount !== a.amount) return b.amount - a.amount;
      return String(a.name).localeCompare(String(b.name), "pt-BR");
    });

    if (!filtered.length) {
      body.innerHTML =
        '<div class="empty-state empty-state--compact">' +
          '<p class="empty-state__title" style="margin-top:0;">Nenhuma despesa encontrada</p>' +
          '<p class="empty-state__text">Nada corresponde a "' + S.escapeHtml(sidebarQuery) + '" neste mês.</p>' +
        "</div>";
      return;
    }

    var rows = filtered.map(function (exp) {
      var cat = S.categoryById(db(), exp.categoryId);
      var display = S.expenseDisplayStatus(exp);
      var pillClass = display === "paid" ? "status-pill--paid"
        : display === "overdue" ? "status-pill--overdue" : "";
      var pillText = display === "paid" ? "Pago" : display === "overdue" ? "Atrasado" : "Pendente";
      var isSel = exp.id === selectedExpenseId;
      return '<div class="exp-row2' + (isSel ? " is-selected" : "") + '" data-exp-select="' + exp.id + '">' +
        '<span class="exp-col-name" title="' + S.escapeHtml(exp.name) + '">' + S.escapeHtml(exp.name) + "</span>" +
        '<span class="exp-col-cat"><span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
          '<span class="exp-col-cat-name">' + S.escapeHtml(cat.name) + "</span></span>" +
        '<span class="exp-col-due">' + dueShort(exp.dueDate) + "</span>" +
        '<span class="exp-col-value">' + S.escapeHtml(moneyShort(exp.amount)) + "</span>" +
        '<span class="status-pill ' + pillClass + '">' + pillText + "</span>" +
        '<span class="exp-col-actions">' +
          '<button class="row-icon-btn row-icon-btn--sm" data-exp-edit="' + exp.id + '" title="Editar despesa" aria-label="Editar despesa">' + ICON_PENCIL + "</button>" +
          '<button class="row-icon-btn row-icon-btn--sm row-icon-btn--danger" data-exp-delete="' + exp.id + '" title="Excluir despesa" aria-label="Excluir despesa">' + ICON_TRASH + "</button>" +
        "</span>" +
      "</div>";
    }).join("");

    body.innerHTML =
      '<div class="exp-table-head">' +
        "<span>Item</span><span>Categoria</span><span>Vencimento</span><span>Valor</span><span>Status</span><span>Ações</span>" +
      "</div>" + rows;
  }

  function confirmDeleteExpense(exp, monthKey) {
    var closedNote = S.getMonth(db(), monthKey) && S.getMonth(db(), monthKey).status === "closed"
      ? "<br/><br/>O mês está fechado: o <strong>Saldo Economizado será recalculado</strong> automaticamente."
      : "";
    return ctx.confirm({
      title: "Excluir despesa",
      body: "Deseja excluir \"" + S.escapeHtml(exp.name) + "\" (" + money(exp.amount) + ") de " +
        S.monthLabelLong(monthKey) + "?" + closedNote,
      confirmText: "Excluir",
      danger: true
    });
  }

  /* ------------------------------------------------------- Faixa de meses */
  function renderMonthStrip() {
    var strip = $("monthStrip");
    if (!strip) return;
    var key = activeKey();
    var html = "";
    for (var i = -2; i <= 2; i++) {
      var chipKey = S.addMonths(key, i);
      var month = S.getMonth(db(), chipKey);
      var totals = S.monthTotals(month);
      var badge = "";
      var isOver = totals.expenses > totals.revenues && totals.expenses > 0;
      if (isOver) {
        var pctText = totals.revenues > 0
          ? " " + S.fmtPercent(S.safePercent(totals.expenses, totals.revenues)) : "";
        badge = '<span class="month-chip__badge month-chip__badge--over">Estouro' + pctText + "</span>";
      } else if (month && month.status === "closed") {
        badge = '<span class="month-chip__badge month-chip__badge--closed">Fechado</span>';
      } else if (chipKey === key) {
        badge = '<span class="month-chip__badge month-chip__badge--active">Ativo</span>';
      } else if (chipKey > key) {
        badge = '<span class="month-chip__badge">Rascunho</span>';
      }
      html += '<button type="button" class="card month-chip' + (chipKey === key ? " is-active" : "") +
        '" data-month-key="' + chipKey + '">' +
        '<span class="month-chip__label">' + S.monthLabelShort(chipKey) + "</span>" +
        '<span class="month-chip__value">' + S.escapeHtml(money(totals.revenues)) + " " + badge + "</span>" +
      "</button>";
    }
    strip.innerHTML = html;
  }

  /* ---------------------------------------------- Painel Despesas Recorrentes */
  function renderRecurringExpensesPanel() {
    var body = $("recurringExpensesBody");
    var btnRepeat = $("btnRepeatPrevMonth");
    if (!body) return;

    if (!db().recurringExpenses.length) {
      body.innerHTML =
        '<div class="empty-state empty-state--compact">' +
          '<p class="empty-state__title" style="margin-top:0;">Nenhum item cadastrado</p>' +
          '<p class="empty-state__text">Cadastre contas fixas para repetir nos próximos meses</p>' +
        "</div>";
      if (btnRepeat) btnRepeat.disabled = true;
      return;
    }

    if (btnRepeat) btnRepeat.disabled = false;
    body.innerHTML = db().recurringExpenses.map(function (item) {
      var cat = S.categoryById(db(), item.categoryId);
      return '<div class="mini-row">' +
        '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
        '<span class="mini-row__grow"><span class="mini-row__name">' + S.escapeHtml(item.name) + "</span> " +
        '<span class="mini-row__meta">· Todo dia ' + S.pad2(item.dayOfMonth || 1) + "</span></span>" +
        '<span class="mini-row__amount">' + S.escapeHtml(money(item.amount)) + "</span>" +
      "</div>";
    }).join("");
  }

  /* --------------------------------------------------------- Linha do tempo */
  function renderTimeline() {
    if (!timelineKey) timelineKey = activeKey();
    var label = $("timelineMonthLabel");
    if (label) label.textContent = S.monthLabelLong(timelineKey);
    var input = $("timelineMonthInput");
    if (input) input.value = timelineKey;

    var body = $("timelineBody");
    if (!body) return;
    var month = S.getMonth(db(), timelineKey);
    var expenses = (month ? month.expenses.slice() : []).sort(function (a, b) {
      return String(a.dueDate || "").localeCompare(String(b.dueDate || ""));
    });
    var days = S.daysInMonth(timelineKey);
    var revenue = month ? S.monthTotals(month).revenues : 0;
    var isOver = month ? (S.monthTotals(month).expenses > revenue && revenue >= 0 && month.expenses.length > 0 && S.monthTotals(month).expenses > revenue) : false;
    var laneH = Math.round(22 * timelineZoom);
    var laneEnds = [];
    var bars = "";

    expenses.forEach(function (exp, index) {
      var parts = String(exp.dueDate || "").split("-");
      var startDay = parseInt(parts[2], 10);
      if (!isFinite(startDay)) return;
      var widthDays = revenue > 0
        ? Math.max(2, Math.min(12, Math.round((exp.amount / revenue) * 30)))
        : 3;
      var endDay = Math.min(days, startDay + widthDays - 1);
      widthDays = Math.max(1, endDay - startDay + 1);

      var lane = 0;
      while (typeof laneEnds[lane] === "number" && laneEnds[lane] >= startDay) lane++;
      laneEnds[lane] = endDay;

      var cat = S.categoryById(db(), exp.categoryId);
      var color = isOver
        ? window.CashFlow.blocks.CRIMSONS[index % window.CashFlow.blocks.CRIMSONS.length]
        : cat.color;
      var left = ((startDay - 1) / days) * 100;
      var width = Math.max(4, (widthDays / days) * 100);
      if (left + width > 100) width = 100 - left;

      bars += '<div class="tl-bar" title="' + S.escapeHtml(exp.name) + " — " +
        S.formatDateBR(exp.dueDate) + " · " + S.escapeHtml(money(exp.amount)) + " · " +
        S.escapeHtml(S.expenseStatusLabel(exp)) +
        '" style="left:' + left.toFixed(2) + "%;width:" + width.toFixed(2) +
        "%;top:" + (lane * laneH + 8) + "px;height:" + Math.round(16 * timelineZoom) +
        "px;background:" + S.escapeHtml(color) + '">' +
        '<span>' + S.escapeHtml(exp.name) + "</span></div>";
    });

    var totalHeight = Math.max(118, laneEnds.length * laneH + 24);
    body.style.height = totalHeight + "px";

    var html = bars;
    if (timelineKey === S.currentMonthKey()) {
      var now = new Date();
      var todayLeft = Math.max(1, Math.min(99, (now.getDate() / days) * 100));
      html += '<span class="timeline__today-marker" style="left:' + todayLeft.toFixed(2) + '%;">' +
        '<span class="timeline__today-pill">Hoje: ' + now.getDate() + "/" + S.MONTHS_SHORT[now.getMonth()] + "</span>" +
      "</span>";
    }
    if (!expenses.length) {
      html += '<div class="timeline__empty"><span>Nenhum item cadastrado na linha do tempo</span></div>';
    }
    body.innerHTML = html;
  }

  /* ------------------------------------------------------------ Ligações */
  function filterKeyToCategoryId(key) {
    return key === "__none__" ? null : key;
  }

  function bind(getContext) {
    ctx = getContext();

    // Clique no bloco: seleciona, destaca e abre o popup da despesa
    var blocksArea = $("blocksArea");
    if (blocksArea) {
      blocksArea.addEventListener("click", function (event) {
        var block = event.target.closest("[data-block-id]");
        if (!block) return;
        var id = block.getAttribute("data-block-id");
        selectedExpenseId = id;
        renderBlocksArea(activeMonth());
        renderSidebar(activeMonth());
        modals().openExpenseEditor(id, activeKey());
      });
    }

    // Legenda/filtro por categoria (hover temporário, clique fixa)
    var legend = $("blocksLegend");
    if (legend) {
      legend.addEventListener("mouseover", function (event) {
        var chip = event.target.closest("[data-cat-filter]");
        if (!chip) return;
        filterHover = filterKeyToCategoryId(chip.getAttribute("data-cat-filter"));
        renderBlocksArea(activeMonth());
      });
      legend.addEventListener("mouseleave", function () {
        if (typeof filterHover !== "undefined") {
          filterHover = undefined;
          renderBlocksArea(activeMonth());
        }
      });
      legend.addEventListener("click", function (event) {
        var clear = event.target.closest("[data-cat-clear]");
        if (clear) {
          filterLocked = undefined;
          filterHover = undefined;
          renderBlocksArea(activeMonth());
          return;
        }
        var chip = event.target.closest("[data-cat-filter]");
        if (!chip) return;
        var catId = filterKeyToCategoryId(chip.getAttribute("data-cat-filter"));
        filterLocked = filterLocked === catId ? undefined : catId;
        renderBlocksArea(activeMonth());
      });
    }

    // Zoom dos blocos (+ / −): 0.7x – 1.6x
    var btnZoomIn = $("btnZoomIn");
    var btnZoomOut = $("btnZoomOut");
    function applyZoom(next) {
      zoom = Math.max(0.7, Math.min(1.6, Math.round(next * 10) / 10));
      renderBlocksArea(activeMonth());
    }
    if (btnZoomIn) btnZoomIn.addEventListener("click", function () { applyZoom(zoom + 0.1); });
    if (btnZoomOut) btnZoomOut.addEventListener("click", function () { applyZoom(zoom - 0.1); });

    // KPI Receita Total clicável: lista de receitas do mês
    var receitaCard = $("kpiReceitaCard");
    if (receitaCard) {
      receitaCard.addEventListener("click", function () {
        modals().openMonthRevenues(activeKey());
      });
      receitaCard.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          modals().openMonthRevenues(activeKey());
        }
      });
    }

    // Busca interna do Planejamento
    var searchInput = $("sidebarSearchInput");
    if (searchInput) {
      searchInput.addEventListener("input", function () {
        sidebarQuery = searchInput.value;
        renderSidebar(activeMonth());
      });
    }

    // Ferramentas do Planejamento
    var btnNew = $("btnNewExpenseHome");
    if (btnNew) btnNew.addEventListener("click", function () {
      modals().openExpenseEditor(null, activeKey());
    });

    var btnRemove = $("btnRemoveSelected");
    if (btnRemove) btnRemove.addEventListener("click", function () {
      if (!selectedExpenseId) return;
      var month = activeMonth();
      var exp = month.expenses.filter(function (e) { return e.id === selectedExpenseId; })[0];
      if (!exp) return;
      confirmDeleteExpense(exp, activeKey()).then(function (ok) {
        if (ok) modals().deleteExpenseWithUndo(activeKey(), exp.id);
      });
    });

    var btnClear = $("btnClearMonth");
    if (btnClear) btnClear.addEventListener("click", function () {
      var month = activeMonth();
      if (!month.expenses.length) return;
      var snapshot = clone(month.expenses);
      var count = snapshot.length;
      var closedNote = month.status === "closed"
        ? "<br/><br/>O mês está fechado: o <strong>Saldo Economizado será recalculado</strong> automaticamente."
        : "";
      ctx.confirm({
        title: "Limpar mês",
        body: "Deseja apagar todas as " + count + " despesas lançadas em " +
          S.monthLabelLong(activeKey()) + "?" + closedNote,
        confirmText: "Limpar mês",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        month.expenses = [];
        selectedExpenseId = null;
        ctx.save();
        ctx.toastUndo("Despesas do mês apagadas.", function () {
          S.ensureMonth(db(), activeKey()).expenses = snapshot;
          ctx.save();
          ctx.refresh();
        });
        ctx.refresh();
      });
    });

    // Linhas do Planejamento: selecionar / editar / excluir (sync com blocos)
    var sideBody = $("expensePlanningBody");
    if (sideBody) {
      sideBody.addEventListener("click", function (event) {
        var month = activeMonth();
        var editBtn = event.target.closest("[data-exp-edit]");
        if (editBtn) {
          var editId = editBtn.getAttribute("data-exp-edit");
          selectedExpenseId = editId;
          modals().openExpenseEditor(editId, activeKey());
          return;
        }
        var delBtn = event.target.closest("[data-exp-delete]");
        if (delBtn) {
          var delId = delBtn.getAttribute("data-exp-delete");
          var exp = month.expenses.filter(function (e) { return e.id === delId; })[0];
          if (!exp) return;
          confirmDeleteExpense(exp, activeKey()).then(function (ok) {
            if (ok) modals().deleteExpenseWithUndo(activeKey(), delId);
          });
          return;
        }
        var row = event.target.closest("[data-exp-select]");
        if (row) {
          var id = row.getAttribute("data-exp-select");
          selectedExpenseId = selectedExpenseId === id ? null : id;
          renderSidebar(month);
          renderBlocksArea(month);
          if (selectedExpenseId) {
            var blockEl = document.querySelector('[data-block-id="' + selectedExpenseId + '"]');
            if (blockEl && blockEl.scrollIntoView) {
              blockEl.scrollIntoView({ block: "nearest", inline: "center" });
            }
          }
        }
      });
    }

    // Faixa de meses
    var strip = $("monthStrip");
    if (strip) {
      strip.addEventListener("click", function (event) {
        var chip = event.target.closest("[data-month-key]");
        if (chip) ctx.setActiveMonth(chip.getAttribute("data-month-key"));
      });
    }

    // Despesas Recorrentes (Etapa 03)
    var btnAddRec = $("btnAddRecurringExpense");
    if (btnAddRec) btnAddRec.addEventListener("click", function () {
      ctx.toast("O cadastro de despesas recorrentes chega na Etapa 03.");
    });
    var btnRepeat = $("btnRepeatPrevMonth");
    if (btnRepeat) btnRepeat.addEventListener("click", function () {
      ctx.toast("A repetição de despesas recorrentes chega na Etapa 03.");
    });

    // Zoom da linha do tempo
    var tlIn = $("btnTimelineZoomIn");
    var tlOut = $("btnTimelineZoomOut");
    if (tlIn) tlIn.addEventListener("click", function () {
      timelineZoom = Math.min(1.4, Math.round((timelineZoom + 0.15) * 100) / 100);
      renderTimeline();
    });
    if (tlOut) tlOut.addEventListener("click", function () {
      timelineZoom = Math.max(0.7, Math.round((timelineZoom - 0.15) * 100) / 100);
      renderTimeline();
    });

    // Redimensionamento muda a largura dos blocos
    var resizeTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { renderBlocksArea(activeMonth()); }, 150);
    });
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.uiDashboard = {
    bind: bind,
    render: render,
    setSelectedExpense: setSelectedExpense,
    getSelectedExpenseId: getSelectedExpenseId,
    setTimelineMonth: setTimelineMonth
  };
})();
