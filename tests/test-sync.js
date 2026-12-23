/* Testes da camada de sincronização (js/cloud.js + js/storage.js) — node puro.
   Rede stubada (fetch fake). Cobre: LWW (adota remoto mais novo / sobe local
   mais novo), offline, 401, salvamento agenda push, guard anti-loop, e a
   regressão do bug "atualizei no PC e o celular não atualizou" (save
   estrutural ao abrir o app não pode vencer o doc remoto).
   Rodar: node test-sync.js  (ou npm test em tests/) */
"use strict";
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..");

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log("ok   -", name); }
  else { failed++; console.log("FAIL -", name); }
}

/* ---------------------------------------------------------- ambiente fake */
const store = {};
function makeLocalStorage() {
  return {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
}

global.window = {
  localStorage: makeLocalStorage(),
  addEventListener: () => {},
  CashFlow: {}
};
global.document = { addEventListener: () => {}, visibilityState: "visible" };
const nav = { onLine: true };
Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true });
global.setTimeout = (fn, ms) => ({ stub: true, fn, ms });   // debounce não dispara sozinho
global.clearTimeout = () => {};

/* fetch fake programável */
let fetchLog = [];
let responders = [];
function fakeFetch(url, opts) {
  fetchLog.push({ url, opts });
  for (const r of responders) {
    const m = r.match(url, opts || {});
    if (m) {
      const body = JSON.stringify(r.json !== undefined ? r.json : {});
      return Promise.resolve({
        ok: (r.status || 200) < 300,
        status: r.status || 200,
        text: () => Promise.resolve(body),
        json: () => Promise.resolve(JSON.parse(body))
      });
    }
  }
  return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve("{}"), json: () => Promise.resolve({}) });
}
global.fetch = fakeFetch;

/* carrega os scripts clássicos no escopo global */
for (const f of ["js/cloud-config.js", "js/cloud.js", "js/storage.js"]) {
  const code = fs.readFileSync(path.join(ROOT, f), "utf8");
  (0, eval)(code);   // indirect eval → escopo global
}
const CF = global.window.CashFlow;
const st = CF.storage;

/* configura a nuvem p/ os testes */
CF.cloudConfig.url = "https://test.supabase.co";
CF.cloudConfig.anonKey = "anon-test";
CF.cloudConfig.table = "cashflow_docs";

const SESSION = {
  access_token: "at-1", refresh_token: "rt-1",
  expires_at: Date.now() + 3600000,
  user: { id: "u1", email: "eu@x.com" }
};
function toMsOk(iso) { return isFinite(Date.parse(iso || "")) && Date.parse(iso) > 0; }

