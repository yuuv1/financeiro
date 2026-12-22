/* ============================================================================
   CASHFLOW — PWA: INSTALAÇÃO E ATUALIZAÇÃO (js/pwa.js) — ETAPA 07
   ----------------------------------------------------------------------------
   - Registro seguro do Service Worker: SÓ em https / localhost / 127.0.0.1.
     Em file:// (duplo clique) apenas marca isLocalFile = true, sem erros.
   - Android/Chrome/Edge: captura beforeinstallprompt e mostra "Instalar App"
     no card Aplicativo (PWA) das Configurações + banner dispensável no
     mobile (não reaparece em 7 dias se fechado).
   - iOS Safari: passo a passo "Compartilhar → Adicionar à Tela de Início".
   - Já instalado (standalone): pílula "App instalado ✓".
   - Nova versão do SW: toast "Nova versão disponível" com botão "Atualizar".
   - Selo discreto "Offline — dados salvos neste aparelho" quando sem internet.
   Não usa localStorage diretamente (persistência da dispensa do banner via
   CashFlow.storage.getMeta/setMeta — camada única de dados).
   ============================================================================ */
(function () {
  "use strict";

  var ctx = null;
  var deferredPrompt = null;   // evento beforeinstallprompt capturado
  var isLocalFile = false;
  var swRegistration = null;
  var updateWorker = null;

  function $(id) { return document.getElementById(id); }

  /* ------------------------------------------------------------- Detecção */
  function isIOS() {
    var ua = navigator.userAgent || "";
    return /iphone|ipad|ipod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function isStandalone() {
    try {
      if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return true;
    } catch (e) { /* noop */ }
    return navigator.standalone === true;
  }

  /** Só registra SW em https / localhost / 127.0.0.1 (nunca em file://). */
  function canRegisterSW() {
    var protocol = window.location.protocol;
    if (protocol === "file:") return false;
    var host = window.location.hostname;
    return protocol === "https:" || host === "localhost" || host === "127.0.0.1";
  }

  function getState() {
    return {
      isLocalFile: isLocalFile,
      isInstalled: isStandalone(),
      isIOS: isIOS(),
      canInstall: !!deferredPrompt,
      swReady: !!swRegistration
    };
  }

  /* --------------------------------------------- Registro do Service Worker */
  function registerServiceWorker() {
    if (window.location.protocol === "file:") {
      isLocalFile = true;   // duplo clique no arquivo: só marca, sem erro
      return;
    }
    if (!canRegisterSW()) return;
    if (!("serviceWorker" in navigator)) return;

    // Atualização AUTOMÁTICA: quando um novo Service Worker assume o controle
    // (skipWaiting + clients.claim no sw.js), a página continua com o JS antigo
    // em memória — sem reload, o app instalado parece "nunca atualizar".
    // Como TODO estado do app é salvo em localStorage na hora, recarregar é
    // seguro; só adiamos se houver modal aberto (aí fica o toast).
    var hadController = !!navigator.serviceWorker.controller;
    var reloadGuardAt = 0;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController) { hadController = true; return; }   // 1ª visita: página já é nova
      var now = Date.now();
      if (now - reloadGuardAt < 15000) return;   // evita loop de reload
      reloadGuardAt = now;
      var overlay = document.getElementById("modalOverlay");
      if (overlay && !overlay.hidden) {
        showUpdateToast(null);   // formulário aberto: avisa e recarrega depois
        return;
      }
      window.location.reload();
    });

    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").then(function (reg) {
        swRegistration = reg;

        if (reg.waiting && navigator.serviceWorker.controller) {
          showUpdateToast(reg.waiting);
        }
        reg.addEventListener("updatefound", function () {
          var worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", function () {
            if ((worker.state === "installed" || worker.state === "activating") &&
                navigator.serviceWorker.controller) {
              showUpdateToast(worker);
            }
          });
        });
        // Checa atualizações quando a aba volta a ficar visível, ao voltar a
        // internet e a cada 30 min (importante p/ PWA instalado no celular).
        var tryUpdate = function () {
          if (reg.update) { try { reg.update(); } catch (e) { /* noop */ } }
        };
        document.addEventListener("visibilitychange", function () {
          if (document.visibilityState === "visible") tryUpdate();
        });
        window.addEventListener("online", tryUpdate);
        setInterval(tryUpdate, 30 * 60 * 1000);
      }).catch(function () {
        // Silencioso: o app continua funcionando normalmente (apenas online).
      });
    });
  }

  /* ------------------------------------------------- Aviso de nova versão */
  function showUpdateToast(worker) {
    updateWorker = worker;
    var wrap = $("toastWrap");
    if (!wrap || wrap.querySelector(".toast--pwa-update")) return;
    var el = document.createElement("div");
    el.className = "toast toast--ok toast--pwa-update";
    var text = document.createElement("span");
    text.textContent = "Nova versão disponível";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast__undo-btn";
    btn.textContent = "Atualizar";
    btn.addEventListener("click", function () {
      el.remove();
      try {
        if (updateWorker && updateWorker.postMessage) {
          updateWorker.postMessage({ type: "SKIP_WAITING" });
        }
      } catch (e) { /* noop */ }
      window.location.reload();
    });
    el.appendChild(text);
    el.appendChild(btn);
    wrap.appendChild(el);
  }

  /* ----------------------------------------------------- Instalação (PWA) */
  function promptInstall() {
    if (!deferredPrompt) return false;
    var promptEvent = deferredPrompt;
    deferredPrompt = null;
    try { promptEvent.prompt(); } catch (e) { /* noop */ }
    if (promptEvent.userChoice && promptEvent.userChoice.then) {
      promptEvent.userChoice.then(function () {
        renderCard();
        hideBanner();
      }).catch(function () { /* noop */ });
    }
    return true;
  }

  function showIOSInstructions() {
    if (!ctx) return;
    var html =
      '<div class="modal-card__head">' +
        "<div><h2 class=\"modal-card__title\">Como Instalar no iPhone</h2>" +
        '<p class="modal-card__sub">Leva menos de um minuto</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
        "</button>" +
      "</div>" +
      '<div class="modal-card__body pwa-ios-steps">' +
        "<p><strong>1.</strong> Toque em <strong>Compartilhar</strong> (quadrado com seta) na barra do Safari.</p>" +
        "<p><strong>2.</strong> Escolha <strong>Adicionar à Tela de Início</strong>.</p>" +
        "<p><strong>3.</strong> Toque em <strong>Adicionar</strong> — pronto, o CashFlow abre em tela cheia e funciona offline.</p>" +
      "</div>" +
      '<div class="modal-card__actions">' +
        '<button class="btn btn-primary" data-modal-close>Entendi</button>' +
      "</div>";
    ctx.openModal(html, {});
  }

  /* ------------------------------------------ Card "Aplicativo (PWA)" (Config) */
  function renderCard() {
    var area = $("pwaStatusArea");
    if (!area) return;
    var pill = $("pwaInstalledPill");
    var state = getState();

    if (pill) pill.hidden = !state.isInstalled;

    if (state.isInstalled) {
      area.innerHTML =
        '<p class="pwa-hint">Você está usando o CashFlow instalado neste aparelho. ' +
        "Os dados continuam salvos localmente e atualizações chegam sozinhas.</p>";
      return;
    }

    if (state.canInstall) {
      area.innerHTML =
        '<div class="pwa-actions">' +
          '<button class="btn btn-primary" id="pwaInstallBtn">Instalar App</button>' +
          (state.isIOS ? '<button class="btn btn-secondary" id="pwaIOSHelpBtn">Como Instalar no iPhone</button>' : "") +
        "</div>" +
        '<p class="pwa-hint">Abre em tela cheia, sem barra do navegador, e funciona offline.</p>';
    } else if (state.isIOS) {
      area.innerHTML =
        '<div class="pwa-actions">' +
          '<button class="btn btn-primary" id="pwaIOSHelpBtn">Como Instalar no iPhone</button>' +
        "</div>" +
        '<p class="pwa-hint">Toque em Compartilhar (quadrado com seta) → Adicionar à Tela de Início.</p>';
    } else if (state.isLocalFile) {
      area.innerHTML =
        '<p class="pwa-hint">Instalação indisponível abrindo o arquivo direto (file://). ' +
        "Para instalar como aplicativo, sirva o projeto por <strong>http://localhost</strong> ou HTTPS.</p>";
    } else {
      area.innerHTML =
        '<p class="pwa-hint">Abra o CashFlow no <strong>Chrome</strong> ou <strong>Edge</strong> para ver o botão de instalação. ' +
        "No iPhone, use o Safari: Compartilhar → Adicionar à Tela de Início.</p>";
    }

    var installBtn = $("pwaInstallBtn");
    if (installBtn) installBtn.addEventListener("click", function () { promptInstall(); });
    var iosBtn = $("pwaIOSHelpBtn");
    if (iosBtn) iosBtn.addEventListener("click", function () { showIOSInstructions(); });
  }

  /* ------------------------------------------------- Banner de instalação */
  function bannerDismissedRecently() {
    try {
      var storage = window.CashFlow && window.CashFlow.storage;
      if (!storage || !storage.getMeta) return false;
      var at = Number(storage.getMeta("pwaBannerDismissedAt"));
      if (!isFinite(at) || !at) return false;
      return (Date.now() - at) < 7 * 24 * 60 * 60 * 1000;   // 7 dias
    } catch (e) {
      return false;
    }
  }

  function rememberBannerDismissed() {
    try {
      var storage = window.CashFlow && window.CashFlow.storage;
      if (storage && storage.setMeta) storage.setMeta("pwaBannerDismissedAt", Date.now());
    } catch (e) { /* noop */ }
  }

  function maybeShowBanner() {
    if (!deferredPrompt || isStandalone() || isLocalFile) return;
    if ((window.innerWidth || 1200) > 900) return;          // só no mobile
    if (bannerDismissedRecently()) return;
    if ($("pwaInstallBanner")) return;

    var banner = document.createElement("div");
    banner.className = "pwa-banner";
    banner.id = "pwaInstallBanner";
    banner.innerHTML =
      '<span class="pwa-banner__text">Instale o CashFlow para abrir rápido e offline.</span>' +
      '<button class="btn btn-primary btn-sm" id="pwaBannerInstall">Instalar</button>' +
      '<button class="pwa-banner__close" id="pwaBannerClose" aria-label="Dispensar">×</button>';
    document.body.appendChild(banner);

    $("pwaBannerInstall").addEventListener("click", function () {
      hideBanner();
      promptInstall();
    });
    $("pwaBannerClose").addEventListener("click", function () {
      rememberBannerDismissed();
      hideBanner();
    });
  }

  function hideBanner() {
    var banner = $("pwaInstallBanner");
    if (banner) banner.remove();
  }

  /* ------------------------------------------------- Selo de status offline */
  function updateOfflineBadge() {
    var badge = $("offlineBadge");
    if (!badge) return;
    badge.hidden = navigator.onLine !== false;
  }

  /* ----------------------------------------------------------- Inicialização */
  function bind(getCtxFn) {
    ctx = getCtxFn();
    renderCard();
    updateOfflineBadge();
    window.addEventListener("online", updateOfflineBadge);
    window.addEventListener("offline", updateOfflineBadge);
  }

  // Eventos de instalação (capturados cedo, antes mesmo do bind).
  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();          // esconde o aviso nativo automático
    deferredPrompt = event;
    renderCard();
    maybeShowBanner();
  });
  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    hideBanner();
    renderCard();
    var wrap = $("toastWrap");
    if (wrap) {
      var el = document.createElement("div");
      el.className = "toast toast--ok";
      el.textContent = "CashFlow instalado.";
      wrap.appendChild(el);
      setTimeout(function () {
        el.style.opacity = "0";
        el.style.transition = "opacity .3s";
        setTimeout(function () { el.remove(); }, 320);
      }, 3200);
    }
  });

  // Registra o SW quando seguro (https/localhost); file:// fica só na marcação.
  if (window.location.protocol === "file:") {
    isLocalFile = true;
  } else {
    registerServiceWorker();
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.pwa = {
    bind: bind,
    renderCard: renderCard,
    promptInstall: promptInstall,
    showIOSInstructions: showIOSInstructions,
    getState: getState
  };
})();
