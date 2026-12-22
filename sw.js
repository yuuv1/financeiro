/* ============================================================================
   CASHFLOW — SERVICE WORKER (sw.js) — ETAPA 07 (PWA OFFLINE-FIRST)
   ----------------------------------------------------------------------------
   - Pré-cacha TODO o shell do app no install (cache-first + refresh em
     segundo plano): o app abre rápido e funciona 100% offline.
   - index.html é retornado para navegações offline (inclusive via atalhos
     com query string ?action= / ?tab=).
   - Google Fonts em stale-while-revalidate com fallback silencioso.
   - Rotas de API (futura nuvem: /api/, supabase.co, firebase) NUNCA entram
     no cache estático — são ignoradas por completo.
   - Todos os caminhos são relativos (./...): funciona na raiz do domínio
     ou em subpasta (ex.: usuario.github.io/cashflow/).
   ============================================================================ */
const CACHE_NAME = 'cashflow-v6';   // v6: SW recarrega as abas no update (resolve app instalado travado em versão antiga)

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/tokens.css',
  './css/style.css',
  './js/storage.js',
  './js/cloud-config.js',
  './js/cloud.js',
  './js/cloud-ui.js',
  './js/theme.js',
  './js/state.js',
  './js/blocks.js',
  './js/ui-recurring.js',
  './js/modals.js',
  './js/ui-dashboard.js',
  './js/ui-cashflow.js',
  './js/ui-reports.js',
  './js/ui-settings.js',
  './js/pwa.js',
  './js/app.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-192-maskable.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon-32.png'
];

/* -------------------------------------------------------------- Install */
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(APP_SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

/* ------------------------------------------------------------- Activate */
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        // Existia cache antigo? Se sim, isto é uma ATUALIZAÇÃO (não 1ª visita).
        var hadOldCache = keys.some(function (key) { return key !== CACHE_NAME; });
        return Promise.all(keys.map(function (key) {
          if (key !== CACHE_NAME) return caches.delete(key);
          return null;
        })).then(function () { return hadOldCache; });
      })
      .then(function (hadOldCache) {
        return self.clients.claim().then(function () {
          if (!hadOldCache) return null;
          // ATUALIZAÇÃO: as abas já abertas continuam com o JS antigo em
          // memória e nem todo app instalado tem código para se recarregar.
          // O próprio SW recarrega as janelas controladas — assim a versão
          // nova entra de verdade, sem depender de toast nem do usuário.
          return self.clients.matchAll({ type: 'window' }).then(function (list) {
            list.forEach(function (client) {
              try { client.navigate(client.url); } catch (e) { /* noop */ }
            });
          });
        });
      })
  );
});

/* Permite que a página force a ativação de uma nova versão. */
self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/* --------------------------------------------------------------- Fetch */
function isApiRoute(url) {
  if (url.pathname.indexOf('/api/') === 0) return true;
  var host = url.hostname || '';
  return host.indexOf('supabase.co') >= 0 ||
    host.indexOf('firebaseapp.com') >= 0 ||
    host.indexOf('firebaseio.com') >= 0 ||
    host.indexOf('firestore.googleapis.com') >= 0;
}

function isGoogleFont(url) {
  return url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';
}

/** Cache-first: responde do cache na hora e atualiza em segundo plano. */
function cacheFirstWithRefresh(request) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (cached) {
      var refresh = fetch(request).then(function (response) {
        if (response && response.ok && (response.type === 'basic' || response.type === 'default')) {
          cache.put(request, response.clone());
        }
        return response;
      }).catch(function () { return null; });

      if (cached) return cached;

      return refresh.then(function (response) {
        if (response) return response;
        // Navegação offline sem cache direto → devolve o index.html do shell.
        if (request.mode === 'navigate') {
          return cache.match('./index.html').then(function (shell) {
            return shell || new Response('<!doctype html><meta charset="utf-8"><title>CashFlow</title><h1>Offline</h1>',
              { headers: { 'Content-Type': 'text/html;charset=utf-8' } });
          });
        }
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    });
  });
}

/** Stale-while-revalidate (Google Fonts): cache na hora + atualiza; falha silenciosa. */
function staleWhileRevalidate(request) {
  return caches.open(CACHE_NAME).then(function (cache) {
    return cache.match(request).then(function (cached) {
      var refresh = fetch(request).then(function (response) {
        if (response && (response.ok || response.type === 'opaque')) {
          cache.put(request, response.clone());
        }
        return response;
      }).catch(function () { return null; });

      if (cached) return cached;
      return refresh.then(function (response) {
        return response || new Response('', { status: 504, statusText: 'Offline' });
      });
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;

  var url;
  try { url = new URL(request.url); } catch (e) { return; }

  // APIs (futura nuvem) ficam de fora do cache estático.
  if (isApiRoute(url)) return;

  // Google Fonts: stale-while-revalidate com fallback silencioso.
  if (isGoogleFont(url)) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // Só a própria origem (nada de CDNs externas no cache do app).
  if (url.origin !== self.location.origin) return;

  // Shell do app: cache-first com atualização em segundo plano.
  event.respondWith(cacheFirstWithRefresh(request));
});