(async function main() {
  /* 1. sem sessão → syncNow resolve false, estado "auth" */
  let r = await st.syncNow();
  ok(r === false && st.getSyncStatus().state === "auth", "sem sessão → estado auth");

  /* 2. signUp com autoconfirm → salva sessão e faz push do doc local */
  fetchLog = [];
  responders = [
    { match: (u) => u.includes("/auth/v1/signup"),
      json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u) => u.includes("/rest/v1/cashflow_docs") && u.includes("select="), json: [] },
    { match: (u) => u.includes("/rest/v1/cashflow_docs"), json: [{ user_id: "u1" }] }
  ];
  st.saveAll({ settings: { a: 1 }, months: {} });
  const signRes = await st.signUp("eu@x.com", "senhaseis");
  ok(!!signRes.session, "signUp retorna sessão (autoconfirm)");
  ok(st.getSyncStatus().state === "synced", "após signUp+sync → synced");
  ok(st.getSyncStatus().pending === false, "push limpa dirty");
  ok(fetchLog.some((c) => c.opts && c.opts.method === "POST" && c.url.includes("on_conflict=user_id")), "push usa upsert on_conflict");
  const pushCall = fetchLog.find((c) => c.opts && c.opts.method === "POST" && c.url.includes("on_conflict"));
  ok(!!pushCall, "push enviou corpo");
  const pushed = JSON.parse(pushCall.opts.body)[0];
  ok(pushed.doc && pushed.doc.settings && pushed.doc.settings.a === 1, "corpo leva o documento completo");
  ok(pushed.user_id === "u1" && typeof pushed.rev === "number", "corpo leva user_id e rev");

  /* 2b. PROTOCOLO: Authorization presente em toda requisição (sem ele, 401) */
  const signupCall = fetchLog.find((c) => c.url.includes("/auth/v1/signup"));
  ok(signupCall.opts.headers.Authorization === "Bearer anon-test", "signup envia Authorization com a chave pública");
  ok(signupCall.opts.headers.apikey === "anon-test", "signup envia apikey");
  const pullCall = fetchLog.find((c) => c.url.includes("select="));
  ok(pullCall.opts.headers.Authorization === "Bearer at-1", "pull envia Authorization com o token do usuário");

  /* 3. salvar local agenda push (offline-first, dirty=true) */
  st.saveAll({ settings: { a: 2 }, months: {} });
  ok(st.getSyncStatus().pending === true, "saveAll marca pendente");

  /* 4. pull com remoto MAIS NOVO → adota via handler e NÃO faz push (anti-loop) */
  fetchLog = [];
  let adopted = null;
  st.setRemoteDocHandler((doc) => { adopted = doc; st.saveAll(doc); });
  const newerISO = new Date(Date.now() + 60000).toISOString();
  responders = [
    { match: (u) => u.includes("/auth/v1/token"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"),
      json: [{ user_id: "u1", doc: { settings: { a: 99 }, months: {} }, rev: 7, updated_at: newerISO, device_id: "outro" }] }
  ];
  r = await st.syncNow();
  ok(!!r && adopted && adopted.settings.a === 99, "remoto mais novo é adotado pelo handler");
  ok(st.getMeta("cloudSync").docUpdatedAt === newerISO, "meta guarda o timestamp remoto");
  ok(st.getMeta("cloudSync").dirty === false, "adotar remoto NÃO marca sujo (anti-loop)");
  ok(!fetchLog.some((c) => c.opts && c.opts.method === "POST"), "nenhum push quando só adota");

  /* 5. local mais novo e sujo → push com rev remota+1 */
  fetchLog = [];
  st.setRemoteDocHandler(null);
  st.saveAll({ settings: { a: 5 }, months: {} });
  const meta = st.getMeta("cloudSync");
  meta.docUpdatedAt = new Date(Date.now() + 120000).toISOString();   // local vence
  st.setMeta("cloudSync", meta);
  responders = [
    { match: (u) => u.includes("/auth/v1/token"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"),
      json: [{ user_id: "u1", doc: { settings: { a: 99 } }, rev: 7, updated_at: newerISO, device_id: "outro" }] },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && o.method === "POST", json: [{ user_id: "u1" }] }
  ];
  r = await st.syncNow();
  ok(r === true && st.getSyncStatus().state === "synced", "local mais novo → synced após push");
  const push2 = fetchLog.find((c) => c.opts && c.opts.method === "POST" && c.url.includes("on_conflict"));
  const pushed2 = JSON.parse(push2.opts.body)[0];
  ok(pushed2.rev === 8, "rev do push = rev remota + 1 (LWW)");
  ok(st.getMeta("cloudSync").dirty === false, "push limpa dirty");

  /* 6. timestamps iguais e limpo → só pull, sem push */
  fetchLog = [];
  responders = [
    { match: (u) => u.includes("/auth/v1/token"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"),
      json: [{ user_id: "u1", doc: { settings: { a: 5 } }, rev: 8, updated_at: st.getMeta("cloudSync").docUpdatedAt, device_id: "outro" }] }
  ];
  r = await st.syncNow();
  ok(r === true && !fetchLog.some((c) => c.opts && c.opts.method === "POST"), "sem mudanças → nenhum push");

  /* 7. offline → estado offline, nada de rede p/ API */
  fetchLog = [];
  nav.onLine = false;
  r = await st.syncNow();
  ok(r === false && st.getSyncStatus().state === "offline", "offline → estado offline");
  ok(fetchLog.length === 0, "offline não faz requisições");
  nav.onLine = true;

  /* 8. 401 (refresh) → sessão descartada, estado auth */
  st.setMeta("cloudSession", {
    access_token: "at-x", refresh_token: "rt-x",
    expires_at: Date.now() + 1000,   // perto de expirar → força refresh
    user: { id: "u1", email: "eu@x.com" }
  });
  responders = [
    { match: (u) => u.includes("/auth/v1/token"), status: 401, json: { message: "bad token" } }
  ];
  r = await st.syncNow();
  ok(r === false && st.getSyncStatus().state === "auth", "token inválido → volta para auth");
  ok(st.getMeta("cloudSession") === null, "sessão inválida é descartada");

  /* 9. signIn ok → sessão salva e sync roda */
  responders = [
    { match: (u) => u.includes("/auth/v1/token?grant_type=password"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"), json: [] },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && o.method === "POST", json: [{}] }
  ];
  const s2 = await st.signIn("eu@x.com", "senhaseis");
  ok(s2.access_token === "at-1" && st.getSyncStatus().authed === true, "signIn salva sessão e sincroniza");

  /* 10. signOut descarta sessão */
  responders = [{ match: (u) => u.includes("/auth/v1/logout"), json: {} }];
  await st.signOut();
  ok(st.getMeta("cloudSession") === null && st.getSyncStatus().state === "auth", "signOut limpa sessão");

  /* 11. resetAll zera o doc local e marca para subir */
  responders = [
    { match: (u) => u.includes("/auth/v1/token"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"), json: [] },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && o.method === "POST", json: [{}] }
  ];
  st.setMeta("cloudSession", SESSION);
  st.saveAll({ settings: { a: 9 }, months: {} });
  st.resetAll();
  ok(st.getSyncStatus().pending === true, "resetAll deixa o doc vazio pendente de push");

  /* 12. cloud não configurado → estado unconfigured */
  CF.cloudConfig.anonKey = "";
  r = await st.syncNow();
  ok(r === false && st.getSyncStatus().state === "unconfigured", "sem anonKey → unconfigured");
  CF.cloudConfig.anonKey = "anon-test";

  /* 13. REGRESSÃO do bug "atualizei no PC e o celular não atualizou":
     abrir o app faz save ESTRUTURAL (track:false) — não pode marcar pendente
     nem fazer este aparelho "mais novo" que o doc remoto. */
  responders = [
    { match: (u) => u.includes("/auth/v1/token"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"),
      json: [{ user_id: "u1", doc: { settings: { from: "pc" }, months: {} }, rev: 3, updated_at: new Date(Date.now() - 300000).toISOString(), device_id: "pc" }] }
  ];
  st.setMeta("cloudSession", SESSION);
  st.setMeta("cloudSync", { docUpdatedAt: "", rev: 0, dirty: false });   // aparelho nunca sincronizado
  st.saveAll({ settings: { from: "celular-vazio" }, months: {} }, { track: false });   // "abrir o app"
  ok(st.getSyncStatus().pending === false, "save estrutural não marca pendente");
  ok(st.getMeta("cloudSync").docUpdatedAt === "", "save estrutural não move o relógio do LWW");
  let adopted13 = null;
  st.setRemoteDocHandler((doc) => { adopted13 = doc; st.saveAll(doc, { track: false }); });
  fetchLog = [];
  r = await st.syncNow();
  ok(!!r && adopted13 && adopted13.settings.from === "pc", "abrir o app não impede adotar o doc do PC");
  ok(!fetchLog.some((c) => c.opts && c.opts.method === "POST"), "abrir o app não gera push");
  ok(st.getMeta("cloudSync").docUpdatedAt !== "", "após adotar, relógio = timestamp do remoto");

  /* 14. edição REAL depois de abrir → sobe normalmente (LWW com data certa) */
  st.setRemoteDocHandler(null);
  st.saveAll({ settings: { from: "celular-editado" }, months: {} });   // track padrão = edição
  ok(st.getSyncStatus().pending === true, "edição real marca pendente");
  ok(toMsOk(st.getMeta("cloudSync").docUpdatedAt), "edição real move o relógio para agora");
  fetchLog = [];
  responders = [
    { match: (u) => u.includes("/auth/v1/token"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"),
      json: [{ user_id: "u1", doc: { settings: { from: "pc" } }, rev: 3, updated_at: new Date(Date.now() - 300000).toISOString(), device_id: "pc" }] },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && o.method === "POST", json: [{}] }
  ];
  r = await st.syncNow();
  const push14 = fetchLog.find((c) => c.opts && c.opts.method === "POST" && c.url.includes("on_conflict"));
  ok(r === true && !!push14 && JSON.parse(push14.opts.body)[0].doc.settings.from === "celular-editado",
    "edição real sobe com o documento certo");

  /* 15. signUp sem sessão na resposta → login automático (autoconfirmação) */
  st.setMeta("cloudSession", null);
  responders = [
    { match: (u) => u.includes("/auth/v1/signup"), json: { id: "u2", email: "eu@x.com" } },
    { match: (u) => u.includes("/auth/v1/token?grant_type=password"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"), json: [] },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && o.method === "POST", json: [{}] }
  ];
  const res15 = await st.signUp("eu@x.com", "senhaseis");
  ok(!!res15.session && res15.needsConfirm === false, "signUp sem sessão cai no login automático");
  ok(st.getSyncStatus().authed === true, "após signUp automático, conta conectada");

  /* 16. RECUPERAÇÃO: celular com estado do bug antigo (relógio falso no futuro,
     dirty=true, rev 0) ainda adota o documento da nuvem no primeiro sync. */
  st.setMeta("cloudSession", SESSION);
  st.setMeta("cloudSync", {
    docUpdatedAt: new Date(Date.now() + 600000).toISOString(),   // "falso" do bug antigo
    rev: 0,
    dirty: true
  });
  let adopted16 = null;
  st.setRemoteDocHandler((doc) => { adopted16 = doc; st.saveAll(doc, { track: false }); });
  fetchLog = [];
  responders = [
    { match: (u) => u.includes("/auth/v1/token"), json: { access_token: "at-1", refresh_token: "rt-1", expires_in: 3600, user: SESSION.user } },
    { match: (u, o) => u.includes("/rest/v1/cashflow_docs") && (!o.method || o.method === "GET"),
      json: [{ user_id: "u1", doc: { settings: { from: "pc-real" } }, rev: 5, updated_at: new Date(Date.now() - 60000).toISOString(), device_id: "pc" }] }
  ];
  r = await st.syncNow();
  ok(!!r && adopted16 && adopted16.settings.from === "pc-real", "aparelho rev 0 com relógio falso adota o remoto");
  ok(!fetchLog.some((c) => c.opts && c.opts.method === "POST"), "recuperação não sobe o doc falso por cima");
  ok(st.getMeta("cloudSync").rev === 5, "após recuperação, rev acompanha a nuvem");

  /* 17. erro real do GoTrue vira frase amigável no card */
  responders = [
    { match: (u) => u.includes("/auth/v1/signup"), status: 400, json: { message: "User already registered" } }
  ];
  let errMsg = "";
  await st.signUp("eu@x.com", "senhaseis").catch((e) => { errMsg = e.message; });
  ok(/já tem conta/.test(errMsg), "'User already registered' → frase amigável no card");
  responders = [
    { match: (u) => u.includes("/auth/v1/token?grant_type=password"), status: 400, json: { msg: "Invalid login credentials" } }
  ];
  errMsg = "";
  await st.signIn("eu@x.com", "errada1").catch((e) => { errMsg = e.message; });
  ok(/E-mail ou senha incorretos/.test(errMsg), "'Invalid login credentials' → frase amigável no card");

  console.log("\n" + passed + " ok, " + failed + " falhas");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
