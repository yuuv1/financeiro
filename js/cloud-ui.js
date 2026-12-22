/* ==========================================================================
   CashFlow — PWA · Sincronização na nuvem (card de Configurações)
   -----------------------------------------------------------------------------
   UI do "Sincronização na nuvem": entrar/criar conta (e-mail e senha), sair,
   sincronizar agora e o estado atual (na nuvem, offline, pendente...). As
   falhas SEMPRE continuam gravadas neste dispositivo (offline-first); a
   UI nunca mostra erro técnico para o usuário. Fonte da verdade de dados:
   CashFlow.storage (js/cloud.js só fala HTTP).
   ========================================================================== */
(function () {
  "use strict";

  var bound = false;
  var lastStatus = null;

  /* ------------------------------------------------------------- utilitários */
  function $(id) { return document.getElementById(id); }
  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }
  function money(n) {
    return "R$ " + (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  /* ------------------------------------------------------------------ estado */
  var STATE_TEXT = {
    unconfigured: "Sincronização ainda não configurada.",
    auth: "Entre na sua conta para salvar na nuvem.",
    offline: "Sem conexão — tudo salvo neste dispositivo. Sobe quando voltar a internet.",
    syncing: "Sincronizando com a nuvem…",
    synced: "Tudo sincronizado na nuvem.",
    error: "Não foi possível falar com a nuvem. Seus dados continuam salvos aqui."
  };

  function stateLabel(st) {
    var st2 = window.CashFlow.storage.getSyncStatus();
    if (st2.state === "synced") {
      if (st2.pending) return "Alterações salvas aqui — enviando para a nuvem…";
      return "Tudo sincronizado na nuvem.";
    }
    return STATE_TEXT[st2.state] || "";
  }

  function renderCard() {
    var st = window.CashFlow.storage.getSyncStatus();
    lastStatus = st;

    show("syncNotConfigured", !st.configured);
    show("syncBody", st.configured);
    show("syncAuthed", st.authed);
    show("syncAuth", st.configured && !st.authed);

    var statusLine = $("syncStatusLine");
    if (statusLine) {
      statusLine.textContent = stateLabel(st);
      statusLine.className = "sync-status" +
        (st.state === "synced" && !st.pending ? " is-ok" : "") +
        (st.state === "error" ? " is-err" : "") +
        (st.state === "offline" ? " is-off" : "");
    }

    var acc = $("syncAccountEmail");
    if (acc) acc.textContent = st.email || "";
    var syncBtn = $("syncNowBtn");
    if (syncBtn) syncBtn.disabled = st.state === "syncing";
    var lastEl = $("syncLastAt");
    if (lastEl) {
      lastEl.textContent = st.lastSyncAt
        ? "Última sincronização: " + new Date(st.lastSyncAt).toLocaleString("pt-BR")
        : "";
    }
  }

  /* --------------------------------------------------------------- ações UI */
  function withBusy(btn, busy) {
    if (!btn) return;
    btn.disabled = !!busy;
  }

  function login() {
    var email = ($("syncEmail") || {}).value || "";
    var password = ($("syncPassword") || {}).value || "";
    if (!email.trim() || !password) {
      var err = $("syncMsg");
      if (err) err.textContent = "Preencha e-mail e senha para entrar.";
      return;
    }
    var btn = $("syncLoginBtn");
    withBusy(btn, true);
    window.CashFlow.storage.signIn(email.trim(), password).then(function () {
      withBusy(btn, false);
      var msg = $("syncMsg"); if (msg) msg.textContent = "";
      renderCard();
    }, function () {
      withBusy(btn, false);
      var msg = $("syncMsg");
      if (msg) msg.textContent = "Não foi possível entrar. Confira e-mail e senha (ou crie uma conta).";
    });
  }

  function signup() {
    var email = ($("syncEmail") || {}).value || "";
    var password = ($("syncPassword") || {}).value || "";
    if (!email.trim() || password.length < 6) {
      var msg = $("syncMsg");
      if (msg) msg.textContent = "Informe um e-mail válido e uma senha com pelo menos 6 caracteres.";
      return;
    }
    var btn = $("syncSignupBtn");
    withBusy(btn, true);
    window.CashFlow.storage.signUp(email.trim(), password).then(function (result) {
      withBusy(btn, false);
      var msg = $("syncMsg");
      if (result && result.needsConfirm) {
        if (msg) msg.textContent = "Conta criada! Confirme no link que enviamos ao seu e-mail e volte para entrar.";
      } else {
        if (msg) msg.textContent = "";
        renderCard();
      }
    }, function () {
      withBusy(btn, false);
      var m2 = $("syncMsg");
      if (m2) m2.textContent = "Não foi possível criar a conta agora. Tente de novo em instantes.";
    });
  }

  function logout() {
    window.CashFlow.storage.signOut().then(function () {
      var msg = $("syncMsg"); if (msg) msg.textContent = "";
      renderCard();
    });
  }

  function syncNow() {
    var btn = $("syncNowBtn");
    withBusy(btn, true);
    window.CashFlow.storage.syncNow().then(function () {
      withBusy(btn, false);
      renderCard();
    });
  }

  /* ------------------------------------------- Aviso de aparelho sem conta */
  /** Toast discreto (padrão do app) quando este aparelho ainda não está
   *  conectado à conta — evita o caso "instalei mas não loguei". */
  function showNudgeToast() {
    try {
      var st = window.CashFlow.storage.getSyncStatus();
      if (!st.configured || st.authed) return;
      var wrap = document.getElementById("toastWrap");
      if (!wrap || wrap.querySelector(".toast--sync-nudge")) return;
      var el = document.createElement("div");
      el.className = "toast toast--sync-nudge";
      var text = document.createElement("span");
      text.textContent = "☁️ Este aparelho ainda não está sincronizado";
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast__undo-btn";
      btn.textContent = "Entrar na conta";
      btn.addEventListener("click", function () {
        el.remove();
        var go = document.querySelector('[data-tab="configuracoes"]');
        if (go) go.click();
        var card = document.getElementById("syncStatusLine");
        if (card && card.scrollIntoView) card.scrollIntoView({ block: "center" });
      });
      el.appendChild(text);
      el.appendChild(btn);
      wrap.appendChild(el);
    } catch (e) { /* aviso nunca quebra o app */ }
  }

  /* ------------------------------------------------------------------ bind */
  function bind() {
    if (bound) return;
    bound = true;

    window.CashFlow.storage.onSyncStatus(function () { renderCard(); });
    showNudgeToast();

    var click = function (id, fn) {
      var el = $(id);
      if (el) el.addEventListener("click", fn);
    };
    click("syncLoginBtn", login);
    click("syncSignupBtn", signup);
    click("syncLogoutBtn", logout);
    click("syncNowBtn", syncNow);

    // Enter no campo de senha faz login
    var pw = $("syncPassword");
    if (pw) pw.addEventListener("keydown", function (e) {
      if (e.key === "Enter") login();
    });

    renderCard();
  }

  /* ------------------------------------------------------------------ API pública */
  window.CashFlow = window.CashFlow || {};
  window.CashFlow.cloudUI = {
    bind: bind,
    renderCard: renderCard
  };
})();
