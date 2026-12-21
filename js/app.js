/* ============================================================================
   CASHFLOW — APP PRINCIPAL (js/app.js)
   ----------------------------------------------------------------------------
   - Estado global + ciclo salvar/refresh
   - Navegação das 5 abas (topo + barra inferior mobile)
   - Tela Início (estado virgem da Etapa 01, KPIs, faixas e painéis vazios)
   - Modais: nova transação, adicionar receita/despesa do mês, busca,
     alertas e confirmações genéricas
   - Modo privacidade (olho), seletor de mês e notificações
   A aba Configurações vive em js/ui-settings.js.
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var storage = window.CashFlow.storage;

  var ICON_X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  var ICON_TRASH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/></svg>';
  var ICON_WALLET = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.3" fill="currentColor" stroke="none"/></svg>';
  var ICON_CLIPBOARD = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="12" height="17" rx="2"/><rect x="9" y="2.5" width="6" height="3.5" rx="1"/><path d="M9.5 10h5M9.5 14h5"/></svg>';

  var db = null;
  var currentTab = "inicio";
  var timelineKey = null;
  var selectedExpenseId = null;
  var modalOnClose = null;

  function $(id) { return document.getElementById(id); }
  function money(value) { return S.fmtMoney(value, db.settings.privacyHidden); }
  function activeKey() { return db.settings.activeMonth; }
  function activeMonth() { return S.ensureMonth(db, activeKey()); }
  function isActiveMonthClosed() { return activeMonth().status === "closed"; }

  /* --------------------------------------------------------- Persistência */
  function save() {
    storage.saveAll(db);
  }

  function replaceData(newData) {
    db = S.normalizeState(newData);
    selectedExpenseId = null;
    prepareActiveMonth();
    timelineKey = activeKey();
    save();
    refresh();
  }

  /** Garante mês ativo criado, fechamento automático e receitas padrão. */
  function prepareActiveMonth() {
    S.applyAutoClose(db);
    S.ensureMonth(db, activeKey());
    S.generateRecurringRevenues(db, activeKey());
  }

  function setActiveMonth(key) {
    if (!S.isValidMonthKey(key)) return;
    db.settings.activeMonth = key;
    timelineKey = key;
    selectedExpenseId = null;
    prepareActiveMonth();
    save();
    refresh();
  }

  /* --------------------------------------------------------------- Toasts */
  function toast(message, type) {
    var wrap = $("toastWrap");
    if (!wrap) return;
    var el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " toast--error" : type === "ok" ? " toast--ok" : "");
    el.textContent = message;
    wrap.appendChild(el);
    setTimeout(function () {
      el.style.opacity = "0";
      el.style.transition = "opacity .3s";
      setTimeout(function () { el.remove(); }, 320);
    }, 3200);
  }

  /* ---------------------------------------------------------------- Modal */
  function openModal(html, opts) {
    opts = opts || {};
    var overlay = $("modalOverlay");
    var card = $("modalCard");
    modalOnClose = opts.onClose || null;
    card.className = "modal-card" + (opts.wide ? " modal-card--wide" : "");
    card.innerHTML = html;
    overlay.hidden = false;
    card.querySelectorAll("[data-modal-close]").forEach(function (btn) {
      btn.addEventListener("click", function () { closeModal(); });
    });
    if (typeof opts.onMount === "function") opts.onMount(card);
  }

  function closeModal() {
    var overlay = $("modalOverlay");
    var card = $("modalCard");
    overlay.hidden = true;
    card.innerHTML = "";
    var cb = modalOnClose;
    modalOnClose = null;
    if (cb) cb();
  }

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var settled = false;
      function done(value) {
        if (settled) return;
        settled = true;
        closeModal();
        resolve(value);
      }
      var html =
        '<div class="modal-card__head">' +
          '<div><h2 class="modal-card__title">' + S.escapeHtml(opts.title || "Confirmar") + '</h2></div>' +
          '<button class="row-icon-btn" id="confirmCloseBtn" aria-label="Fechar">' + ICON_X + '</button>' +
        '</div>' +
        '<div class="modal-card__body">' + (opts.body || "") + '</div>' +
        '<div class="modal-card__actions">' +
          '<button class="btn btn-secondary" id="confirmCancelBtn">' + S.escapeHtml(opts.cancelText || "Cancelar") + '</button>' +
          '<button class="btn ' + (opts.danger ? "btn-danger" : "btn-primary") + '" id="confirmOkBtn">' + S.escapeHtml(opts.confirmText || "Confirmar") + '</button>' +
        '</div>';
      openModal(html, {
        onClose: function () { if (!settled) { settled = true; resolve(false); } }
      });
      $("confirmOkBtn").addEventListener("click", function () { done(true); });
      $("confirmCancelBtn").addEventListener("click", function () { done(false); });
      $("confirmCloseBtn").addEventListener("click", function () { done(false); });
    });
  }

  /* Contexto compartilhado com js/ui-settings.js */
  var ctx = {
    getDB: function () { return db; },
    save: save,
    refresh: refresh,
    toast: toast,
    confirm: confirmDialog,
    openModal: openModal,
    closeModal: closeModal,
    replaceData: replaceData
  };

  /* ------------------------------------------------------------ Navegação */
  var TAB_NAMES = ["inicio", "recorrentes", "fluxo", "relatorios", "configuracoes"];

  function switchTab(name) {
    if (TAB_NAMES.indexOf(name) < 0) name = "inicio";
    currentTab = name;
    document.querySelectorAll(".nav-tab, .bottom-nav__item").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-tab") === name);
    });
    document.querySelectorAll(".tab-panel").forEach(function (panel) {
      var isActive = panel.getAttribute("data-panel") === name;
      panel.classList.toggle("is-active", isActive);
      panel.hidden = !isActive;
    });
    try { window.history.replaceState(null, "", "#" + name); } catch (e) { /* file:// */ }
    window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------- Privacidade */
  function updatePrivacyUI() {
    var hidden = !!db.settings.privacyHidden;
    var eye = $("iconEye");
    var eyeOff = $("iconEyeOff");
    var btn = $("btnTogglePrivacy");
    if (eye) eye.hidden = hidden;
    if (eyeOff) eyeOff.hidden = !hidden;
    if (btn) {
      btn.classList.toggle("is-on", hidden);
      btn.setAttribute("aria-pressed", hidden ? "true" : "false");
      btn.title = hidden ? "Mostrar valores" : "Ocultar valores";
    }
  }

  function updateNotificationsBadge() {
    var badge = $("notificationsBadge");
    if (!badge) return;
    var count = S.pendingExpenses(db, activeKey()).length;
    badge.textContent = String(count);
    badge.classList.toggle("has-count", count > 0);
  }

  /* ====================================================================
     TELA INÍCIO
     ==================================================================== */
  function renderHome() {
    var key = activeKey();
    var month = activeMonth();
    var totals = S.monthTotals(month);
    var pct = S.safePercent(totals.expenses, totals.revenues);
    var pending = S.pendingExpenses(db, key);
    var closed = month.status === "closed";

    $("monthPickerLabel").textContent = "Mês: " + S.monthLabelShort(key);
    var monthInput = $("monthInput");
    if (monthInput) monthInput.value = key;

    $("kpiReceita").textContent = money(totals.revenues);
    $("kpiDespesas").textContent = money(totals.expenses);
    $("kpiDespesasPct").textContent = S.fmtPercent(pct);
    $("kpiSaldo").textContent = money(totals.balance);
    $("kpiEconomizado").textContent = money(S.savedBalance(db));
    $("kpiAlertas").textContent = pending.length + (pending.length === 1 ? " Pendência" : " Pendências");
    $("capacityCaption").textContent =
      "Capacidade total de receita: " + money(totals.revenues) + " (" + S.fmtPercent(pct) + ")";

    var btnRevenue = $("btnAddRevenueTop");
    if (btnRevenue) btnRevenue.disabled = closed;

    renderBlocksArea(month);
    renderExpensePlanning(month);
    renderMonthStrip();
    renderRecurringExpensesPanel();
    renderTimeline();
    updateNotificationsBadge();
  }

  function renderBlocksArea(month) {
    var area = $("blocksArea");
    if (!area) return;
    var closed = month.status === "closed";

    if (!month.revenues.length) {
      area.innerHTML =
        '<div class="dashed-area__icon">' + ICON_WALLET + '</div>' +
        '<p class="dashed-area__title">Nenhuma receita cadastrada neste mês</p>' +
        '<p class="dashed-area__text">Defina sua receita e crie categorias para visualizar os blocos proporcionais</p>' +
        '<div class="dashed-area__actions">' +
          '<button class="btn btn-primary btn-sm" id="btnAddRevenueEmpty" type="button"' + (closed ? " disabled" : "") + '>+ Adicionar Receita</button>' +
          '<button class="btn btn-secondary btn-sm" id="btnConfigCategoriesEmpty" type="button">Configurar Categorias</button>' +
        '</div>' +
        (closed ? '<p class="dashed-area__text" style="margin-top:12px;">Este mês está fechado. Reabra em Configurações para lançar.</p>' : "");
      var btnAdd = $("btnAddRevenueEmpty");
      if (btnAdd) btnAdd.addEventListener("click", openRevenueModal);
      var btnConfig = $("btnConfigCategoriesEmpty");
      if (btnConfig) btnConfig.addEventListener("click", function () { switchTab("configuracoes"); });
      return;
    }

    var rows = month.revenues.map(function (rev) {
      var dateBR = rev.date ? S.formatDateBR(rev.date) : "—";
      return '<div class="mini-row">' +
        '<span class="mini-row__grow"><span class="mini-row__name">' + S.escapeHtml(rev.name) + '</span> ' +
        '<span class="mini-row__meta">· ' + dateBR + '</span></span>' +
        '<span class="mini-row__amount">' + money(rev.amount) + '</span>' +
        (closed ? "" : '<button class="row-icon-btn row-icon-btn--danger" data-del-revenue="' + rev.id + '" title="Excluir receita" aria-label="Excluir receita">' + ICON_TRASH + '</button>') +
      '</div>';
    }).join("");

    area.innerHTML =
      '<div class="rev-list">' +
        '<p class="rev-list__head">Receitas de ' + S.monthLabelLong(month.key) +
          (closed ? ' · <span class="status-pill status-pill--paid">Fechado</span>' : '') + '</p>' +
        rows +
      '</div>';
  }

  function renderExpensePlanning(month) {
    var body = $("expensePlanningBody");
    var btnRemove = $("btnRemoveSelected");
    var btnClear = $("btnClearMonth");
    var btnNew = $("btnNewExpenseHome");
    if (!body) return;
    var closed = month.status === "closed";

    if (selectedExpenseId &&
        !month.expenses.some(function (e) { return e.id === selectedExpenseId; })) {
      selectedExpenseId = null;
    }

    if (!month.expenses.length) {
      body.innerHTML =
        '<div class="empty-state">' +
          '<span aria-hidden="true">' + ICON_CLIPBOARD + '</span>' +
          '<p class="empty-state__title">Nenhuma despesa lançada</p>' +
          '<p class="empty-state__text">Adicione despesas para planejar seu mês</p>' +
        '</div>';
    } else {
      body.innerHTML = month.expenses.map(function (exp) {
        var cat = S.categoryById(db, exp.categoryId);
        var isSel = exp.id === selectedExpenseId;
        return '<div class="exp-row' + (isSel ? " is-selected" : "") + '" data-exp-select="' + exp.id + '" title="Clique para selecionar">' +
          '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
          '<span class="mini-row__grow"><span class="mini-row__name">' + S.escapeHtml(exp.name) + '</span><br/>' +
            '<span class="mini-row__meta">' + S.escapeHtml(cat.name) + ' · vence ' + S.formatDateBR(exp.dueDate) + '</span></span>' +
          '<span class="mini-row__amount">' + money(exp.amount) + '</span>' +
          (exp.status === "paid"
            ? '<span class="status-pill status-pill--paid">Paga</span>'
            : '<span class="status-pill">Pendente</span>') +
          (closed ? "" : '<button class="row-icon-btn row-icon-btn--danger" data-exp-delete="' + exp.id + '" title="Excluir despesa" aria-label="Excluir despesa">' + ICON_TRASH + '</button>') +
        '</div>';
      }).join("");
    }

    if (btnRemove) btnRemove.disabled = !selectedExpenseId || closed;
    if (btnClear) btnClear.disabled = !month.expenses.length || closed;
    if (btnNew) btnNew.disabled = closed;
  }

  function renderMonthStrip() {
    var strip = $("monthStrip");
    if (!strip) return;
    var key = activeKey();
    var html = "";
    for (var i = -2; i <= 2; i++) {
      var chipKey = S.addMonths(key, i);
      var month = S.getMonth(db, chipKey);
      var totals = S.monthTotals(month);
      var badge = "";
      if (chipKey === key) {
        badge = '<span class="month-chip__badge month-chip__badge--active">Ativo</span>';
      } else if (month && month.status === "closed") {
        badge = '<span class="month-chip__badge month-chip__badge--closed">Fechado</span>';
      } else {
        badge = '<span class="month-chip__badge">Rascunho</span>';
      }
      html += '<button type="button" class="card month-chip" data-month-key="' + chipKey + '">' +
        '<span class="month-chip__label">' + S.monthLabelShort(chipKey) + '</span>' +
        '<span class="month-chip__value">' + money(totals.balance) + ' ' + badge + '</span>' +
      '</button>';
    }
    strip.innerHTML = html;
  }

  function renderRecurringExpensesPanel() {
    var body = $("recurringExpensesBody");
    var btnRepeat = $("btnRepeatPrevMonth");
    if (!body) return;

    if (!db.recurringExpenses.length) {
      body.innerHTML =
        '<div class="empty-state empty-state--compact">' +
          '<p class="empty-state__title" style="margin-top:0;">Nenhum item cadastrado</p>' +
          '<p class="empty-state__text">Cadastre contas fixas para repetir nos próximos meses</p>' +
        '</div>';
      if (btnRepeat) btnRepeat.disabled = true;
      return;
    }

    if (btnRepeat) btnRepeat.disabled = false;
    body.innerHTML = db.recurringExpenses.map(function (item) {
      var cat = S.categoryById(db, item.categoryId);
      return '<div class="mini-row">' +
        '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
        '<span class="mini-row__grow"><span class="mini-row__name">' + S.escapeHtml(item.name) + '</span> ' +
        '<span class="mini-row__meta">· Todo dia ' + S.pad2(item.dayOfMonth || 1) + '</span></span>' +
        '<span class="mini-row__amount">' + money(item.amount) + '</span>' +
      '</div>';
    }).join("");
  }

  function renderTimeline() {
    if (!timelineKey) timelineKey = activeKey();
    var label = $("timelineMonthLabel");
    if (label) label.textContent = S.monthLabelLong(timelineKey);
    var input = $("timelineMonthInput");
    if (input) input.value = timelineKey;

    var body = $("timelineBody");
    if (!body) return;
    var month = S.getMonth(db, timelineKey);
    var expenses = month ? month.expenses : [];
    var days = S.daysInMonth(timelineKey);
    var html = "";

    expenses.forEach(function (exp) {
      var p = String(exp.dueDate || "").split("-");
      var day = parseInt(p[2], 10);
      if (!isFinite(day)) return;
      var left = Math.max(1, Math.min(99, (day / days) * 100));
      html += '<span class="timeline__event ' + (exp.status === "paid" ? "timeline__event--paid" : "timeline__event--pending") +
        '" style="left:' + left + '%;" title="' + S.escapeHtml(exp.name) + ' — ' + S.formatDateBR(exp.dueDate) + '"></span>';
    });

    if (timelineKey === S.currentMonthKey()) {
      var now = new Date();
      var todayLeft = Math.max(1, Math.min(99, (now.getDate() / days) * 100));
      html += '<span class="timeline__today-marker" style="left:' + todayLeft + '%;">' +
        '<span class="timeline__today-pill">Hoje: ' + now.getDate() + '/' + S.MONTHS_SHORT[now.getMonth()] + '</span>' +
      '</span>';
    }

    if (!expenses.length) {
      html += '<div class="timeline__empty"><span>Nenhum item cadastrado na linha do tempo</span></div>';
    }
    body.innerHTML = html;
  }

  function refresh() {
    if (!db) return;
    updatePrivacyUI();
    renderHome();
    if (window.CashFlow.uiSettings) window.CashFlow.uiSettings.render(ctx);
  }

  /* ------------------------------------------------- Modais do mês (Início) */
  function guardMonthOpen() {
    if (isActiveMonthClosed()) {
      toast("Este mês está fechado. Reabra em Configurações para lançar.", "error");
      return false;
    }
    return true;
  }

  function openRevenueModal() {
    if (!guardMonthOpen()) return;
    var key = activeKey();
    var now = new Date();
    var defaultDay = key === S.currentMonthKey()
      ? S.clampDay(key, now.getDate())
      : S.clampDay(key, 1);

    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Adicionar receita</h2>' +
        '<p class="modal-card__sub">Em ' + S.monthLabelLong(key) + '</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + '</button>' +
      '</div>' +
      '<div class="form-error" id="revError" hidden></div>' +
      '<form id="revenueForm" novalidate>' +
        '<div class="form-field"><label for="revName">Nome da receita</label>' +
          '<input class="input" id="revName" type="text" placeholder="Ex.: Salário" maxlength="60" /></div>' +
        '<div class="form-row-2">' +
          '<div class="form-field"><label for="revAmount">Valor (R$)</label>' +
            '<input class="input" id="revAmount" type="text" inputmode="decimal" placeholder="R$ 0,00" /></div>' +
          '<div class="form-field"><label for="revDay">Dia (1–31)</label>' +
            '<input class="input" id="revDay" type="number" min="1" max="31" step="1" value="' + defaultDay + '" /></div>' +
        '</div>' +
        '<div class="modal-card__actions">' +
          '<button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>' +
          '<button class="btn btn-primary" type="submit">Adicionar receita</button>' +
        '</div>' +
      '</form>';
    openModal(html);

    document.getElementById("revenueForm").addEventListener("submit", function (event) {
      event.preventDefault();
      var errorBox = document.getElementById("revError");
      var name = document.getElementById("revName").value.trim();
      var amount = S.parseMoneyInput(document.getElementById("revAmount").value);
      var day = parseInt(document.getElementById("revDay").value, 10);
      function showError(msg) { errorBox.textContent = msg; errorBox.hidden = false; }
      if (!name) { showError("Digite o nome da receita."); return; }
      if (!isFinite(amount) || amount <= 0) { showError("Digite um valor válido maior que zero."); return; }
      if (!isFinite(day) || day < 1 || day > 31) { showError("O dia deve estar entre 1 e 31."); return; }

      var month = activeMonth();
      month.revenues.push({
        id: S.uid("rev"),
        name: name,
        amount: amount,
        dayOfMonth: S.clampDay(key, day),
        recurringId: null,
        date: S.monthDateString(key, day)
      });
      month.revenues.sort(function (a, b) {
        return String(a.date || "").localeCompare(String(b.date || ""));
      });
      save();
      closeModal();
      toast("Receita \"" + name + "\" adicionada.", "ok");
      refresh();
    });

    setTimeout(function () {
      var input = document.getElementById("revName");
      if (input) input.focus();
    }, 30);
  }

  function openExpenseModal() {
    if (!guardMonthOpen()) return;
    var key = activeKey();
    var options = '<option value="">Sem categoria</option>' + db.categories.map(function (cat) {
      return '<option value="' + cat.id + '">' + S.escapeHtml(cat.name) + '</option>';
    }).join("");
    var defaultDue = S.monthDateString(key, 10);

    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Nova despesa</h2>' +
        '<p class="modal-card__sub">Em ' + S.monthLabelLong(key) + '</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + '</button>' +
      '</div>' +
      '<div class="form-error" id="expError" hidden></div>' +
      '<form id="expenseForm" novalidate>' +
        '<div class="form-field"><label for="expName">Nome da despesa</label>' +
          '<input class="input" id="expName" type="text" placeholder="Ex.: Aluguel" maxlength="60" /></div>' +
        '<div class="form-field"><label for="expCategory">Categoria</label>' +
          '<select class="input" id="expCategory">' + options + '</select></div>' +
        '<div class="form-row-2">' +
          '<div class="form-field"><label for="expAmount">Valor (R$)</label>' +
            '<input class="input" id="expAmount" type="text" inputmode="decimal" placeholder="R$ 0,00" /></div>' +
          '<div class="form-field"><label for="expDueDate">Vencimento</label>' +
            '<input class="input" id="expDueDate" type="date" value="' + defaultDue + '" /></div>' +
        '</div>' +
        '<div class="form-field"><label for="expStatus">Status</label>' +
          '<select class="input" id="expStatus"><option value="pending">Pendente</option><option value="paid">Paga</option></select></div>' +
        '<div class="modal-card__actions">' +
          '<button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>' +
          '<button class="btn btn-primary" type="submit">Adicionar despesa</button>' +
        '</div>' +
      '</form>';
    openModal(html);

    document.getElementById("expenseForm").addEventListener("submit", function (event) {
      event.preventDefault();
      var errorBox = document.getElementById("expError");
      var name = document.getElementById("expName").value.trim();
      var amount = S.parseMoneyInput(document.getElementById("expAmount").value);
      var dueDate = document.getElementById("expDueDate").value;
      var status = document.getElementById("expStatus").value;
      var categoryId = document.getElementById("expCategory").value || null;
      function showError(msg) { errorBox.textContent = msg; errorBox.hidden = false; }
      if (!name) { showError("Digite o nome da despesa."); return; }
      if (!isFinite(amount) || amount <= 0) { showError("Digite um valor válido maior que zero."); return; }
      if (!dueDate) { showError("Escolha a data de vencimento."); return; }

      var today = new Date();
      var todayISO = today.getFullYear() + "-" + S.pad2(today.getMonth() + 1) + "-" + S.pad2(today.getDate());
      activeMonth().expenses.push({
        id: S.uid("exp"),
        name: name,
        categoryId: categoryId,
        amount: amount,
        dueDate: dueDate,
        status: status === "paid" ? "paid" : "pending",
        paymentDate: status === "paid" ? todayISO : null,
        notes: "",
        recurringId: null,
        installmentPlanId: null,
        installmentNumber: null,
        totalInstallments: null,
        isOverridden: false
      });
      save();
      closeModal();
      toast("Despesa \"" + name + "\" adicionada.", "ok");
      refresh();
    });

    setTimeout(function () {
      var input = document.getElementById("expName");
      if (input) input.focus();
    }, 30);
  }

  function openNewTransactionModal() {
    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Nova Transação</h2>' +
        '<p class="modal-card__sub">O que você quer lançar em ' + S.monthLabelLong(activeKey()) + '?</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + '</button>' +
      '</div>' +
      '<div class="modal-card__body"><div class="choice-grid">' +
        '<button class="choice-card" id="choiceRevenue" type="button">Nova Receita<small>Salário, freela ou outro valor que entra neste mês.</small></button>' +
        '<button class="choice-card" id="choiceExpense" type="button">Nova Despesa<small>Conta, compra ou gasto com vencimento neste mês.</small></button>' +
      '</div></div>';
    openModal(html, { wide: true });
    document.getElementById("choiceRevenue").addEventListener("click", function () {
      closeModal();
      openRevenueModal();
    });
    document.getElementById("choiceExpense").addEventListener("click", function () {
      closeModal();
      openExpenseModal();
    });
  }

  /* ------------------------------------------------ Busca global (Etapa 02) */
  var searchResults = [];

  function collectSearchResults(query) {
    var q = query.trim().toLowerCase();
    var results = [];
    if (!q) return results;
    function matches(text) { return String(text || "").toLowerCase().indexOf(q) >= 0; }

    db.categories.forEach(function (cat) {
      if (matches(cat.name)) {
        results.push({ type: "Categoria", label: cat.name, meta: "Configurações", color: cat.color, tab: "configuracoes" });
      }
    });
    db.recurringRevenues.forEach(function (item) {
      if (matches(item.name)) {
        results.push({ type: "Receita fixa", label: item.name, meta: money(item.amount) + " · todo dia " + S.pad2(item.dayOfMonth || 1), tab: "configuracoes" });
      }
    });
    db.recurringExpenses.forEach(function (item) {
      if (matches(item.name)) {
        results.push({ type: "Despesa recorrente", label: item.name, meta: money(item.amount), tab: "recorrentes" });
      }
    });
    Object.keys(db.months).sort().forEach(function (key) {
      var month = db.months[key];
      month.revenues.forEach(function (rev) {
        if (matches(rev.name)) {
          results.push({ type: "Receita", label: rev.name, meta: S.formatDateBR(rev.date) + " · " + money(rev.amount), monthKey: key, tab: "inicio" });
        }
      });
      month.expenses.forEach(function (exp) {
        if (matches(exp.name)) {
          results.push({ type: "Despesa", label: exp.name, meta: S.formatDateBR(exp.dueDate) + " · " + money(exp.amount), monthKey: key, tab: "inicio" });
        }
      });
    });
    return results.slice(0, 12);
  }

  function openSearchModal() {
    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Buscar</h2>' +
        '<p class="modal-card__sub">Encontre categorias, receitas e despesas cadastradas.</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + '</button>' +
      '</div>' +
      '<div class="form-field"><input class="input" id="searchInput" type="text" placeholder="Buscar por nome..." autocomplete="off" /></div>' +
      '<div class="search-results" id="searchResults"><p class="card-subtitle">Digite para buscar em todo o CashFlow.</p></div>';
    openModal(html);

    var input = document.getElementById("searchInput");
    var box = document.getElementById("searchResults");

    function renderResults() {
      var query = input.value;
      searchResults = collectSearchResults(query);
      if (!query.trim()) {
        box.innerHTML = '<p class="card-subtitle">Digite para buscar em todo o CashFlow.</p>';
        return;
      }
      if (!searchResults.length) {
        box.innerHTML = '<p class="card-subtitle">Nada encontrado para "' + S.escapeHtml(query) + '".</p>';
        return;
      }
      box.innerHTML = searchResults.map(function (item, index) {
        var dot = item.color ? '<span class="dot" style="background:' + S.escapeHtml(item.color) + '"></span>' : "";
        return '<button type="button" class="search-result" data-search-index="' + index + '">' + dot +
          '<span class="mini-row__grow"><span class="search-result__type">' + S.escapeHtml(item.type) + '</span><br/>' +
          '<span class="mini-row__name">' + S.escapeHtml(item.label) + '</span> ' +
          '<span class="mini-row__meta">· ' + S.escapeHtml(item.meta) + '</span></span>' +
        '</button>';
      }).join("");
      box.querySelectorAll("[data-search-index]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var item = searchResults[parseInt(btn.getAttribute("data-search-index"), 10)];
          closeModal();
          if (!item) return;
          if (item.monthKey) setActiveMonth(item.monthKey);
          switchTab(item.tab || "inicio");
        });
      });
    }

    input.addEventListener("input", renderResults);
    setTimeout(function () { input.focus(); }, 30);
  }

  /* ----------------------------------------------------- Alertas (sininho) */
  function openNotificationsModal() {
    var key = activeKey();
    var pending = S.pendingExpenses(db, key);
    var today = new Date();
    var todayISO = today.getFullYear() + "-" + S.pad2(today.getMonth() + 1) + "-" + S.pad2(today.getDate());

    var items;
    if (!pending.length) {
      items = '<div class="empty-state empty-state--compact"><p class="empty-state__title" style="margin-top:0;">Nenhuma pendência</p>' +
        '<p class="empty-state__text">Nenhuma despesa pendente em ' + S.monthLabelLong(key) + '.</p></div>';
    } else {
      items = '<div class="alert-list">' + pending.map(function (exp) {
        var overdue = exp.dueDate && exp.dueDate < todayISO;
        var cat = S.categoryById(db, exp.categoryId);
        return '<div class="alert-item">' +
          '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
          '<span class="mini-row__grow"><span class="mini-row__name">' + S.escapeHtml(exp.name) + '</span><br/>' +
          '<span class="mini-row__meta">' + (overdue ? "Vencida em " : "Vence em ") + S.formatDateBR(exp.dueDate) + ' · ' + S.escapeHtml(cat.name) + '</span></span>' +
          '<strong>' + money(exp.amount) + '</strong>' +
        '</div>';
      }).join("") + '</div>';
    }

    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Alertas</h2>' +
        '<p class="modal-card__sub">' + pending.length + (pending.length === 1 ? " despesa pendente" : " despesas pendentes") + ' em ' + S.monthLabelLong(key) + '</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + '</button>' +
      '</div>' +
      '<div class="modal-card__body">' + items + '</div>' +
      '<div class="modal-card__actions"><button class="btn btn-secondary" data-modal-close>Fechar</button></div>';
    openModal(html);
  }

  /* ------------------------------------------------------- Ligações gerais */
  function pickMonth(inputEl, onPick) {
    function open() {
      try {
        if (typeof inputEl.showPicker === "function") inputEl.showPicker();
        else inputEl.click();
      } catch (e) {
        inputEl.click();
      }
    }
    inputEl.addEventListener("change", function () {
      if (S.isValidMonthKey(inputEl.value)) onPick(inputEl.value);
    });
    return open;
  }

  function bindEvents() {
    // Abas (topo + inferior mobile) e botões voltar
    document.querySelectorAll("[data-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchTab(btn.getAttribute("data-tab")); });
    });
    document.querySelectorAll("[data-goto]").forEach(function (btn) {
      btn.addEventListener("click", function () { switchTab(btn.getAttribute("data-goto")); });
    });

    // Topo: olho, busca, sininho, nova transação
    $("btnTogglePrivacy").addEventListener("click", function () {
      db.settings.privacyHidden = !db.settings.privacyHidden;
      save();
      refresh();
    });
    $("btnGlobalSearch").addEventListener("click", openSearchModal);
    $("btnNotifications").addEventListener("click", openNotificationsModal);
    $("btnNewTransaction").addEventListener("click", openNewTransactionModal);

    // Seletor de mês do Início
    var openMonth = pickMonth($("monthInput"), function (key) { setActiveMonth(key); });
    $("btnMonthPicker").addEventListener("click", openMonth);
    $("btnPrevMonth").addEventListener("click", function () {
      setActiveMonth(S.addMonths(activeKey(), -1));
    });
    $("btnNextMonth").addEventListener("click", function () {
      setActiveMonth(S.addMonths(activeKey(), 1));
    });

    // Adicionar receita (cabeçalho)
    $("btnAddRevenueTop").addEventListener("click", openRevenueModal);

    // Menu "..." do cabeçalho
    var menuBtn = $("btnHeadMenu");
    var dropdown = $("headDropdown");
    menuBtn.addEventListener("click", function (event) {
      event.stopPropagation();
      dropdown.hidden = !dropdown.hidden;
    });
    document.addEventListener("click", function (event) {
      if (!dropdown.hidden && !event.target.closest(".menu-wrap")) dropdown.hidden = true;
    });
    dropdown.querySelectorAll("[data-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        dropdown.hidden = true;
        var action = btn.getAttribute("data-action");
        if (action === "goto-settings") switchTab("configuracoes");
        else if (action === "export-json") window.CashFlow.uiSettings.handleExportJSON();
        else if (action === "export-csv") window.CashFlow.uiSettings.handleExportCSV();
      });
    });

    // Zoom/cofre e linha do tempo: ganchos da Etapa 02
    $("btnZoomIn").addEventListener("click", function () {
      toast("O gráfico de blocos chega na Etapa 02.");
    });
    $("btnZoomOut").addEventListener("click", function () {
      toast("O gráfico de blocos chega na Etapa 02.");
    });
    $("btnTimelineZoomIn").addEventListener("click", function () {
      toast("Os detalhes da linha do tempo chegam na Etapa 02.");
    });
    $("btnTimelineZoomOut").addEventListener("click", function () {
      toast("Os detalhes da linha do tempo chegam na Etapa 02.");
    });

    // Linha do tempo: seletor de mês independente
    var openTimelineMonth = pickMonth($("timelineMonthInput"), function (key) {
      timelineKey = key;
      prepareMonthForTimeline(key);
      renderTimeline();
    });
    $("btnTimelineMonth").addEventListener("click", openTimelineMonth);

    // Planejamento de despesas
    $("btnNewExpenseHome").addEventListener("click", openExpenseModal);
    $("btnRemoveSelected").addEventListener("click", function () {
      if (!selectedExpenseId || !guardMonthOpen()) return;
      var month = activeMonth();
      var target = month.expenses.filter(function (e) { return e.id === selectedExpenseId; })[0];
      if (!target) return;
      confirmDialog({
        title: "Remover despesa",
        body: "Deseja remover \"" + S.escapeHtml(target.name) + "\" (" + money(target.amount) + ") de " + S.monthLabelLong(activeKey()) + "?",
        confirmText: "Remover",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        month.expenses = month.expenses.filter(function (e) { return e.id !== selectedExpenseId; });
        selectedExpenseId = null;
        save();
        toast("Despesa removida.", "ok");
        refresh();
      });
    });
    $("btnClearMonth").addEventListener("click", function () {
      if (!guardMonthOpen()) return;
      var month = activeMonth();
      if (!month.expenses.length) return;
      confirmDialog({
        title: "Limpar mês",
        body: "Deseja apagar todas as " + month.expenses.length + " despesas lançadas em " + S.monthLabelLong(activeKey()) + "? Esta ação não pode ser desfeita.",
        confirmText: "Limpar mês",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        month.expenses = [];
        selectedExpenseId = null;
        save();
        toast("Despesas do mês apagadas.", "ok");
        refresh();
      });
    });

    // Delegações: planejamento (selecionar/excluir) e receitas do mês (excluir)
    $("expensePlanningBody").addEventListener("click", function (event) {
      var delBtn = event.target.closest("[data-exp-delete]");
      var month = activeMonth();
      if (delBtn) {
        if (!guardMonthOpen()) return;
        var delId = delBtn.getAttribute("data-exp-delete");
        var exp = month.expenses.filter(function (e) { return e.id === delId; })[0];
        if (!exp) return;
        confirmDialog({
          title: "Excluir despesa",
          body: "Deseja excluir \"" + S.escapeHtml(exp.name) + "\" (" + money(exp.amount) + ")?",
          confirmText: "Excluir",
          danger: true
        }).then(function (ok) {
          if (!ok) return;
          month.expenses = month.expenses.filter(function (e) { return e.id !== delId; });
          if (selectedExpenseId === delId) selectedExpenseId = null;
          save();
          toast("Despesa excluída.", "ok");
          refresh();
        });
        return;
      }
      var row = event.target.closest("[data-exp-select]");
      if (row) {
        var id = row.getAttribute("data-exp-select");
        selectedExpenseId = selectedExpenseId === id ? null : id;
        renderExpensePlanning(activeMonth());
      }
    });

    $("blocksArea").addEventListener("click", function (event) {
      var delBtn = event.target.closest("[data-del-revenue]");
      if (!delBtn || !guardMonthOpen()) return;
      var id = delBtn.getAttribute("data-del-revenue");
      var month = activeMonth();
      var rev = month.revenues.filter(function (r) { return r.id === id; })[0];
      if (!rev) return;
      confirmDialog({
        title: "Excluir receita",
        body: "Deseja excluir \"" + S.escapeHtml(rev.name) + "\" (" + money(rev.amount) + ")?",
        confirmText: "Excluir",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        month.revenues = month.revenues.filter(function (r) { return r.id !== id; });
        save();
        toast("Receita excluída.", "ok");
        refresh();
      });
    });

    // Faixa de meses clicável
    $("monthStrip").addEventListener("click", function (event) {
      var chip = event.target.closest("[data-month-key]");
      if (chip) setActiveMonth(chip.getAttribute("data-month-key"));
    });

    // Painel Despesas Recorrentes (Etapa 03)
    $("btnAddRecurringExpense").addEventListener("click", function () {
      toast("O cadastro de despesas recorrentes chega na Etapa 03.");
    });
    $("btnRepeatPrevMonth").addEventListener("click", function () {
      toast("A repetição de despesas recorrentes chega na Etapa 03.");
    });

    // Modal: clique fora fecha; Esc fecha
    var overlay = $("modalOverlay");
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) closeModal();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !overlay.hidden) closeModal();
    });
  }

  function prepareMonthForTimeline(key) {
    S.applyAutoClose(db);
    S.ensureMonth(db, key);
    S.generateRecurringRevenues(db, key);
    save();
  }

  /* ------------------------------------------------------------------ Init */
  function init() {
    var saved = storage.loadAll();
    db = saved ? S.normalizeState(saved) : S.createEmptyState();
    prepareActiveMonth();
    timelineKey = activeKey();
    save();

    window.CashFlow.uiSettings.bind(function () { return ctx; });
    bindEvents();

    var initialTab = "inicio";
    var hash = (window.location.hash || "").replace("#", "");
    if (TAB_NAMES.indexOf(hash) >= 0) initialTab = hash;
    switchTab(initialTab);
    refresh();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
