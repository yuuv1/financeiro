/* ============================================================================
   CASHFLOW — AVISOS NO CELULAR (js/notify.js)
   ----------------------------------------------------------------------------
   Notificações nativas do dispositivo (Notification API + Service Worker)
   sobre contas atrasadas e a vencer — sem servidor, 100% local:

   - Página: quando o app fica ativo (abriu agora / voltou do background /
     intervalo de 15 min), calcula o resumo de urgências e mostra a
     notificação via SW registration.showNotification (fallback new
     Notification). Dedupe: no máximo 1 aviso por dia, ou antes se o
     conjunto de urgências mudar (nova conta atrasada, por exemplo).
   - SW (sw.js): recebe um snapshot do resumo via postMessage e guarda em
     cache; no evento periodicsync (PWA instalado, Android/Chrome) mostra o
     lembrete diário MESMO COM O APP FECHADO. notificationclick foca/abre o
     app.
   - Preferências por aparelho (permissão é por dispositivo) ficam em meta
     (CashFlow.storage), não no documento sincronizado na nuvem.
   - Privacidade respeitada: com valores ocultos, o aviso não mostra R$.

   Limitações honestas: iOS exige "Adicionar à Tela de Início" e, ainda
   assim, lembretes com o app fechado só via push com servidor (v2). No
   Android, periodicsync exige o app instalado e uso regular.
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var storage = window.CashFlow.storage;

  var ctx = null;                 // { getDB, toast }
  var swRegistration = null;      // preenchido quando o SW está pronto
  var timer = null;

  var PERIODIC_TAG = "cashflow-reminder";
  var PERIODIC_MIN_INTERVAL = 12 * 60 * 60 * 1000;   // 12h
  var TICK_INTERVAL = 15 * 60 * 1000;                // 15 min com o app aberto

  function $(id) { return document.getElementById(id); }
  function getMeta(key) { try { return storage.getMeta(key); } catch (e) { return null; } }
  function setMeta(key, value) { try { return storage.setMeta(key, value); } catch (e) { return false; } }

  function isEnabled() { return getMeta("notifyEnabled") === true; }
  function daysAhead() {
    var v = Number(getMeta("notifyDays"));
    return (v === 1 || v === 7) ? v : 3;
  }
  function dayToken() { return new Date().toDateString(); }

  function isSupported() {
    try { return typeof window.Notification !== "undefined"; } catch (e) { return false; }
  }
  function permission() {
    try { return window.Notification.permission; } catch (e) { return "denied"; }
  }

  /** requestPermission cobre a API antiga (callback) e a atual (Promise). */
  function requestPermission() {
    return new Promise(function (resolve) {
      try {
        var result = window.Notification.requestPermission(function (perm) { resolve(perm); });
        if (result && typeof result.then === "function") {
          result.then(resolve, function () { resolve("denied"); });
        }
      } catch (e) { resolve("denied"); }
    });
  }

  /* --------------------------------------------------------- Resumo/urgências */
  /** Resumo para o aviso: atrasadas + a vencer dentro da antecedência. */
  function computeSnapshot(db) {
    var days = daysAhead();
    var urgent = S.urgentExpenses(db || (ctx && ctx.getDB()), days);
    var today = S.todayISO();
    var overdue = 0, soon = 0, total = 0, minDate = null;
    urgent.forEach(function (u) {
      var exp = u.expense;
      total += exp.amount;
      if (u.displayStatus === "overdue" || exp.dueDate < today) overdue++;
      else soon++;
      if (!minDate || exp.dueDate < minDate) minDate = exp.dueDate;
    });
    var hidden = !!(db || (ctx && ctx.getDB())).settings.privacyHidden;
    return {
      at: Date.now(),
      days: days,
      count: urgent.length,
      overdue: overdue,
      soon: soon,
      total: total,
      minDate: minDate,
      hidden: hidden,
      title: "CashFlow — contas para pagar",
      body: buildBody(overdue, soon, days, total, hidden),
      sentDay: null
    };
  }

  function buildBody(overdue, soon, days, total, hidden) {
    var parts = [];
    if (overdue > 0) parts.push(overdue === 1 ? "1 conta atrasada" : overdue + " contas atrasadas");
    if (soon > 0) {
      parts.push(soon === 1
        ? (days === 1 ? "1 vence hoje" : "1 vence em até " + days + " dias")
        : (days === 1 ? soon + " vencem hoje" : soon + " vencem em até " + days + " dias"));
    }
    if (!parts.length) return "";
    var body = parts.join(" · ");
    if (!hidden && total > 0) body += " · Total: " + S.fmtMoneyShort(total, false);
    return body;
  }

  function fingerprint(snap) {
    return [snap.count, snap.overdue, snap.soon, snap.minDate || "-"].join("/");
  }

  /* ---------------------------------------------------------- Mostrar aviso */
  function showNotification(snap) {
    var options = {
      body: snap.body,
      icon: "./assets/icons/icon-192.png",
      badge: "./assets/icons/icon-192.png",
      tag: "cashflow-urgent",
      renotify: true,
      data: { url: "./index.html" }
    };
    try {
      if (swRegistration && swRegistration.showNotification) {
        return swRegistration.showNotification(snap.title, options);
      }
      if (isSupported() && permission() === "granted") {
        var n = new window.Notification(snap.title, options);
        if (n && n.addEventListener) {
          n.addEventListener("click", function () {
            try { window.focus(); } catch (e) { /* noop */ }
          });
        }
        return Promise.resolve();
      }
    } catch (e) { /* noop */ }
    return Promise.resolve();
  }

  /** Avalia se um aviso deve sair agora (página viva) e mostra.
      dbOverride: injeção para testes (senão usa o documento do app). */
  function tick(force, dbOverride) {
    if (!ctx || !ctx.getDB()) return;
    var db = dbOverride || ctx.getDB();
    var snap = computeSnapshot(db);

    // Snapshot para o SW (periodicsync roda com o app fechado).
    postSnapshot(snap);

    if (!isEnabled() || !isSupported() || permission() !== "granted") return;
    if (!snap.count) { setMeta("notifyLastDay", dayToken()); setMeta("notifyLastFp", ""); return; }

    var fp = fingerprint(snap);
    var lastDay = getMeta("notifyLastDay");
    var lastFp = getMeta("notifyLastFp");
    if (!force && lastDay === dayToken() && lastFp === fp) return;

    showNotification(snap);
    setMeta("notifyLastDay", dayToken());
    setMeta("notifyLastFp", fp);
  }

  /* ------------------------------------------------- SW: snapshot + periodic */
  function postSnapshot(snap) {
    try {
      var target = (swRegistration && swRegistration.active) ||
        (navigator.serviceWorker && navigator.serviceWorker.controller);
      if (target && target.postMessage) {
        target.postMessage({ type: "NOTIFY_SNAPSHOT", snapshot: snap });
      }
    } catch (e) { /* noop */ }
  }

  function registerPeriodicSync() {
    if (!navigator.serviceWorker || !swRegistration) return;
    if (!swRegistration.periodicSync) return;
    try {
      swRegistration.periodicSync.register(PERIODIC_TAG, { minInterval: PERIODIC_MIN_INTERVAL })
        .then(function () { renderCard(); })
        .catch(function () { /* exige PWA instalado + engajamento */ });
    } catch (e) { /* noop */ }
  }

  function watchSW() {
    if (!navigator.serviceWorker) return;
    navigator.serviceWorker.ready.then(function (reg) {
      swRegistration = reg;
      registerPeriodicSync();
      renderCard();
    }).catch(function () { /* noop */ });
  }

  /* ------------------------------------------------------------ Card Config */
  function segBtn(days, label, current) {
    return '<button type="button" class="seg-btn' + (current === days ? " is-selected" : "") +
      '" data-notify-days="' + days + '" role="radio" aria-checked="' + (current === days) + '">' +
      label + "</button>";
  }

  function renderCard() {
    var area = $("notifyStatusArea");
    if (!area) return;

    if (!isSupported()) {
      area.innerHTML = '<p class="pwa-hint">Este navegador não suporta notificações do sistema. ' +
        "Instale o CashFlow como aplicativo (card abaixo) para receber os avisos.</p>";
      return;
    }

    var perm = permission();
    var enabled = isEnabled();
    var days = daysAhead();

    var permPill = $("notifyPermPill");
    if (permPill) {
      permPill.hidden = false;
      if (perm === "granted") { permPill.textContent = enabled ? "Ativas ✓" : "Permitidas"; }
      else if (perm === "denied") { permPill.textContent = "Bloqueadas"; }
      else { permPill.textContent = "Permissão pendente"; }
    }

    var denied = perm === "denied";
    var html =
      '<div class="field-row">' +
        '<span id="notifyToggleLabel">Avisar sobre contas atrasadas e a vencer</span>' +
        '<label class="switch" aria-labelledby="notifyToggleLabel">' +
          '<input type="checkbox" id="notifyToggle" ' + (enabled ? "checked" : "") + (denied ? " disabled" : "") + " />" +
          '<span class="switch__track"></span>' +
        "</label>" +
      "</div>";

    html += '<div class="notify-days-row' + (enabled ? "" : " is-off") + '">' +
      '<span class="field-label">Antecedência do aviso:</span>' +
      '<div class="seg-group notify-days-seg" id="notifyDaysSeg" role="radiogroup" aria-label="Antecedência do aviso">' +
        segBtn(1, "Vence hoje", days) + segBtn(3, "3 dias", days) + segBtn(7, "7 dias", days) +
      "</div></div>";

    html += '<div class="backup-actions">' +
      '<button class="btn btn-secondary btn-sm" id="btnNotifyTest"' + (enabled && perm === "granted" ? "" : " disabled") + ">Enviar notificação de teste</button>" +
      "</div>";

    if (denied) {
      html += '<p class="pwa-hint">Notificações <strong>bloqueadas</strong> neste navegador. ' +
        "Libere o acesso às notificações deste site nas configurações do navegador e recarregue.</p>";
    } else {
      html += '<p class="pwa-hint" id="notifyHint">' + hintFor(perm, enabled) + "</p>";
    }

    area.innerHTML = html;

    var toggle = $("notifyToggle");
    if (toggle) toggle.addEventListener("change", handleToggleChange);
    var seg = $("notifyDaysSeg");
    if (seg) seg.addEventListener("click", handleDaysClick);
    var test = $("btnNotifyTest");
    if (test) test.addEventListener("click", handleTestClick);
  }

  function hintFor(perm, enabled) {
    var periodic = swRegistration && swRegistration.periodicSync;
    if (perm !== "granted" || !enabled) {
      return "Ao ativar, o navegador pede permissão para enviar avisos. " +
        "Você recebe 1 aviso por dia (ou antes, se uma conta nova atrasar) quando abre o app.";
    }
    var base = "Você recebe 1 aviso por dia (ou antes, se uma conta nova atrasar) quando abre o app.";
    if (periodic) {
      return base + " Com o app instalado, o lembrete diário chega mesmo com o CashFlow fechado.";
    }
    return base + " Para lembretes com o app fechado, instale o CashFlow (card abaixo) e use-o normalmente — " +
      "o Android agenda o lembrete diário automaticamente.";
  }

  function handleToggleChange(event) {
    var on = !!event.target.checked;
    if (!on) {
      setMeta("notifyEnabled", false);
      renderCard();
      if (ctx && ctx.toast) ctx.toast("Notificações desativadas neste aparelho.", "ok");
      return;
    }
    requestPermission().then(function (perm) {
      if (perm === "granted") {
        setMeta("notifyEnabled", true);
        setMeta("notifyLastDay", null);
        setMeta("notifyLastFp", "");
        watchSW();
        renderCard();
        if (ctx && ctx.toast) ctx.toast("Notificações ativadas. Você será avisado sobre contas para pagar.", "ok");
        tick(true);   // primeira avaliação logo após ativar
      } else {
        event.target.checked = false;
        renderCard();
        if (ctx && ctx.toast) {
          ctx.toast(perm === "denied"
            ? "Permissão negada — libere nas configurações do navegador para ativar."
            : "Permissão não concedida. Tente novamente.", "err");
        }
      }
    });
  }

  function handleDaysClick(event) {
    var btn = event.target.closest("[data-notify-days]");
    if (!btn) return;
    var days = Number(btn.getAttribute("data-notify-days"));
    if (days !== 1 && days !== 3 && days !== 7) return;
    setMeta("notifyDays", days);
    setMeta("notifyLastDay", null);   // antecedência nova pode revelar contas
    setMeta("notifyLastFp", "");
    renderCard();
    tick(true);
  }

  function handleTestClick() {
    if (!isSupported() || permission() !== "granted" || !isEnabled()) return;
    var snap = computeSnapshot(ctx.getDB());
    if (!snap.count) {
      snap.body = "Nenhuma conta atrasada ou a vencer no período. Tudo em ordem! ✓";
    }
    showNotification(snap);
  }

  /* -------------------------------------------------------------- Inicialização */
  function bind(getContext) {
    ctx = getContext();
    renderCard();
    watchSW();

    // App ficou ativo: avaliar aviso (abertura do app / volta do background /
    // volta do bfcache). O atraso curto evita concorrer com o boot.
    var evaluateWhenActive = function () {
      setTimeout(function () { tick(false); }, 1200);
    };
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState === "visible") evaluateWhenActive();
    });
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) evaluateWhenActive();
    });
    try {
      if (document.visibilityState === "visible") evaluateWhenActive();
    } catch (e) { /* noop */ }
    // App aberto em segundo plano (Android): checagem periódica enquanto vivo.
    timer = setInterval(function () { tick(false); }, TICK_INTERVAL);
    window.addEventListener("online", function () { tick(false); });
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.notify = {
    bind: bind,
    renderCard: renderCard,
    tick: tick,
    test: handleTestClick,
    computeSnapshot: computeSnapshot,
    isEnabled: isEnabled,
    daysAhead: daysAhead,
    isSupported: isSupported,
    permission: permission
  };
})();
