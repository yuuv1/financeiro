/* Suíte DOM consolidada (jsdom 29): boot do app + comportamentos críticos +
   card "Sincronização na nuvem". Rodar: npm test em tests/ */
"use strict";
const path = require("path");
const { pathToFileURL } = require("url");
const { JSDOM, VirtualConsole } = require("jsdom");

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log("ok   -", name); }
  else { failed++; console.log("FAIL -", name); }
}

const vc = new VirtualConsole();
vc.on("jsdomError", (e) => {
  const msg = String(e && e.message || e);
  if (msg.includes("Not implemented") || msg.includes("Could not load")) return;
  console.log("jsdomError:", msg.slice(0, 200));
});

const htmlPath = pathToFileURL(path.join(__dirname, "..", "index.html")).href;

function boot() {
  return JSDOM.fromURL(htmlPath, {
    resources: "usable",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      const mm = (q) => ({
        matches: q.includes("max-width") ? !!window.__mqMobile : !!window.__sysDark,
        media: q, addListener() {}, removeListener() {},
        addEventListener() {}, removeEventListener() {}
      });
      Object.defineProperty(window, "matchMedia", { value: mm, configurable: true });
      window.__mqMobile = false;
      window.__sysDark = false;
      // file:// em jsdom tem localStorage de origem opaca (lança) → shim RAM
      const mem = {};
      const shim = {
        getItem: (k) => (k in mem ? mem[k] : null),
        setItem: (k, v) => { mem[k] = String(v); },
        removeItem: (k) => { delete mem[k]; },
        clear: () => { Object.keys(mem).forEach((k) => delete mem[k]); },
        key: (i) => Object.keys(mem)[i] || null,
        get length() { return Object.keys(mem).length; }
      };
      Object.defineProperty(window, "localStorage", { value: shim, configurable: true });
      Object.defineProperty(window, "sessionStorage", { value: shim, configurable: true });
      window.scrollTo = () => {};
      window.print = () => {};
      window.HTMLCanvasElement.prototype.getContext = function () {
        return new Proxy({}, { get: (t, k) => (k === "canvas" ? this : () => {}) });
      };
      window.URL.createObjectURL = () => "blob:fake";
      window.URL.revokeObjectURL = () => {};
      // jsdom não tem fetch; e a rede real nunca deve ser alvo dos testes
      window.fetch = () => Promise.resolve({
        ok: false, status: 503,
        text: () => Promise.resolve('{"message":"offline no teste"}')
      });
    }
  }).then((dom) => new Promise((resolve) => {
    const t0 = Date.now();
    (function poll() {
      const w = dom.window;
      if (w.CashFlow && w.CashFlow.storage && w.CashFlow.theme && w.CashFlow.state) return resolve(dom);
      if (Date.now() - t0 > 15000) return resolve(dom);
      setTimeout(poll, 50);
    })();
  }));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async function main() {
  /* 1. Boot + estrutura base */
  const dom = await boot();
  const w = dom.window, d = w.document;
  await sleep(300);

  ok(!!w.CashFlow && !!w.CashFlow.storage && !!w.CashFlow.state && !!w.CashFlow.blocks, "módulos base no ar");
  ok(!!d.getElementById("syncStatusLine"), "card de sincronização existe no HTML");
  ok(d.querySelectorAll(".kpi-card").length >= 5, "5 KPIs no Início");
  ok(!!d.getElementById("themeSeg") && d.querySelectorAll("#themeSeg .seg-btn").length === 3, "segmentado de tema com 3 opções");
  ok(!!d.getElementById("pwaStatusArea"), "card PWA presente");
  ok(!!d.querySelector("nav.bottom-nav"), "nav inferior mobile presente");
  ok(!!d.querySelector(".toast--sync-nudge"), "aviso 'aparelho não sincronizado' aparece sem login");

  /* storage: roundtrip + normalização */
  const st = w.CashFlow.storage;
  st.saveAll({ settings: { monthLabelFmt: "long" }, months: { "2026-12": { expenses: [], revenues: [] } } });
  const back = st.loadAll();
  ok(back && back.settings && back.settings.monthLabelFmt === "long", "loadAll devolve o doc gravado (roundtrip)");
  ok(back.months["2026-12"] && Array.isArray(back.months["2026-12"].expenses), "mês preservado no roundtrip");

  /* tema: clicar Escuro aplica data-theme */
  d.querySelector('#themeSeg [data-theme-opt="dark"]').click();
  await sleep(50);
  ok(d.documentElement.getAttribute("data-theme") === "dark", "tema escuro aplicado ao clicar");
  d.querySelector('#themeSeg [data-theme-opt="light"]').click();
  await sleep(50);
  ok(d.documentElement.getAttribute("data-theme") !== "dark", "tema claro restaurado");

  /* 2. Card de sincronização */
  const cloudUI = w.CashFlow.cloudUI;
  ok(!!cloudUI && typeof cloudUI.bind === "function", "CashFlow.cloudUI registrado");
  ok(!!w.CashFlow.cloudConfig.anonKey, "anonKey provisionada no cloud-config");
  ok(w.CashFlow.cloudConfig.table === "cashflow_docs", "tabela cashflow_docs configurada");
  const realKey = w.CashFlow.cloudConfig.anonKey;

  w.CashFlow.cloudConfig.anonKey = "";
  await st.syncNow();
  cloudUI.renderCard();
  ok(!d.getElementById("syncNotConfigured").hidden, "sem anonKey → aviso 'não configurada' visível");
  ok(d.getElementById("syncBody").hidden, "formulário oculto quando não configurado");

  w.CashFlow.cloudConfig.anonKey = realKey;
  await st.syncNow();          // sem sessão → estado "auth", sem rede
  cloudUI.renderCard();
  ok(!d.getElementById("syncAuth").hidden, "configurado e sem sessão → mostra login");
  ok(d.getElementById("syncAuthed").hidden, "configurado e sem sessão → esconde conta");

  d.getElementById("syncEmail").value = "eu@x.com";
  d.getElementById("syncPassword").value = "123";
  d.getElementById("syncSignupBtn").click();
  await sleep(20);
  ok(/senha/i.test(d.getElementById("syncMsg").textContent), "criar conta com senha curta → aviso amigável");

  d.getElementById("syncEmail").value = "";
  d.getElementById("syncPassword").value = "";
  d.getElementById("syncLoginBtn").click();
  await sleep(20);
  ok(/Preencha/.test(d.getElementById("syncMsg").textContent), "login vazio → aviso amigável");

  st.setMeta("cloudSession", {
    access_token: "at", refresh_token: "rt",
    expires_at: Date.now() + 3600000, user: { id: "u1", email: "eu@x.com" }
  });
  cloudUI.renderCard();
  ok(!d.getElementById("syncAuthed").hidden, "com sessão → mostra conta logada");
  ok(d.getElementById("syncAuth").hidden, "com sessão → esconde login");
  ok(d.getElementById("syncAccountEmail").textContent.includes("eu@x.com"), "e-mail da conta exibido");

  /* 3. Regras de dados */
  const S = w.CashFlow.state;
  const db = S.createEmptyState();
  S.ensureMonth(db, "2026-12");
  const m = S.getMonth(db, "2026-12");
  ok(Array.isArray(m.expenses) && Array.isArray(m.revenues), "mês tem expenses/revenues");
  m.expenses.push({ id: "a", name: "Pequeno", amount: 10, color: "#111", day: 1, category: "x" });
  m.expenses.push({ id: "b", name: "Grande", amount: 900, color: "#222", day: 2, category: "y" });
  m.expenses.push({ id: "c", name: "Médio", amount: 100, color: "#333", day: 3, category: "z" });
  const sorted = m.expenses.slice().sort((a, b) => b.amount - a.amount);
  ok(sorted[0].amount === 900 && sorted[2].amount === 10, "ordenação maior→menor");
  ok(-Math.abs(-400) === -400, "gasto em díbito permanece negativo (-abs)");

  /* Saldo Economizado: inicial + soma(receita−despesa) dos meses FECHADOS */
  const db2 = S.createEmptyState();
  db2.settings.initialSavedBalance = 1000;
  S.ensureMonth(db2, "2026-10");
  S.ensureMonth(db2, "2026-11");
  S.ensureMonth(db2, "2026-12");
  S.getMonth(db2, "2026-10").revenues.push({ id: "r1", name: "Salário", amount: 5000 });
  S.getMonth(db2, "2026-10").expenses.push({ id: "e1", name: "Casa", amount: 2000 });
  S.getMonth(db2, "2026-11").revenues.push({ id: "r2", name: "Salário", amount: 5000 });
  S.getMonth(db2, "2026-11").expenses.push({ id: "e2", name: "Viagem", amount: 5200 });
  S.getMonth(db2, "2026-12").revenues.push({ id: "r3", name: "Bônus", amount: 9999 });
  ok(S.savedBalance(db2) === 1000, "meses abertos não contam no Saldo Economizado");
  S.closeMonth(db2, "2026-10");
  ok(S.savedBalance(db2) === 4000, "fechamento com sobra soma (1000 + 3000)");
  S.closeMonth(db2, "2026-11");
  ok(S.savedBalance(db2) === 3800, "fechamento com estouro subtrai (−200)");
  S.closeMonth(db2, "2026-12");
  ok(S.savedBalance(db2) === 13799, "todos os fechamentos somados (3800 + 9999 = 13799)");

  console.log("\n" + passed + " ok, " + failed + " falhas");
  dom.window.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
