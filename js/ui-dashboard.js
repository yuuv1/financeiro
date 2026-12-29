/* ============================================================================
   CASHFLOW — DASHBOARD INÍCIO (js/ui-dashboard.js)
   ----------------------------------------------------------------------------
   Renderização completa da aba Início na Etapa 02:
   - faixa de estouro + 5 KPIs dinâmicos (variação, alertas atrasadas)
   - bloco mestre de blocos proporcionais (js/blocks.js) + rodapé de blocos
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
  var blocksQuery = "";         // busca do rodapé dos blocos ("Buscar despesa")

  function db() { return ctx.getDB(); }
  function money(v) { return S.fmtMoney(v, db().settings.privacyHidden); }
  function moneyShort(v) { return S.fmtMoneyShort(v, db().settings.privacyHidden); }
  /* Valor com variante por viewport: desktop = centavos; mobile (refs) = curto. */
  /* Percentual com variante por viewport (mobile = refs: inteiro >= 10%). */
  function pctDual(v) {
    return '<span class="hide-mobile">' + S.fmtPercent(v) + "</span>" +
      '<span class="only-mobile">' + S.fmtPercentMobile(v) + "</span>";
  }
  function moneyDual(v) {
    return '<span class="hide-mobile">' + S.escapeHtml(money(v)) + "</span>" +
      '<span class="only-mobile">' + S.escapeHtml(moneyShort(v).replace("- R$ ", "-R$ ")) + "</span>";
  }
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
          '<span class="hide-mobile">Orçamento Estourado: As despesas excederam a receita em +' +
          S.escapeHtml(money(over)) + " " + pctText + "</span>" +
          '<span class="only-mobile">Orçamento estourado em +' + S.escapeHtml(money(over)) + "</span>";
      } else {
        banner.innerHTML = "";
      }
    }

    /* Layout: virgem = Etapa 01; preenchido = sidebar no topo (refs Etapa 02) */
    var homeTop = $("homeTop");
    if (homeTop) {
      homeTop.classList.toggle("is-filled", hasData);
      homeTop.classList.toggle("is-overflow", isOverflow);
    }

    /* KPIs */
    var monthInput = $("monthInput");
    if (monthInput) monthInput.value = key;

    $("kpiReceita").innerHTML = moneyDual(totals.revenues);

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
        varPill.innerHTML = sign + pctDual(variation);
        varPill.className = "kpi-pill " + (variation > 0 ? "kpi-pill--green" : variation < 0 ? "kpi-pill--red" : "kpi-pill--gray");
      }
    }

    $("kpiDespesas").innerHTML = moneyDual(totals.expenses);
    var despPct = $("kpiDespesasPct");
    if (despPct) {
      despPct.innerHTML = pctDual(pctUsed);
      despPct.className = "kpi-pill " + (pctUsed > 100 ? "kpi-pill--red" : "kpi-pill--gray");
    }

    $("kpiSaldo").innerHTML = moneyDual(totals.balance);
    var saldoPill = $("kpiSaldoPill");
    if (saldoPill) {
      if (totals.balance < 0) {
        saldoPill.textContent = "Negativo";
        saldoPill.className = "kpi-pill kpi-pill--red";
      } else {
        saldoPill.innerHTML = pctDual(S.safePercent(totals.balance, totals.revenues));
        saldoPill.className = "kpi-pill kpi-pill--green";
      }
    }

    $("kpiEconomizado").innerHTML = moneyDual(S.savedBalance(data));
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
    /* Título mobile (refs): "Capacidade: R$ X (Y%)" / estouro = "Limite da Receita: R$ X" */
    var captionM = $("capacityTitleMobile");
    if (captionM) {
      captionM.textContent = isOverflow
        ? "Limite da Receita: " + moneyShort(totals.revenues)
        : "Capacidade: " + moneyShort(totals.revenues) + " (100%)";
    }

    renderBlocksArea(month);
    renderUpcoming(month);
    renderSidebar(month);
    renderMonthStrip();
    renderRecurringExpensesPanel();
    renderTimeline();
  }

  /* --------------------------------------------------------------- Blocos */

  /** Etapa 06: layout mobile em telas <= 900px. */
  function isMobileViewport() {
    try {
      return !!(window.matchMedia && window.matchMedia("(max-width: 900px)").matches);
    } catch (e) {
      return (window.innerWidth || 1200) <= 900;
    }
  }

  function renderBlocksArea(month, fitDepth) {
    var area = $("blocksArea");
    var foot = $("blocksFoot");
    if (!area) return;
    /* Painel não visível (aba trocada/montagem): clientWidth viria 0 e o
       mosaico nasceria com largura falsa — pinta quando o Início abrir. */
    if (!area.clientWidth) return;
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
      if (foot) foot.hidden = true;
      var btnAdd = $("btnAddRevenueEmpty");
      if (btnAdd) btnAdd.addEventListener("click", function () { modals().openRevenueEditor(null, activeKey()); });
      var btnConfig = $("btnConfigCategoriesEmpty");
      if (btnConfig) btnConfig.addEventListener("click", function () { ctx.switchTab("configuracoes"); });
      return;
    }
    if (foot) foot.hidden = false;

    var prepared = month.expenses.map(function (exp) {
      var cat = S.categoryById(db(), exp.categoryId);
      return {
        id: exp.id, name: exp.name, amount: exp.amount,
        color: cat.color, categoryId: exp.categoryId, categoryName: cat.name,
        statusLabel: S.expenseStatusLabel(exp)
      };
    });

    var width = Math.max(280, (area.clientWidth || 700) - 20); // desconta padding da caixa
    /* Lembra a largura usada NESTE render — o rAF de encaixe compara com a
       atual e re-renderiza se o contêiner mudou de largura sem mudar de
       altura (o caminho antigo só re-renderizava por diferença de altura,
       o que deixava mosaico estreito com vão à direita). */
    area._renderW = area.clientWidth;

    /* Modo encaixe (Etapa 07): desktop ≥1081px usa a altura livre da viewport,
       medida de .blocks-viewport após a pintura (repaint único se mudar). */
    var fitMode = false;
    try {
      fitMode = !isMobileViewport() &&
        window.matchMedia("(min-width: 1081px)").matches &&
        document.body && document.body.getAttribute("data-tab") === "inicio";
    } catch (e) { fitMode = false; }
    var fitH = fitMode && area._fitH > 0 ? area._fitH : 0;
    var result = window.CashFlow.blocks.layout({
      expenses: prepared, revenue: totals.revenues, width: width, zoom: zoom,
      height: fitH > 0 ? fitH : undefined,
      mobile: isMobileViewport()
    });

    var inner = window.CashFlow.blocks.renderHTML({
      result: result,
      money: function (v) { return money(v); },
      moneyShort: function (v) { return moneyShort(v); },
      fmtPct: isMobileViewport() ? S.fmtPercentMobile : S.fmtPercent,
      selectedId: selectedExpenseId,
      query: blocksQuery
    });

    if (!prepared.length && totals.revenues > 0) {
      inner += '<div class="blocks-area__hint">' +
        '<span>Nenhuma despesa lançada — todo o valor está livre.</span>' +
        '<button class="btn btn-secondary btn-sm" id="btnAddExpenseEmpty" type="button">+ Nova Despesa</button></div>';
    }
    area.innerHTML = inner;

    var btnExp = $("btnAddExpenseEmpty");
    if (btnExp) btnExp.addEventListener("click", function () { modals().openExpenseEditor(null, activeKey()); });

    if (fitMode) {
      requestAnimationFrame(function () {
        /* Mede o espaço pelo .blocks-box (altura fixa pela cadeia flex,
           independente do conteúdo) — a viewport "estica" quando o master
           é menor, o que causaria oscilação de medida. A folga de 4px cobre
           o reflow transitório das fontes e garante zero rolagem. */
        if ((fitDepth || 0) >= 2) return;
        var box = area.querySelector(".blocks-box");
        if (!box) return;
        var cs = window.getComputedStyle(box);
        var avail = box.clientHeight -
          (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
        var target = Math.max(120, avail - 4);
        var wDrift = Math.abs(area.clientWidth - (area._renderW || area.clientWidth)) > 2;
        if (avail > 0 && Math.abs(target - (area._fitH || 0)) > 1) {
          area._fitH = target;
          renderBlocksArea(month, (fitDepth || 0) + 1);
        } else if (avail > 0 && wDrift) {
          renderBlocksArea(month, (fitDepth || 0) + 1);
        } else if (avail > 0) {
          area._fitH = target;
        }
      });
    }

  }

  /* ------------------------------------------------- Planejamento (tabela) */
  function dueShort(iso) {
    var parts = String(iso || "").split("-");
    if (parts.length !== 3) return "—";
    var monthIdx = parseInt(parts[1], 10) - 1;
    return parts[2] + "/" + (S.MONTHS_SHORT[monthIdx] || "");
  }

  /* ------------------------------------- Próximos Vencimentos (mobile) */
  function renderUpcoming(month) {
    var list = $("upcomingList");
    if (!list) return;
    var items = (month.expenses || []).slice().sort(function (a, b) {
      return String(a.dueDate || "").localeCompare(String(b.dueDate || ""));
    }).slice(0, 4);

    if (!items.length) {
      list.innerHTML = '<p class="card-subtitle" style="margin:0;">Nenhuma despesa com vencimento neste mês.</p>';
      return;
    }

    list.innerHTML = '<div class="upcoming-list">' + items.map(function (exp) {
      var cat = S.categoryById(db(), exp.categoryId);
      var st = S.expenseDisplayStatus(exp);
      var stLabel = st === "paid" ? "Pago ✓" : st === "overdue" ? "Atrasado ⚠" : "Pendente";
      var stCls = st === "paid" ? "fluxo-status--paid" : st === "overdue" ? "fluxo-status--overdue" : "fluxo-status--pending";
      return '<button type="button" class="upcoming-row" data-exp-id="' + S.escapeHtml(exp.id) + '">' +
        '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
        '<span class="upcoming-row__main">' +
          '<span class="upcoming-row__name">' + S.escapeHtml(exp.name) + "</span>" +
          '<span class="upcoming-row__date">' + dueShort(exp.dueDate) + "</span>" +
        "</span>" +
        '<span class="fluxo-status ' + stCls + '">' + stLabel + "</span>" +
        '<span class="upcoming-row__value">' + S.escapeHtml(moneyShort(exp.amount)) + "</span>" +
      "</button>";
    }).join("") + "</div>";

    list.querySelectorAll(".upcoming-row").forEach(function (row) {
      row.addEventListener("click", function () {
        var id = row.getAttribute("data-exp-id");
        modals().openExpenseEditor(id, activeKey());
      });
    });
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
  function prevMonthExpenses() {
    var prev = S.getMonth(db(), S.addMonths(activeKey(), -1));
    return prev ? prev.expenses : [];
  }

  function renderRecurringExpensesPanel() {
    var body = $("recurringExpensesBody");
    var btnRepeat = $("btnRepeatPrevMonth");
    if (!body) return;

    if (btnRepeat) btnRepeat.disabled = !prevMonthExpenses().length;

    if (!db().recurringExpenses.length) {
      body.innerHTML =
        '<div class="empty-state empty-state--compact">' +
          '<p class="empty-state__title" style="margin-top:0;">Nenhum item cadastrado</p>' +
          '<p class="empty-state__text">Cadastre contas fixas para repetir nos próximos meses</p>' +
        "</div>";
      return;
    }

    var sorted = db().recurringExpenses.slice().sort(function (a, b) {
      if (!!a.active !== !!b.active) return a.active ? -1 : 1;
      if ((a.dayOfMonth || 1) !== (b.dayOfMonth || 1)) return (a.dayOfMonth || 1) - (b.dayOfMonth || 1);
      return String(a.name).localeCompare(String(b.name), "pt-BR");
    });

    body.innerHTML = '<div class="quick-add-list">' + sorted.map(function (t) {
      var cat = S.categoryById(db(), t.categoryId);
      return '<div class="quick-row' + (t.active ? "" : " is-paused") + '">' +
        '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
        '<span class="quick-row__name" title="' + S.escapeHtml(t.name) + '">' + S.escapeHtml(t.name) +
          (t.active ? "" : ' <span class="paused-tag">Pausada</span>') + "</span>" +
        '<span class="quick-row__value">' + S.escapeHtml(moneyShort(t.amount)) + "</span>" +
        '<button class="quick-add-btn" data-quick-add="' + t.id + '" title="Incluir ' +
          S.escapeHtml(t.name) + ' neste mês" aria-label="Incluir ' + S.escapeHtml(t.name) + ' neste mês">+</button>' +
      "</div>";
    }).join("") + "</div>";
  }

  function renderQuickAddMenu() {
    var menu = $("quickAddMenu");
    if (!menu) return;
    if (!db().recurringExpenses.length) {
      menu.innerHTML = '<div class="list-empty" style="padding:12px;">Nenhuma conta fixa cadastrada.<br/>Crie em Recorrentes.</div>';
      return;
    }
    menu.innerHTML = db().recurringExpenses.map(function (t) {
      var cat = S.categoryById(db(), t.categoryId);
      return '<button type="button" class="quick-add-menu-item" data-quick-add="' + t.id + '">' +
        '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
        "<span>" + S.escapeHtml(t.name) +
          (t.active ? "" : ' <span class="quick-add-menu-item__paused">(pausada)</span>') + "</span>" +
        '<span class="quick-add-menu-item__value">' + S.escapeHtml(moneyShort(t.amount)) + "</span>" +
      "</button>";
    }).join("");
  }

  /** Inclui manualmente uma conta fixa no mês ativo (mesmo pausada/removida). */
  function addRecurringManually(templateId) {
    var template = db().recurringExpenses.filter(function (t) { return t.id === templateId; })[0];
    if (!template) return;
    var key = activeKey();
    var month = activeMonth();
    var existing = month.expenses.filter(function (e) { return e.recurringId === templateId; })[0];
    if (existing) {
      selectedExpenseId = existing.id;
      renderSidebar(month);
      renderBlocksArea(month);
      ctx.toast("\"" + template.name + "\" já está em " + S.monthLabelLong(key) + ".");
      return;
    }
    function doAdd() {
      if (!Array.isArray(month.skippedRecurringIds)) month.skippedRecurringIds = [];
      month.skippedRecurringIds = month.skippedRecurringIds.filter(function (id) { return id !== templateId; });
      var created = {
        id: S.uid("exp"), name: template.name, categoryId: template.categoryId || null,
        amount: template.amount, dueDate: S.monthDateString(key, template.dayOfMonth || 1),
        status: "pending", paymentDate: null, notes: template.notes || "",
        recurringId: template.id, installmentPlanId: null, installmentNumber: null,
        totalInstallments: null, isOverridden: false
      };
      month.expenses.push(created);
      selectedExpenseId = created.id;
      ctx.save();
      ctx.toast("\"" + template.name + "\" incluída em " + S.monthLabelLong(key) + ".", "ok");
      ctx.refresh();
    }
    if (month.status === "closed") {
      ctx.confirm({
        title: "Mês fechado: " + S.monthLabelLong(key),
        body: "Ao incluir esta despesa, o <strong>Saldo Economizado será recalculado automaticamente</strong>. Continuar?",
        confirmText: "Incluir mesmo assim"
      }).then(function (ok) { if (ok) doAdd(); });
    } else {
      doAdd();
    }
  }

  function expenseMatchKey(exp) {
    if (exp.recurringId) return "rec:" + exp.recurringId;
    if (exp.installmentPlanId) return "inst:" + exp.installmentPlanId;
    var day = parseInt(String(exp.dueDate || "").split("-")[2], 10) || 0;
    return "av:" + String(exp.name).toLowerCase() + "|" + exp.amount + "|" + day;
  }

  /** Copia do mês anterior o que ainda não está no mês ativo. */
  function repeatPreviousMonth() {
    var key = activeKey();
    var prevKey = S.addMonths(key, -1);
    var prev = S.getMonth(db(), prevKey);
    if (!prev || !prev.expenses.length) {
      ctx.toast("Nada para repetir de " + S.monthLabelLong(prevKey) + ".");
      return;
    }
    var month = activeMonth();
    var seen = {};
    (month.expenses || []).forEach(function (e) { seen[expenseMatchKey(e)] = true; });

    var candidates = [];
    prev.expenses.forEach(function (exp) {
      if (exp.installmentPlanId && exp.installmentNumber != null &&
          exp.totalInstallments != null && exp.installmentNumber >= exp.totalInstallments) {
        return; // parcela final não tem "próxima"
      }
      var mk = expenseMatchKey(exp);
      if (seen[mk]) return;
      seen[mk] = true;
      candidates.push(exp);
    });

    if (!candidates.length) {
      ctx.toast("Tudo de " + S.monthLabelLong(prevKey) + " já está em " + S.monthLabelLong(key) + ".");
      return;
    }

    function doRepeat() {
      candidates.forEach(function (exp) {
        var day = parseInt(String(exp.dueDate || "").split("-")[2], 10) || 1;
        month.expenses.push({
          id: S.uid("exp"), name: exp.name, categoryId: exp.categoryId || null,
          amount: exp.amount, dueDate: S.monthDateString(key, day),
          status: "pending", paymentDate: null, notes: exp.notes || "",
          recurringId: exp.recurringId || null,
          installmentPlanId: exp.installmentPlanId || null,
          installmentNumber: exp.installmentPlanId ? (exp.installmentNumber || 1) + 1 : null,
          totalInstallments: exp.totalInstallments || null,
          isOverridden: false
        });
      });
      ctx.save();
      ctx.toast(candidates.length + (candidates.length === 1 ? " despesa repetida de " : " despesas repetidas de ") +
        S.monthLabelLong(prevKey) + ".", "ok");
      ctx.refresh();
    }

    if (month.expenses.length || month.status === "closed") {
      ctx.confirm({
        title: "Repetir mês anterior",
        body: "Já há " + month.expenses.length + (month.expenses.length === 1 ? " despesa" : " despesas") +
          " em " + S.monthLabelLong(key) + ". Repetir as que faltam de " + S.monthLabelLong(prevKey) +
          "? (" + candidates.length + " serão copiadas)" +
          (month.status === "closed"
            ? "<br/><br/>O mês está fechado: o <strong>Saldo Economizado será recalculado</strong> automaticamente."
            : ""),
        confirmText: "Repetir despesas"
      }).then(function (ok) { if (ok) doRepeat(); });
    } else {
      doRepeat();
    }
  }

  /* --------------------------------------------------------- Linha do tempo */
  function renderTimeline() {
    if (!timelineKey) timelineKey = activeKey();
    var label = $("timelineMonthLabel");
    if (label) label.textContent = S.monthLabelLong(timelineKey);
    var input = $("timelineMonthInput");
    if (input) input.value = timelineKey;

    var days = S.daysInMonth(timelineKey);

    // Régua dinâmica: 01, 05, 10, 15, 20, 25 e o último dia (28/29/30/31)
    var labelsEl = $("timelineLabels");
    if (labelsEl) {
      var labelDays = [1, 5, 10, 15, 20, 25, days].filter(function (d, i, arr) {
        return arr.indexOf(d) === i;
      });
      labelsEl.innerHTML = labelDays.map(function (d) {
        var left = days > 1 ? ((d - 1) / (days - 1)) * 100 : 0;
        return '<span style="left:' + left.toFixed(2) + '%;">' + S.pad2(d) + "</span>";
      }).join("");
    }

    var body = $("timelineBody");
    if (!body) return;
    body.style.backgroundImage =
      "repeating-linear-gradient(to right,var(--grid-line) 0,var(--grid-line) 1px,transparent 1px,transparent calc(100% / " + days + "))";

    var month = S.getMonth(db(), timelineKey);
    var expenses = (month ? month.expenses.slice() : []).sort(function (a, b) {
      return String(a.dueDate || "").localeCompare(String(b.dueDate || ""));
    });
    var totals = S.monthTotals(month);
    var revenue = totals.revenues;
    var isOver = expenses.length > 0 && totals.expenses > revenue;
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
      var display = S.expenseDisplayStatus(exp);
      var stateClass = display === "paid" ? ""
        : display === "overdue" ? " tl-bar--overdue" : " tl-bar--pending";
      var left = ((startDay - 1) / days) * 100;
      var width = Math.max(4, (widthDays / days) * 100);
      if (left + width > 100) width = 100 - left;
      var barLabel = (display === "paid" ? "✓ " : "") + exp.name;

      bars += '<button type="button" class="tl-bar' + stateClass + '" data-tl-exp="' + exp.id +
        '" title="' + S.escapeHtml(exp.name) + " — " + S.formatDateBR(exp.dueDate) +
        " · " + S.escapeHtml(money(exp.amount)) + " · " + S.escapeHtml(S.expenseStatusLabel(exp)) +
        '" style="left:' + left.toFixed(2) + "%;width:" + width.toFixed(2) +
        "%;top:" + (lane * laneH + 8) + "px;height:" + Math.round(16 * timelineZoom) +
        "px;background:" + S.escapeHtml(color) + '">' +
        "<span>" + S.escapeHtml(barLabel) + "</span></button>";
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

    // Rodapé dos blocos: busca ("Buscar despesa") + "+ Adicionar"
    var blocksSearchInput = $("blocksSearchInput");
    if (blocksSearchInput) {
      blocksSearchInput.addEventListener("input", function () {
        blocksQuery = blocksSearchInput.value || "";
        renderBlocksArea(activeMonth());
      });
    }
    var btnBlocksAdd = $("btnBlocksAddExpense");
    if (btnBlocksAdd) {
      btnBlocksAdd.addEventListener("click", function () {
        modals().openExpenseEditor(null, activeKey());
      });
    }

    // Zoom dos blocos (+ / −): 0.7x – 1.6x
    var btnSeeAll = $("btnUpcomingSeeAll");
    if (btnSeeAll) btnSeeAll.addEventListener("click", function () { ctx.switchTab("fluxo"); });

    var btnZoomIn = $("btnZoomIn");
    var btnZoomOut = $("btnZoomOut");
    function applyZoom(next) {
      zoom = Math.max(0.7, Math.min(1.6, Math.round(next * 10) / 10));
      renderBlocksArea(activeMonth());
    }
    if (btnZoomIn) btnZoomIn.addEventListener("click", function () { applyZoom(zoom + 0.1); });
    if (btnZoomOut) btnZoomOut.addEventListener("click", function () { applyZoom(zoom - 0.1); });

    // Resize: re-medida do encaixe dos blocos (debounce) quando o Início está ativo
    if (!bind._resizeBound) {
      bind._resizeBound = true;
      var rsz = null;
      window.addEventListener("resize", function () {
        clearTimeout(rsz);
        rsz = setTimeout(function () {
          var a = $("blocksArea");
          if (a) a._fitH = 0;
          if (document.body.getAttribute("data-tab") === "inicio") render(ctx);
        }, 200);
      });

      /* Observador do contêiner do mosaico: cobre mudanças de tamanho que NÃO
         disparam resize da janela (fontes carregando, tabela da sidebar
         preenchendo, barra de rolagem aparecendo, zoom, devtools) — qualquer
         variação relevante re-renderiza com a largura nova, então o mosaico
         sempre preenche a caixa inteira (sem vão morto à direita). */
      if (typeof ResizeObserver !== "undefined") {
        var roTimer = null;
        var roLast = { w: 0, h: 0 };
        var ro = new ResizeObserver(function (entries) {
          var e = entries && entries[0];
          if (!e) return;
          var w = Math.round(e.contentRect.width);
          var h = Math.round(e.contentRect.height);
          if (Math.abs(w - roLast.w) <= 2 && Math.abs(h - roLast.h) <= 6) return;
          roLast = { w: w, h: h };
          clearTimeout(roTimer);
          roTimer = setTimeout(function () {
            if (document.body.getAttribute("data-tab") === "inicio") {
              renderBlocksArea(activeMonth());
            }
          }, 120);
        });
        var roTarget = $("blocksArea");
        if (roTarget) ro.observe(roTarget);
      }
    }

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

    // Despesas Recorrentes: Adicionar Rápido (menu + botões +) e Repetir Mês Anterior
    var btnQuickAdd = $("btnAddRecurringExpense");
    var quickMenu = $("quickAddMenu");
    if (btnQuickAdd && quickMenu) {
      btnQuickAdd.addEventListener("click", function (event) {
        event.stopPropagation();
        if (quickMenu.hidden) {
          renderQuickAddMenu();
          quickMenu.hidden = false;
        } else {
          quickMenu.hidden = true;
        }
      });
      quickMenu.addEventListener("click", function (event) {
        var btn = event.target.closest("[data-quick-add]");
        if (!btn) return;
        quickMenu.hidden = true;
        addRecurringManually(btn.getAttribute("data-quick-add"));
      });
      document.addEventListener("click", function (event) {
        if (!quickMenu.hidden && !event.target.closest("#quickAddWrap")) {
          quickMenu.hidden = true;
        }
      });
    }
    var recurringBody = $("recurringExpensesBody");
    if (recurringBody) {
      recurringBody.addEventListener("click", function (event) {
        var btn = event.target.closest("[data-quick-add]");
        if (btn) addRecurringManually(btn.getAttribute("data-quick-add"));
      });
    }
    var btnRepeat2 = $("btnRepeatPrevMonth");
    if (btnRepeat2) btnRepeat2.addEventListener("click", repeatPreviousMonth);

    // Linha do tempo: clique na barra abre o popup da despesa
    var timelineBodyEl = $("timelineBody");
    if (timelineBodyEl) {
      timelineBodyEl.addEventListener("click", function (event) {
        var bar = event.target.closest("[data-tl-exp]");
        if (!bar) return;
        var id = bar.getAttribute("data-tl-exp");
        if (timelineKey === activeKey()) {
          selectedExpenseId = id;
          renderSidebar(activeMonth());
          renderBlocksArea(activeMonth());
        }
        modals().openExpenseEditor(id, timelineKey);
      });
    }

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
