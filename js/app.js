/* ============================================================================
   CASHFLOW — APP PRINCIPAL (js/app.js)
   ----------------------------------------------------------------------------
   Núcleo compartilhado (Etapa 01, mantido):
   - estado global + ciclo salvar/refresh via CashFlow.storage
   - navegação das 5 abas (topo + barra inferior mobile)
   - modal genérico, confirmações, toasts (com Desfazer de 5s da Etapa 02)
   - modo privacidade (olho), seletor de mês, badge do sininho
   Delegações:
   - aba Início ............ js/ui-dashboard.js (+ js/blocks.js)
   - popups/modais ......... js/modals.js
   - aba Configurações ..... js/ui-settings.js
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var storage = window.CashFlow.storage;

  var ICON_X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  var db = null;
  var currentTab = "inicio";
  var modalOnClose = null;

  function $(id) { return document.getElementById(id); }
  function activeKey() { return db.settings.activeMonth; }

  /* --------------------------------------------------------- Persistência */
  function save(opts) {
    storage.saveAll(db, opts);
  }

  function replaceData(newData) {
    db = S.normalizeState(newData);
    if (window.CashFlow.theme) window.CashFlow.theme.apply(db.settings.theme);
    prepareActiveMonth();
    if (window.CashFlow.uiDashboard) {
      window.CashFlow.uiDashboard.setSelectedExpense(null);
    }
    save();
    refresh();
  }

  /** Garante mês ativo criado, fechamento automático e geração recorrente. */
  function prepareActiveMonth() {
    S.applyAutoClose(db);
    S.ensureMonth(db, activeKey());
    S.generateAllRecurring(db, activeKey());
  }

  function prepareTimelineMonth(key) {
    S.applyAutoClose(db);
    S.ensureMonth(db, key);
    S.generateAllRecurring(db, key);
    save({ track: false });   // estrutural: não vence o LWW do outro aparelho
  }

  function setActiveMonth(key) {
    if (!S.isValidMonthKey(key)) return;
    db.settings.activeMonth = key;
    if (window.CashFlow.uiDashboard) {
      window.CashFlow.uiDashboard.setSelectedExpense(null);
    }
    prepareActiveMonth();
    save({ track: false });   // estrutural: trocar de mês não é edição
    if (window.CashFlow.uiDashboard) {
      window.CashFlow.uiDashboard.setTimelineMonth(key);
    }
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

  /** Toast com botão Desfazer por 5 segundos (Etapa 02). */
  function toastUndo(message, undoFn) {
    var wrap = $("toastWrap");
    if (!wrap) return;
    var el = document.createElement("div");
    el.className = "toast toast--undo";
    var text = document.createElement("span");
    text.textContent = message;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast__undo-btn";
    btn.textContent = "Desfazer";
    el.appendChild(text);
    el.appendChild(btn);
    wrap.appendChild(el);

    var dismissed = false;
    var timer = setTimeout(dismiss, 5000);
    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timer);
      el.style.opacity = "0";
      el.style.transition = "opacity .3s";
      setTimeout(function () { el.remove(); }, 320);
    }
    btn.addEventListener("click", function () {
      dismiss();
      if (typeof undoFn === "function") undoFn();
    });
  }

  /* ---------------------------------------------------------------- Modal */
  function openModal(html, opts) {
    opts = opts || {};
    var overlay = $("modalOverlay");
    var card = $("modalCard");
    modalOnClose = opts.onClose || null;
    card.className = "modal-card" + (opts.wide ? " modal-card--wide" : "");
    card.innerHTML = html;
    // Alça de arrastar do bottom sheet (celular <= 768px); oculta no desktop.
    var handle = document.createElement("div");
    handle.className = "modal-card__handle";
    handle.setAttribute("aria-hidden", "true");
    card.insertBefore(handle, card.firstChild);
    bindSheetDrag(handle, card);
    overlay.hidden = false;
    card.querySelectorAll("[data-modal-close]").forEach(function (btn) {
      btn.addEventListener("click", function () { closeModal(); });
    });
    if (typeof opts.onMount === "function") opts.onMount(card);
  }

  /** Gesto opcional de fechar o bottom sheet puxando a alça (> 80px). */
  function bindSheetDrag(handle, card) {
    var startY = null;
    handle.addEventListener("touchstart", function (event) {
      if (event.touches && event.touches.length === 1) {
        startY = event.touches[0].clientY;
        card.style.transition = "none";
      }
    }, { passive: true });
    handle.addEventListener("touchmove", function (event) {
      if (startY == null) return;
      var dy = event.touches[0].clientY - startY;
      if (dy > 0) card.style.transform = "translateY(" + dy + "px)";
    }, { passive: true });
    handle.addEventListener("touchend", function (event) {
      if (startY == null) return;
      var endY = event.changedTouches && event.changedTouches.length
        ? event.changedTouches[0].clientY : startY;
      var dy = endY - startY;
      startY = null;
      card.style.transition = "";
      card.style.transform = "";
      if (dy > 80) closeModal();
    });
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
          '<div><h2 class="modal-card__title">' + S.escapeHtml(opts.title || "Confirmar") + "</h2></div>" +
          '<button class="row-icon-btn" id="confirmCloseBtn" aria-label="Fechar">' + ICON_X + "</button>" +
        "</div>" +
        '<div class="modal-card__body">' + (opts.body || "") + "</div>" +
        '<div class="modal-card__actions">' +
          '<button class="btn btn-secondary" id="confirmCancelBtn">' + S.escapeHtml(opts.cancelText || "Cancelar") + "</button>" +
          '<button class="btn ' + (opts.danger ? "btn-danger" : "btn-primary") + '" id="confirmOkBtn">' + S.escapeHtml(opts.confirmText || "Confirmar") + "</button>" +
        "</div>";
      openModal(html, {
        onClose: function () { if (!settled) { settled = true; resolve(false); } }
      });
      $("confirmOkBtn").addEventListener("click", function () { done(true); });
      $("confirmCancelBtn").addEventListener("click", function () { done(false); });
      $("confirmCloseBtn").addEventListener("click", function () { done(false); });
    });
  }

  /* Contexto compartilhado com os módulos de UI */
  var ctx = {
    getDB: function () { return db; },
    save: save,
    refresh: refresh,
    toast: toast,
    toastUndo: toastUndo,
    confirm: confirmDialog,
    openModal: openModal,
    closeModal: closeModal,
    replaceData: replaceData,
    switchTab: switchTab,
    setActiveMonth: setActiveMonth,
    setSelectedExpense: function (id) {
      if (window.CashFlow.uiDashboard) {
        window.CashFlow.uiDashboard.setSelectedExpense(id);
      }
    },
    getSelectedExpenseId: function () {
      return window.CashFlow.uiDashboard
        ? window.CashFlow.uiDashboard.getSelectedExpenseId()
        : null;
    }
  };

  /* ------------------------------------------------------------ Navegação */
  var TAB_NAMES = ["inicio", "recorrentes", "fluxo", "relatorios", "configuracoes"];

  function switchTab(name) {
    if (TAB_NAMES.indexOf(name) < 0) name = "inicio";
    currentTab = name;
    // Estado da aba no <body> para regras CSS por tela (chrome mobile por aba).
    try { document.body.setAttribute("data-tab", name); } catch (e) { /* sem DOM */ }
    document.querySelectorAll(".nav-tab, .bottom-nav__item").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-tab") === name);
    });
    document.querySelectorAll(".tab-panel").forEach(function (panel) {
      var isActive = panel.getAttribute("data-panel") === name;
      panel.classList.toggle("is-active", isActive);
      panel.hidden = !isActive;
    });
    /* Gráficos canvas precisam de layout real: os relatórios são renderizados
       com o painel escondido (clientWidth 0 → fallback), então repintamos ao
       ENTRAR na aba — canvas do tamanho certo, sem espremer nem estourar. */
    if (name === "relatorios" && window.CashFlow.uiReports &&
        window.CashFlow.uiReports.render) {
      window.CashFlow.uiReports.render(ctx);
    }
    /* Mesmo princípio no Início: o mosaico é desenhado com a largura medida
       do painel — re-pintar ao entrar garante largura nova (janela mudou de
       tamanho enquanto o Início estava escondido) e mata o vão à direita. */
    if (name === "inicio" && window.CashFlow.uiDashboard &&
        window.CashFlow.uiDashboard.render) {
      window.CashFlow.uiDashboard.render(ctx);
    }
    try { window.history.replaceState(null, "", "#" + name); } catch (e) { /* file:// */ }
    window.scrollTo(0, 0);
  }

  /**
   * Percentual com variante por viewport: desktop = fmtPercent (1 casa);
   * mobile = fmtPercentMobile (refs: inteiro a partir de 10%).
   */
  function pctDual(v) {
    return '<span class="hide-mobile">' + S.fmtPercent(v) + "</span>" +
      '<span class="only-mobile">' + S.fmtPercentMobile(v) + "</span>";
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
    document.querySelectorAll(".js-privacy-toggle").forEach(function (b) {
      b.classList.toggle("is-on", hidden);
      b.setAttribute("aria-pressed", hidden ? "true" : "false");
      b.title = hidden ? "Mostrar valores" : "Ocultar valores";
    });
  }

  /** Badge do sininho: atrasadas + vencendo em até 3 dias (todas as contas). */
  function updateNotificationsBadge() {
    var badge = $("notificationsBadge");
    if (!badge) return;
    var count = S.urgentExpenses(db, 3).length;
    badge.textContent = String(count);
    badge.classList.toggle("has-count", count > 0);
  }

  function refresh() {
    if (!db) return;
    updatePrivacyUI();
    if (window.CashFlow.uiDashboard) window.CashFlow.uiDashboard.render(ctx);
    if (window.CashFlow.uiRecurring) window.CashFlow.uiRecurring.render(ctx);
    if (window.CashFlow.uiCashflow) window.CashFlow.uiCashflow.render(ctx);
    if (window.CashFlow.uiReports) window.CashFlow.uiReports.render(ctx);
    if (window.CashFlow.uiSettings) window.CashFlow.uiSettings.render(ctx);
    updateNotificationsBadge();
    var label = $("monthPickerLabel");
    if (label) label.textContent = "Mês: " + S.monthLabelShort(activeKey());
    var labelShort = $("monthPickerLabelShort");
    if (labelShort) labelShort.textContent = S.monthLabelShort(activeKey());
    var statusPill = $("monthStatusPill");
    if (statusPill) {
      var m = S.getMonth(db, activeKey());
      var t = S.monthTotals(m);
      var isOver = t.expenses > t.revenues && t.expenses > 0;
      var monthRow = statusPill.closest ? statusPill.closest(".ph-row--month") : null;
      if (monthRow) monthRow.classList.toggle("is-over", isOver);
      if (isOver) {
        var overPct = t.revenues > 0 ? S.safePercent(t.expenses, t.revenues) : 0;
        statusPill.innerHTML = "Estouro&nbsp;" + (t.revenues > 0 ? pctDual(overPct) : "");
        statusPill.className = "month-status-pill month-status-pill--over";
      } else if (m && m.status === "closed") {
        statusPill.textContent = "Fechado";
        statusPill.className = "month-status-pill month-status-pill--closed";
      } else {
        statusPill.textContent = "Ativo";
        statusPill.className = "month-status-pill";
      }
    }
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

    // Topo: olho, lupa, sininho (popover), nova transação (abas)
    function togglePrivacy() {
      db.settings.privacyHidden = !db.settings.privacyHidden;
      save();
      refresh();
    }
    $("btnTogglePrivacy").addEventListener("click", togglePrivacy);
    document.querySelectorAll(".js-privacy-toggle").forEach(function (btn) {
      btn.addEventListener("click", togglePrivacy);
    });
    var btnNewMobileRec = $("btnNewMobileRecurring");
    if (btnNewMobileRec) btnNewMobileRec.addEventListener("click", function () {
      window.CashFlow.modals.openNewTransaction();
    });
    $("btnGlobalSearch").addEventListener("click", function () {
      window.CashFlow.modals.openSearch();
    });
    $("btnNotifications").addEventListener("click", function (event) {
      event.stopPropagation();
      window.CashFlow.modals.toggleNotifications();
    });
    $("btnNewTransaction").addEventListener("click", function () {
      window.CashFlow.modals.openNewTransaction();
    });

    // Seletor de mês do Início
    var openMonth = pickMonth($("monthInput"), function (key) { setActiveMonth(key); });
    $("btnMonthPicker").addEventListener("click", openMonth);
    $("btnPrevMonth").addEventListener("click", function () {
      setActiveMonth(S.addMonths(activeKey(), -1));
    });
    $("btnNextMonth").addEventListener("click", function () {
      setActiveMonth(S.addMonths(activeKey(), 1));
    });

    // Linha do tempo: seletor de mês independente + zoom
    var openTimelineMonth = pickMonth($("timelineMonthInput"), function (key) {
      prepareTimelineMonth(key);
      if (window.CashFlow.uiDashboard) window.CashFlow.uiDashboard.setTimelineMonth(key);
    });
    $("btnTimelineMonth").addEventListener("click", openTimelineMonth);

    // Adicionar receita (cabeçalho)
    $("btnAddRevenueTop").addEventListener("click", function () {
      window.CashFlow.modals.openRevenueEditor(null, activeKey());
    });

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

    // Modal: clique fora fecha; Esc fecha (modal e popover do sino)
    var overlay = $("modalOverlay");
    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) closeModal();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        if (!overlay.hidden) closeModal();
        if (window.CashFlow.modals) window.CashFlow.modals.closeNotifications();
      }
    });
  }

  /* ------------------------------------------------------------------ Init */
  /** Meses passados abertos COM dados, antes do fechamento automático. */
  function openPastMonthsWithData() {
    var current = S.currentMonthKey();
    return Object.keys(db.months).filter(function (key) {
      var m = db.months[key];
      return m && m.status === "open" && key < current &&
        ((m.revenues || []).length > 0 || (m.expenses || []).length > 0);
    }).sort();
  }

  /** Atalhos do PWA (manifest shortcuts): ?action=new-expense e ?tab=... */
  function handleStartParams() {
    var params;
    try {
      params = new URLSearchParams(window.location.search || "");
    } catch (e) {
      return;
    }
    var tab = params.get("tab");
    if (tab) {
      var map = {
        cashflow: "fluxo", fluxo: "fluxo",
        home: "inicio", inicio: "inicio",
        recurring: "recorrentes", recorrentes: "recorrentes",
        reports: "relatorios", relatorios: "relatorios",
        settings: "configuracoes", configuracoes: "configuracoes"
      };
      if (map[tab]) switchTab(map[tab]);
    }
    var action = params.get("action");
    if (action === "new-expense") {
      window.CashFlow.modals.openExpenseEditor(null, activeKey());
    }
    // Limpa a URL para não reabrir o atalho ao recarregar a página.
    try {
      if ((tab || action) && window.history.replaceState) {
        window.history.replaceState(null, "", window.location.pathname + window.location.hash);
      }
    } catch (e) { /* file:// */ }
  }

  function init() {
    var saved = storage.loadAll();
    db = saved ? S.normalizeState(saved) : S.createEmptyState();

    // Aparência: aplica o tema persistido e acompanha o sistema em "system".
    if (window.CashFlow.theme) {
      window.CashFlow.theme.apply(db.settings.theme);
      window.CashFlow.theme.watchSystem(function () { return db.settings.theme; });
    }
    var pastWithData = db.settings.autoCloseMonth ? openPastMonthsWithData() : [];
    prepareActiveMonth();
    save({ track: false });   // abrir o app NÃO conta como edição (bug do LWW)
    var autoClosed = pastWithData.filter(function (key) {
      var m = S.getMonth(db, key);
      return m && m.status === "closed";
    });

    window.CashFlow.uiSettings.bind(function () { return ctx; });
    window.CashFlow.uiRecurring.bind(function () { return ctx; });
    window.CashFlow.modals.bind(function () { return ctx; });
    window.CashFlow.uiDashboard.bind(function () { return ctx; });
    window.CashFlow.uiCashflow.bind(function () { return ctx; });
    window.CashFlow.uiReports.bind(function () { return ctx; });
    if (window.CashFlow.pwa && window.CashFlow.pwa.bind) {
      window.CashFlow.pwa.bind(function () { return ctx; });
    }
    if (window.CashFlow.notify && window.CashFlow.notify.bind) {
      window.CashFlow.notify.bind(function () { return ctx; });
    }

    // Nuvem: adota o documento mais novo vindo da sincronização (LWW) e
    // re-renderiza; liga o card de Configurações e os gatilhos automáticos.
    storage.setRemoteDocHandler(function (remoteDoc) {
      replaceData(remoteDoc);
    });
    if (window.CashFlow.cloudUI && window.CashFlow.cloudUI.bind) {
      window.CashFlow.cloudUI.bind();
    }
    storage.startSync();

    bindEvents();

    if (window.CashFlow.uiDashboard) {
      window.CashFlow.uiDashboard.setTimelineMonth(activeKey());
    }

    var initialTab = "inicio";
    var hash = (window.location.hash || "").replace("#", "");
    if (TAB_NAMES.indexOf(hash) >= 0) initialTab = hash;
    switchTab(initialTab);
    refresh();
    handleStartParams();

    if (autoClosed.length === 1) {
      toast("Mês " + S.monthLabelShort(autoClosed[0]) +
        " fechado automaticamente. Saldo Economizado atualizado.", "ok");
    } else if (autoClosed.length > 1) {
      toast(autoClosed.length + " meses fechados automaticamente. Saldo Economizado atualizado.", "ok");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
