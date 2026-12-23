/* ============================================================================
   CASHFLOW — CAMADA DE NUVEM (js/cloud.js) — SUPABASE VIA fetch PURO
   ----------------------------------------------------------------------------
   Só rede (auth + REST/PostgREST); NÃO toca em localStorage nem no DOM.
   A persistência local continua em js/storage.js (camada única de dados),
   que orquestra quando puxar/empurrar.
   Endpoints:
   - POST {url}/auth/v1/signup                      criar conta (e-mail/senha)
   - POST {url}/auth/v1/token?grant_type=password   entrar
   - POST {url}/auth/v1/token?grant_type=refresh_token  renovar sessão
   - POST {url}/auth/v1/logout                      sair
   - GET  {url}/rest/v1/{table}?user_id=eq.{id}     baixar o doc (pull)
   - POST {url}/rest/v1/{table}?on_conflict=user_id salvar o doc (upsert/push)
   ============================================================================ */
(function () {
  "use strict";

  function cfg() {
    return window.CashFlow.cloudConfig || {};
  }

  function isConfigured() {
    var c = cfg();
    return !!(c.url && c.anonKey);
  }

  function apiError(status, message) {
    var err = new Error(message || ("Falha na nuvem (" + status + ")"));
    err.status = status;
    return err;
  }

  /** Converte as respostas do GoTrue em frases que o usuário entende. */
  function friendlyError(status, raw) {
    var t = (raw || "").toLowerCase();
    if (t.indexOf("already registered") >= 0 || t.indexOf("already exists") >= 0)
      return "Este e-mail já tem conta. Toque em Entrar.";
    if (t.indexOf("invalid login") >= 0 || t.indexOf("invalid credentials") >= 0)
      return "E-mail ou senha incorretos.";
    if (t.indexOf("email not confirmed") >= 0)
      return "Confirme seu e-mail antes de entrar (olhe a caixa de entrada).";
    if (t.indexOf("password") >= 0 && t.indexOf("least") >= 0)
      return "A senha precisa ter pelo menos 6 caracteres.";
    if (t.indexOf("captcha") >= 0)
      return "A nuvem pediu verificação extra. Tente de novo.";
    if (status === 429 || t.indexOf("rate limit") >= 0)
      return "Muitas tentativas. Espere um minuto e tente de novo.";
    if (status === 0) return "Sem conexão com a nuvem. Confira a internet.";
    if (status === 401 || status === 403)
      return "A nuvem recusou o acesso. Entre na sua conta novamente.";
    return raw;
  }

  function request(path, options) {
    var c = cfg();
    options = options || {};
    var headers = {
      "apikey": c.anonKey,
      "Content-Type": "application/json",
      // O GoTrue/PostgREST exigem Authorization em TODA requisição (é o que o
      // supabase-js faz): com o token do usuário quando logado, e com a chave
      // pública (anon) quando não. Sem isto: 401 em criar conta/entrar/sync.
      "Authorization": "Bearer " + (options.token || c.anonKey)
    };
    if (options.prefer) headers["Prefer"] = options.prefer;

    return fetch(c.url + path, {
      method: options.method || "GET",
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    }).then(function (res) {
      return res.text().then(function (text) {
        var json = null;
        try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }
        if (!res.ok) {
          var raw = (json && (json.msg || json.message || json.error_description || json.error)) ||
            ("Falha na nuvem (" + res.status + ")");
          throw apiError(res.status, friendlyError(res.status, String(raw)));
        }
        return json;
      });
    }, function (networkErr) {
      var err = new Error("Sem conexão com a nuvem");
      err.status = 0;
      throw err;
    });
  }

  /* ----------------------------------------------------------------- Sessão */
  /** Converte a resposta do GoTrue num formato de sessão com expiração (ms). */
  function toSession(json) {
    if (!json || !json.access_token) return null;
    return {
      access_token: json.access_token,
      refresh_token: json.refresh_token || "",
      expires_at: Date.now() + (Number(json.expires_in) || 3600) * 1000,
      user: json.user ? { id: json.user.id, email: json.user.email || "" } : null
    };
  }

  function signUp(email, password) {
    return request("/auth/v1/signup", {
      method: "POST",
      body: { email: email, password: password }
    }).then(function (json) {
      // Com autoconfirmação retorna sessão; sem ela retorna só o usuário.
      var session = toSession(json);
      if (session) return { session: session, needsConfirm: false };
      return {
        session: null,
        needsConfirm: true,
        user: json && json.id ? { id: json.id, email: json.email || email } : null
      };
    });
  }

  function signIn(email, password) {
    return request("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: { email: email, password: password }
    }).then(function (json) {
      var session = toSession(json);
      if (!session) throw apiError(401, "Resposta inesperada da nuvem.");
      return session;
    });
  }

  function refreshSession(session) {
    return request("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: session.refresh_token }
    }).then(function (json) {
      var next = toSession(json);
      if (!next) throw apiError(401, "Sessão expirada — entre novamente.");
      // Mantém o usuário conhecido quando a resposta não o traz.
      if (!next.user && session.user) next.user = session.user;
      return next;
    });
  }

  /** Renova a sessão se estiver perto de expirar; senão devolve como está. */
  function ensureSession(session) {
    if (!session || !session.access_token) {
      return Promise.reject(apiError(401, "Sem sessão na nuvem."));
    }
    if (session.refresh_token && Number(session.expires_at) - Date.now() < 60 * 1000) {
      return refreshSession(session);
    }
    return Promise.resolve(session);
  }

  function signOut(session) {
    if (!session || !session.access_token) return Promise.resolve(true);
    return request("/auth/v1/logout", {
      method: "POST",
      token: session.access_token
    }).then(function () { return true; }, function () { return true; });
  }

  /* ------------------------------------------------------------- Doc (sync) */
  /** Pull: doc do usuário na nuvem, ou null se ainda não existe. */
  function pullDoc(session) {
    if (!session || !session.user) return Promise.resolve(null);
    var uid = encodeURIComponent(session.user.id);
    return request("/rest/v1/" + cfg().table +
      "?select=doc,updated_at,rev,device_id&user_id=eq." + uid, {
      token: session.access_token
    }).then(function (rows) {
      if (!rows || !rows.length) return null;
      var row = rows[0];
      return {
        doc: row.doc,
        updatedAt: row.updated_at,
        rev: Number(row.rev) || 0,
        deviceId: row.device_id || ""
      };
    });
  }

  /** Push: upsert do doc completo (LWW — a última escrita vence). */
  function pushDoc(session, doc, updatedAt, rev, deviceId) {
    if (!session || !session.user) {
      return Promise.reject(apiError(401, "Sem sessão na nuvem."));
    }
    return request("/rest/v1/" + cfg().table + "?on_conflict=user_id", {
      method: "POST",
      token: session.access_token,
      prefer: "resolution=merge-duplicates",
      body: [{
        user_id: session.user.id,
        doc: doc,
        updated_at: updatedAt,
        rev: rev || 1,
        device_id: deviceId || ""
      }]
    }).then(function () { return true; });
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.cloud = {
    isConfigured: isConfigured,
    signUp: signUp,
    signIn: signIn,
    refreshSession: refreshSession,
    ensureSession: ensureSession,
    signOut: signOut,
    pullDoc: pullDoc,
    pushDoc: pushDoc
  };
})();
