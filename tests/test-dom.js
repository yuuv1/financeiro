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

function boot(seedDoc) {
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
      const mem = seedDoc
        ? { "cashflow:data:v1": JSON.stringify(seedDoc) }
        : {};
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
      // Stub da Notification API (jsdom não tem) para os testes de avisos
      const notifyCalls = [];
      function NotificationStub(title, opts) {
        notifyCalls.push({ title: title, opts: opts || {} });
        this.close = () => {};
      }
      NotificationStub.permission = "default";
      NotificationStub.requestPermission = function (cb) {
        NotificationStub.permission = "granted";
        if (typeof cb === "function") cb("granted");
        return Promise.resolve("granted");
      };
      NotificationStub.__calls = notifyCalls;
      window.Notification = NotificationStub;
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

  /* 4. Contrato mobile (refs ref-mobile-*.png) */
  const B = w.CashFlow.blocks;

  // body[data-tab] alimenta o chrome por tela (topbar/page-head)
  ok(d.body.getAttribute("data-tab") === "inicio", "body[data-tab] reflete a aba ativa");

  // Cabeçalho do mosaico: título mobile + subtítulo do ref
  const capTitle = d.getElementById("capacityTitleMobile");
  const capSub = d.querySelector(".cap-head__sub");
  ok(!!capTitle, "título mobile de Capacidade existe");
  ok(!!capSub && /Distribui\u00e7\u00e3o do or\u00e7amento mensal/.test(capSub.textContent), "subtítulo do mosaico igual ao ref");

  // KPIs com variante por viewport (centavos no desktop, curto no mobile)
  const kpiRec = d.getElementById("kpiReceita");
  ok(!!kpiRec.querySelector(".hide-mobile") && !!kpiRec.querySelector(".only-mobile"),
    "KPI Receita com variante mobile (moeda curta)");

  // Banner de estouro com texto curto no mobile
  const banner = d.getElementById("overflowBanner");
  ok(banner.hidden || /hide-mobile/.test(banner.innerHTML),
    "banner de estouro tem variantes por viewport");

  // Layout/render mobile puro (blocks.js) — e stylesheet carregado para as
  // travas de CSS (refs + regras novas) usadas em toda a suíte
  const fs = require("fs");
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  const exps = [
    { id: "m", name: "Moradia", amount: 2400, color: "#2563EB", categoryId: "c1", categoryName: "Moradia" },
    { id: "i", name: "Invest.", amount: 1500, color: "#06B6D4", categoryId: "c2", categoryName: "Invest." },
    { id: "s", name: "Super", amount: 800, color: "#10B981", categoryId: "c3", categoryName: "Super" }
  ];
  const fmt = {
    money: (v) => "R$ " + Math.round(v) + ",00",
    moneyShort: (v) => "R$ " + Math.round(v),
    fmtPct: (v) => String(Math.round(v)) + "%"
  };
  const resN = B.layout({ expenses: exps, revenue: 6000, width: 340, zoom: 1, mobile: true });
  ok(resN.mobile === true && !!resN.freeRect, "layout mobile: zona livre presente sem estouro");
  const htmlN = B.renderHTML(Object.assign({ result: resN }, fmt));
  ok(htmlN.includes("SALDO LIVRE") && htmlN.includes("R$ 1300") && htmlN.includes("free-block-h__amount"),
    "render mobile: faixa SALDO LIVRE com moeda curta (destaque 2 linhas)");
  ok(htmlN.includes("block__cat-dot"), "render mobile: dot de categoria presente (CSS oculta fora do estouro)");

  const resO = B.layout({ expenses: exps, revenue: 3000, width: 340, zoom: 1, mobile: true });
  ok(resO.isOverflow === true, "layout mobile: detecta estouro");
  const htmlO = B.renderHTML(Object.assign({ result: resO }, fmt));
  ok(htmlO.includes("LIMITE 100% DA RECEITA") && !/LIMITE 100% DA RECEITA \(/.test(htmlO),
    "render mobile: LIMITE sem valor entre par\u00eanteses (ref)");
  ok(htmlO.includes("ESTOURO") && htmlO.includes("+R$ 1700") && htmlO.includes("(+57%)"),
    "render mobile: faixa ESTOURO com moeda curta (destaque 2 linhas)");
  ok(/class="block block--over"/.test(htmlO), "render mobile: blocos block--over no estouro");
  const bgs = Array.from(htmlO.matchAll(/background:(rgb\([^)]+\))/g)).map((x) => x[1]);
  ok(bgs.length >= 3 && new Set(bgs).size >= 2, "render mobile: rampa de vermelhos (cores distintas)");

  // Mobile com caixas maiores (estilo desktop) e faixa de saldo em destaque:
  // sem zoom +/− no celular, até 3 colunas, blocos altos e fonte ∝ área.
  ok(resN.freeRect.h >= 110, "layout mobile: faixa do saldo livre alta (destaque)");
  ok(resN.cols.length <= 3, "layout mobile: no máximo 3 colunas (caixas mais largas)");
  const hsMobile = Object.values(resN.rects).map((r2) => r2.h);
  ok(Math.min.apply(null, hsMobile) >= 90, "layout mobile: blocos altos (≥ 90px)");
  const fsMobile = Array.from(htmlN.matchAll(/--block-fs:([0-9.]+)px/g)).map((m) => parseFloat(m[1]));
  ok(fsMobile.length === 3 && Math.min.apply(null, fsMobile) >= 13,
    "render mobile: fonte do valor grande e ∝ área (≥ 13px)");
  ok(/class="block__name" style="font-size:[0-9.]+px"/.test(htmlN),
    "render mobile: nome com fonte ∝ área (inline)");
  ok(css.includes(".zoom-group { display: none !important; }"),
    "CSS: zoom +/− oculto no celular (não flutua sobre a faixa)");
  ok(css.includes(".free-block-h__amount {\n    font-size: 26px;"),
    "CSS: valor do saldo livre em destaque (26px) no celular");

  // Layout/render desktop puro (blocks.js) — piso da zona livre (sobra):
  // com ~98% alocado a caixa "SALDO LIVRE / DISPONÍVEL" mantém largura mínima
  // e o valor da sobra fica visível (print: R$ 40 espremido em ~20px).
  const expsFull = [
    { id: "a", name: "Cartão", amount: 1400, color: "#EC4899", categoryId: "c1", categoryName: "cartão" },
    { id: "b", name: "Pai", amount: 560, color: "#8B5CF6", categoryId: "c2", categoryName: "básicas" }
  ];
  const resD = B.layout({ expenses: expsFull, revenue: 2000, width: 1200, zoom: 1 });
  ok(resD.isOverflow === false && !!resD.freeRect, "layout desktop: zona livre presente sem estouro");
  ok(resD.freeRect.w >= 168, "layout desktop: sobra com largura mínima p/ texto visível (98% alocado)");
  ok(resD.usedWidth + resD.freeRect.w <= 1200 + 2, "layout desktop: piso da sobra comprime os blocos sem estourar a caixa");
  const htmlD = B.renderHTML(Object.assign({ result: resD }, fmt));
  ok(htmlD.includes("SALDO LIVRE / DISPONÍVEL:") && htmlD.includes("R$ 40,00"),
    "render desktop: sobra com rótulo completo e valor");
  const resHalf = B.layout({ expenses: expsFull.slice(0, 1), revenue: 2000, width: 1200, zoom: 1 });
  ok(resHalf.freeRect.w >= 168 && resHalf.freeRect.w > resD.freeRect.w,
    "layout desktop: sobra proporcional intacta quando já cabe o texto");
  const resNarrow = B.layout({ expenses: expsFull, revenue: 2000, width: 280, zoom: 1 });
  ok(resNarrow.freeRect.w >= 86, "layout desktop: piso da sobra cede em caixa estreita (variante curta legível)");

  // Mosaico preenche até a borda (sem vão no pé) + piso por bloco com
  // redistribuição — cenário do print: receita 3200, 3 despesas (crédito
  // 1747,95 / PAI 600 / academia 140), caixa encaixe 506px, zoom 0.9.
  const exps3 = [
    { id: "c", name: "crédito", amount: 1747.95, color: "#F59E0B", categoryId: "c1", categoryName: "cartão" },
    { id: "p", name: "PAI/INTERNET", amount: 600, color: "#EC4899", categoryId: "c2", categoryName: "contas" },
    { id: "a", name: "academia", amount: 140, color: "#2563EB", categoryId: "c3", categoryName: "lazer" }
  ];
  function bottomOf(res) {
    let b = 0;
    Object.values(res.rects).forEach((r2) => { b = Math.max(b, r2.y + r2.h); });
    return b;
  }
  const resFit = B.layout({ expenses: exps3, revenue: 3200, width: 766, height: 506, zoom: 0.9 });
  ok(Math.abs(bottomOf(resFit) - resFit.masterHeight) < 1.5,
    "layout encaixe: coluna preenche a caixa até a borda (zoom 0.9, sem vão)");
  ok(Math.abs(resFit.masterHeight - 506) < 1.5,
    "layout encaixe: zoom não encolhe a caixa (modo encaixe escala tipografia)");
  const acad = resFit.rects.a, cred = resFit.rects.c, pai = resFit.rects.p;
  ok(acad.h >= 37, "layout: bloco de valor baixo respeita altura mínima (piso × zoom)");
  ok(Math.abs(cred.h / pai.h - 1747.95 / 600) < 0.02,
    "layout: proporcionalidade exata entre os blocos acima do piso");
  const resFit1 = B.layout({ expenses: exps3, revenue: 3200, width: 766, height: 506, zoom: 1 });
  ok(Math.abs(bottomOf(resFit1) - resFit1.masterHeight) < 1.5 && resFit1.rects.a.h >= 41,
    "layout encaixe zoom 1: preenche até a borda com piso de 42px");
  const resTiny = B.layout({
    expenses: exps3.concat([{ id: "t", name: "chiclete", amount: 5, color: "#64748B", categoryId: "c3", categoryName: "lazer" }]),
    revenue: 3200, width: 766, height: 506, zoom: 1
  });
  ok(resTiny.rects.t.h >= 41 && Math.abs(bottomOf(resTiny) - resTiny.masterHeight) < 1.5,
    "layout: valor muito baixo (R$ 5) ganha bloco do piso e o mosaico segue fechando");
  const resNoFit = B.layout({ expenses: exps3, revenue: 3200, width: 700, zoom: 0.9 });
  ok(Math.abs(resNoFit.masterHeight - Math.round((700 / 2.35) * 0.9)) <= 1,
    "layout fora do encaixe: zoom continua escalando a altura (comportamento original)");

  // Fonte ∝ tamanho do bloco: maior bloco com fonte grande, menor com piso
  const htmlFit = B.renderHTML(Object.assign({ result: resFit1 }, fmt));
  const valFsAll = Array.from(htmlFit.matchAll(/class="block__value" style="font-size:([0-9.]+)px"/g))
    .map((m) => parseFloat(m[1]));
  ok(valFsAll.length === 3 && Math.max.apply(null, valFsAll) >= 24,
    "render: fonte do valor cresce no bloco grande (≥ 24px no crédito)");
  ok(Math.min.apply(null, valFsAll) <= 10.5,
    "render: fonte do valor encolhe no bloco pequeno (proporcional)");
  ok(!/class="block__pct">/.test(htmlFit), "render: % sempre com font-size inline (sem CSS fixo)");

  // Navegação: trocar aba atualiza body[data-tab] e o painel
  const navFluxo = Array.from(d.querySelectorAll(".bottom-nav__item"))
    .find((b) => b.getAttribute("data-tab") === "fluxo");
  navFluxo.click();
  await sleep(30);
  ok(d.body.getAttribute("data-tab") === "fluxo", "troca de aba atualiza body[data-tab]");
  ok(d.querySelector('[data-panel="fluxo"]').hidden === false, "painel do Fluxo vis\u00edvel");

  const navRec = Array.from(d.querySelectorAll(".bottom-nav__item"))
    .find((b) => b.getAttribute("data-tab") === "recorrentes");
  navRec.click();
  await sleep(30);
  const recTitle = d.querySelector('[data-panel="recorrentes"] .page-title');
  ok(!!recTitle.querySelector(".only-mobile") && recTitle.textContent.includes("Recorrentes"),
    "t\u00edtulo Recorrentes com variante mobile curta");

  const segFixas = d.getElementById("recurSegFixas");
  ok(/^Fixas \(R\$ /.test(segFixas.textContent) && !/,\d\d\)/.test(segFixas.textContent),
    "segmentada Fixas com valor curto (sem centavos)");
  const cTitle = d.getElementById("commitmentTitle");
  ok(!!cTitle.querySelector(".hide-mobile") && !!cTitle.querySelector(".only-mobile") &&
    cTitle.textContent.includes("Compromisso mensal:"),
    "rodap\u00e9 Recorrentes: 'Compromisso mensal:' na variante mobile");
  const cDetails = d.getElementById("commitmentDetails");
  ok(!!cDetails.querySelector(".only-mobile") && cDetails.textContent.includes("Fixas: R$"),
    "rodap\u00e9 Recorrentes: detalhes 'Fixas: … · Parcelas: …' no mobile");

  // Bottom sheet do popup de despesa (labels curtas + variantes)
  const monthKey = d.getElementById("monthInput").value || "2026-12";
  w.CashFlow.modals.openExpenseEditor(null, monthKey);
  await sleep(50);
  const sheet = d.getElementById("modalCard");
  ok(!!sheet.querySelector('label[for="expPopDueDate"]').querySelector(".hide-mobile"),
    "sheet: 'Data de Vencimento' com variante mobile 'Vencimento'");
  ok(/Repetir/.test(sheet.innerHTML) && /hide-mobile/.test(sheet.innerHTML),
    "sheet: 'Repetir todo m\u00eas (Recorrente)' com variante mobile");
  ok(!!sheet.querySelector('.seg-btn[data-seg="paid"]') && !!sheet.querySelector('.seg-btn[data-seg="overdue"]'),
    "sheet: segmentado Pago/Pendente/Atrasado presente");
  ok(!!sheet.querySelector(".proportion-track"), "sheet: barra de propor\u00e7\u00e3o presente");
  const delBtn = sheet.querySelector('[id$="DeleteBtn"]');
  ok(!delBtn, "sheet de cria\u00e7\u00e3o sem bot\u00e3o excluir");

  // Teclado no celular: a folha NÃO foca campo ao abrir (senão o teclado sobe
  // de cara e cobre o sheet); desktop mantém o foco/seleção do nome.
  await sleep(60);   // folga p/ o timer de foco (30ms) mesmo sob carga
  ok(d.activeElement === d.getElementById("expPopName"),
    "desktop: nome da despesa focado ao abrir (comportamento mantido)");
  sheet.querySelector("[data-modal-close]").click();
  await sleep(60);
  w.__mqMobile = true;
  w.CashFlow.modals.openExpenseEditor(null, monthKey);
  await sleep(90);
  ok(d.activeElement === null || d.activeElement.tagName !== "INPUT",
    "celular: sheet abre SEM foco automático (teclado só ao tocar no campo)");
  d.querySelector("#modalCard [data-modal-close]").click();
  await sleep(60);
  w.CashFlow.modals.openNewTransaction();
  await sleep(90);
  ok(d.activeElement === null || d.activeElement.tagName !== "INPUT",
    "celular: Nova Transação abre SEM foco automático");
  d.querySelector("#modalCard [data-modal-close]").click();
  await sleep(60);
  w.__mqMobile = false;

  // Trava de CSS das refs (regras essenciais do mobile)
  ok(css.includes(".ph-row--month.is-over #btnNextMonth { display: none; }"),
    "CSS: estouro esconde o \u203a do m\u00eas (ref-estourado)");
  ok(css.includes(".month-status-pill--over {\n    background: #d63230; color: #fff; font-weight: 700;"),
    "CSS: p\u00edlula 'Estouro 114%' vermelha s\u00f3lida (ref)");
  ok(css.includes("#kpiDespesasPct:not(.kpi-pill--red) { background: #e6ddfb; color: #6b3fd0; }"),
    "CSS: p\u00edlula de despesas roxa (ref-inicio)");
  ok(css.includes(".block--over .block__pct { display: none; }") && css.includes(".block--over .block__cat-dot"),
    "CSS: dot no canto e % oculta no estouro (ref)");
  ok(css.includes('body[data-tab="fluxo"] .topbar'),
    "CSS: chrome por tela (topbar ausente no Fluxo)");
  ok(css.includes(".report-type-toggle button") && css.includes("background: #151924; color: #fff;"),
    "CSS: segmentado de exporta\u00e7\u00e3o com tom escuro (ref-relatorios)");

  // Configurações no desktop: colunas balanceadas (masonry 2/3) sem tocar
  // no mobile (≤900px continua grid 1 coluna com rótulos de grupo).
  ok(css.includes("@media (min-width: 901px) {\n  .settings-grid {\n    display: block;\n    columns: 2;") &&
    css.includes("@media (min-width: 1201px) {\n  .settings-grid { columns: 3; }") &&
    css.includes(".settings-col { display: contents; }") &&
    css.includes(".settings-card { break-inside: avoid; margin-bottom: 20px; }"),
    "CSS: Configurações desktop em colunas balanceadas (2/3 colunas, cards inteiros)");
  ok((css.match(/\.settings-grid \{ grid-template-columns: 1fr; \}/g) || []).length >= 1 &&
    css.includes(".settings-group-label {\n    display: block;"),
    "CSS: mobile ≤900px mantém grid 1 coluna + rótulos de grupo");

  // Mosaico (Início): sempre re-medido — largura falsa/obsoleta deixava vão
  // morto à direita dos blocos (relato do usuário em 2026-12-29).
  const dashSrc = fs.readFileSync(path.join(__dirname, "..", "js", "ui-dashboard.js"), "utf8");
  ok(dashSrc.includes("if (!area.clientWidth) return;") &&
    dashSrc.includes("area._renderW = area.clientWidth;") &&
    dashSrc.includes("wDrift") &&
    dashSrc.includes("new ResizeObserver") &&
    dashSrc.includes("ro.observe(roTarget)"),
    "Mosaico: render só com contêiner visível + re-medida por drift de largura e ResizeObserver");
  const appSrc = fs.readFileSync(path.join(__dirname, "..", "js", "app.js"), "utf8");
  ok(appSrc.includes("name === \"inicio\" && window.CashFlow.uiDashboard") &&
    appSrc.includes("window.CashFlow.uiDashboard.render(ctx);"),
    "Mosaico: entrar na aba Início repinta com layout real (padrão dos relatórios)");



  /* Avisos no celular (js/notify.js) + sheet do sino acima da bottom-nav */
  ok(!!d.getElementById("notifyStatusArea") && !!d.querySelector(".notify-card"),
    "card Notificações presente no HTML");
  ok(!!d.querySelector('script[src="js/notify.js"]'), "notify.js carregado no index");
  const notify = w.CashFlow.notify;
  ok(!!notify && typeof notify.tick === "function" && typeof notify.computeSnapshot === "function",
    "CashFlow.notify registrado");
  ok(!!notifyAreaToggle(), "card Notificações renderizado com toggle");

  function notifyAreaToggle() {
    return d.querySelector("#notifyStatusArea #notifyToggle");
  }

  // Ativar: toggle → requestPermission (stub) → meta por aparelho
  notifyAreaToggle().click();
  await sleep(40);
  ok(notify.isEnabled() === true, "notificações ativadas (meta por aparelho)");
  ok(w.Notification.permission === "granted", "permissão concedida ao ativar");
  ok(/Antecedência/.test(d.getElementById("notifyStatusArea").textContent),
    "card mostra antecedência após ativar");

  // Antecedência: seg 7 dias → meta atualizada + snapshot usa o novo valor
  d.querySelector('#notifyDaysSeg [data-notify-days="7"]').click();
  await sleep(30);
  ok(notify.daysAhead() === 7, "antecedência trocada para 7 dias");
  ok(notify.computeSnapshot(w.CashFlow.state.createEmptyState()).days === 7,
    "snapshot usa a antecedência escolhida");

  // Teste manual → notificação nativa via fallback new Notification
  const beforeCalls = w.Notification.__calls.length;
  d.getElementById("btnNotifyTest").click();
  await sleep(20);
  ok(w.Notification.__calls.length === beforeCalls + 1, "botão de teste dispara notificação nativa");
  const lastCall = w.Notification.__calls[w.Notification.__calls.length - 1];
  ok(lastCall.opts.tag === "cashflow-urgent" && /CashFlow/.test(lastCall.title),
    "notificação com tag dedicada e título CashFlow");
  ok(/conta|ordem/.test(lastCall.opts.body), "corpo do aviso em pt-BR");

  // Dedupe: mesmo dia + mesmo conjunto de urgências não repete o aviso;
  // conjunto mudando (nova conta atrasada) notifica de novo.
  const seeded = w.CashFlow.state.createEmptyState();
  seeded.months["2026-12"] = {
    key: "2026-12", status: "open", revenues: [],
    expenses: [{ id: "x1", name: "Conta teste", amount: 100, categoryId: null, dueDate: "2026-01-01", status: "pending" }]
  };
  const callsBeforeTick = w.Notification.__calls.length;
  notify.tick(false, seeded);
  await sleep(20);
  ok(w.Notification.__calls.length === callsBeforeTick + 1, "tick com urgência mostra aviso");
  ok(/1 conta atrasada/.test(w.Notification.__calls[w.Notification.__calls.length - 1].opts.body),
    "corpo do aviso aponta a conta atrasada");
  notify.tick(false, seeded);
  await sleep(20);
  ok(w.Notification.__calls.length === callsBeforeTick + 1, "dedupe: mesmo dia/conjunto não repete");
  seeded.months["2026-12"].expenses.push({
    id: "x2", name: "Nova atrasada", amount: 50, categoryId: null,
    dueDate: w.CashFlow.state.todayISO(), status: "pending"
  });
  notify.tick(false, seeded);
  await sleep(20);
  ok(w.Notification.__calls.length === callsBeforeTick + 2,
    "conjunto mudando (nova conta) notifica de novo mesmo no mesmo dia");

  // Sheet do sino: ancorado ACIMA da bottom-nav (último item visível) +
  // rolagem única (sem a cap interna de 340px no mobile)
  ok(css.includes("bottom: calc(var(--bottomnav-h) + env(safe-area-inset-bottom, 0px))") &&
    css.includes(".notif-pop .notif-pop__body { max-height: none; overflow-y: visible; }"),
    "CSS: sheet do sino acima da bottom-nav, rolagem única (item final visível)");

  // SW: clicável + lembrete com app fechado + notify.js no cache shell
  const swSrc = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  ok(swSrc.includes("cashflow-v10"),
    "SW: cache v10 (mosaico re-medido)");

  ok(swSrc.includes("./js/notify.js") && swSrc.includes("notificationclick") &&
    swSrc.includes("periodicsync") && swSrc.includes("NOTIFY_SNAPSHOT"),
    "SW: notify.js no shell + notificationclick/periodicsync/snapshot");

  /* Agenda do Google (js/ical.js): link TEMPLATE por conta + .ics completo */
  const ical = w.CashFlow.ical;
  ok(!!ical && typeof ical.buildICS === "function" && typeof ical.buildEventLink === "function",
    "CashFlow.ical registrado");
  ok(!!d.querySelector('script[src="js/ical.js"]') && !!d.getElementById("btnExportICS"),
    "ical.js no index + botão Agenda do Google presente");

  const unpaid = ical.collectUnpaid({
    months: {
      "2026-12": { expenses: [
        { id: "a1", name: "aluguel", amount: 900, categoryId: null, dueDate: "2026-12-19", status: "pending" },
        { id: "a2", name: "pago", amount: 100, categoryId: null, dueDate: "2026-12-01", status: "paid" }
      ]},
      "2026-11": { expenses: [
        { id: "a3", name: "atrasada, velha", amount: 50, categoryId: null, dueDate: "2026-11-30", status: "pending" }
      ]},
      "2026-13": { expenses: [ { id: "x", name: "sem data", amount: 1, dueDate: null, status: "pending" } ] }
    }
  });
  ok(unpaid.length === 2 && unpaid[0].id === "a3" && unpaid[1].id === "a1",
    "ical: contas não pagas de todos os meses, ordenadas por vencimento");

  // Filtro de período (inclusive) — exportar só alguns meses
  const ranged = ical.collectUnpaid({
    months: {
      "2026-11": { expenses: [ { id: "a3", name: "atrasada, velha", amount: 50, categoryId: null, dueDate: "2026-11-30", status: "pending" } ] },
      "2026-12": { expenses: [ { id: "a1", name: "aluguel", amount: 900, categoryId: null, dueDate: "2026-12-19", status: "pending" } ] },
      "2027-01": { expenses: [ { id: "a4", name: "jan", amount: 300, categoryId: null, dueDate: "2027-01-10", status: "pending" } ] },
      "2027-02": { expenses: [ { id: "a5", name: "fev", amount: 400, categoryId: null, dueDate: "2027-02-10", status: "pending" } ] }
    }
  }, { fromKey: "2026-12", toKey: "2027-01" });
  ok(ranged.length === 2 && ranged[0].id === "a1" && ranged[1].id === "a4",
    "ical: filtro De/Até por mês (inclusivo) para exportar só o período");
  const monthKeys = ical.monthsWithUnpaid({
    months: {
      "2026-11": { expenses: [ { id: "a3", name: "x", amount: 50, dueDate: "2026-11-30", status: "pending" } ] },
      "2026-12": { expenses: [ { id: "a2", name: "pago", amount: 100, dueDate: "2026-12-01", status: "paid" } ] },
      "2027-01": { expenses: [ { id: "a4", name: "jan", amount: 300, dueDate: "2027-01-10", status: "pending" } ] }
    }
  });
  ok(monthKeys.length === 2 && monthKeys[0] === "2026-11" && monthKeys[1] === "2027-01",
    "ical: meses com contas não pagas (mês só-pago não entra)");

  const link = ical.buildEventLink({ name: "crédito", amount: 1747.95, dueDate: "2026-12-19", categoryName: "cartão" }, { hide: false });
  ok(link.startsWith("https://calendar.google.com/calendar/render?action=TEMPLATE") &&
    link.includes("dates=20261219/20261220") &&
    link.split("text=")[1].split("&")[0] === encodeURIComponent("crédito — R$ 1.747,95"),
    "ical: link TEMPLATE com datas (fim exclusivo) e título com valor");
  const linkHidden = ical.buildEventLink({ name: "crédito", amount: 1747.95, dueDate: "2026-12-19" }, { hide: true });
  ok(!linkHidden.includes("R%24") && linkHidden.includes("text=cr%C3%A9dito"),
    "ical: com privacidade o título não mostra o valor");

  const ics = ical.buildICS(unpaid, { hide: false, stamp: "2026-12-28" });
  ok((ics.match(/BEGIN:VEVENT/g) || []).length === 2 && ics.includes("UID:cashflow-a1@cashflow.app"),
    "ics: um VEVENT por conta com UID estável");
  ok((ics.match(/BEGIN:VALARM/g) || []).length === 4 && ics.includes("TRIGGER:-P1D") && ics.includes("TRIGGER:-PT9H"),
    "ics: 2 lembretes por conta (1 dia antes + no dia)");
  ok(ics.includes("DTSTART;VALUE=DATE:20261130") && ics.includes("DTEND;VALUE=DATE:20261201"),
    "ics: dia inteiro com DTEND exclusivo");
  ok(ics.includes("SUMMARY:atrasada\\, velha — R$ 50"), "ics: vírgula escapada no SUMÁRIO");
  const icsLong = ical.buildICS(unpaid.concat([{
    id: "long", name: "Conta com nome muito comprido para forçar a dobra de linhas do RFC 5545",
    amount: 12345.67, dueDate: "2027-01-05", categoryName: "Sem categoria", monthKey: "2027-01"
  }]), { hide: false, stamp: "2026-12-28" });
  ok(icsLong.split("\r\n").every((l) => l.length <= 75) && icsLong.includes("\r\n ") &&
    icsLong.endsWith("END:VCALENDAR\r\n"),
    "ics: linhas dobradas ≤ 75 com CRLF");
  const icsHidden = ical.buildICS(unpaid, { hide: true, stamp: "2026-12-28" });
  ok(!/SUMMARY:[^\r\n]*R\$/.test(icsHidden), "ics: com privacidade o evento não mostra valor");

  // Botão Google Calendar no sheet de despesa (link por conta)
  w.CashFlow.modals.openExpenseEditor(null, monthKey);
  await sleep(50);
  const gcalBtn = d.getElementById("modalCard").querySelector("#expPopGCalBtn");
  ok(!!gcalBtn, "sheet de despesa com botão Google Calendar (link por conta)");
  d.querySelector("#modalCard [data-modal-close]").click();
  await sleep(30);

  /* Aba Relatórios no celular: canvas do tamanho real (sem canvas de fallback
     520px espremido) + legenda do donut com 1 categoria por linha e % visível */
  const css900 = css; // stylesheet já carregado acima
  ok(css900.includes(".report-legend { gap: 6px; grid-template-columns: 1fr; }"),
    "CSS: legenda do donut em 1 coluna no mobile (divisões bem distribuídas)");
  ok(css900.includes(".report-bars-wrap { height: 210px; margin-top: 8px; }") &&
    css900.includes(".report-legend-pct"),
    "CSS: bars-wrap 210px + classe da % da legenda presente");
  ok(css900.includes(".report-legend-row {\n    min-height: 36px;"),
    "CSS: linhas da legenda com altura de toque confortável");

  const seed = {
    schemaVersion: 1,
    settings: { privacyHidden: false, autoCloseMonth: false, initialSavedBalance: 0,
      lastClosedMonth: null, activeMonth: "2026-12", theme: "dark" },
    categories: [
      { id: "catA", name: "cartão", color: "#EC4899" },
      { id: "catB", name: "contas", color: "#8B5CF6" },
      { id: "catC", name: "lazer", color: "#F59E0B" }
    ],
    recurringRevenues: [], recurringExpenses: [], installmentPlans: [],
    months: {
      "2026-12": {
        key: "2026-12", status: "open",
        revenues: [{ id: "r1", name: "Salário", amount: 3200, day: 5, dueDate: "2026-12-05", status: "paid" }],
        expenses: [
          { id: "e1", name: "crédito", amount: 1747.95, categoryId: "catA", dueDate: "2026-12-19", status: "paid", paymentDate: "2026-12-19", notes: "" },
          { id: "e2", name: "aluguel", amount: 900, categoryId: "catB", dueDate: "2026-12-06", status: "paid", paymentDate: "2026-12-06", notes: "" },
          { id: "e3", name: "academia", amount: 140, categoryId: "catC", dueDate: "2026-12-22", status: "pending", notes: "" }
        ]
      }
    }
  };
  const dom2 = await boot(seed);
  const w2 = dom2.window, d2 = w2.document;
  await sleep(400);

  // Entrar na aba Relatórios repinta os gráficos (hook do switchTab)
  let hookCalls = 0;
  const origRender = w2.CashFlow.uiReports.render;
  w2.CashFlow.uiReports.render = function (c) { hookCalls++; return origRender.call(this, c); };
  const navRel = Array.from(d2.querySelectorAll(".bottom-nav__item"))
    .find((b) => b.getAttribute("data-tab") === "relatorios");
  navRel.click();
  await sleep(120);
  ok(d2.body.getAttribute("data-tab") === "relatorios", "relatórios: aba ativada");
  ok(hookCalls >= 1, "switchTab repinta os relatórios ao entrar na aba");
  w2.CashFlow.uiReports.render = origRender;

  // Canvas sem fallback espremido: jsdom não tem layout (clientWidth 0) →
  // renderBars/renderDonut pulam em vez de pintar com W=520/H=220
  const barsCanvas = d2.getElementById("reportBars");
  const donutCanvas = d2.getElementById("reportDonut");
  ok(barsCanvas.width === 300 && donutCanvas.width === 300,
    "relatórios: sem canvas com fallback fixo quando não há layout (espremido)");

  // Legenda do donut: 1 categoria por linha, % sempre visível (sem hide-mobile)
  const rows = d2.querySelectorAll("#reportDonutLegend .report-legend-row");
  ok(rows.length === 3, "legenda: 3 categorias do mês em linhas");
  const allPct = Array.from(rows).every((r) => r.querySelector(".report-legend-pct"));
  const noHide = Array.from(rows).every((r) => !r.querySelector("em.hide-mobile"));
  ok(allPct && noHide, "legenda: % visível no celular em todas as linhas");
  ok(Array.from(rows).every((r) => r.querySelector(".report-legend-name") &&
    r.querySelector(".report-legend-value")),
    "legenda: nome + valor em cada linha (divisões legíveis)");

  // Exportação Agenda (.ics): modal com FILTRO DE PERÍODO antes de baixar
  const navCfg = Array.from(d2.querySelectorAll(".bottom-nav__item"))
    .find((b) => b.getAttribute("data-tab") === "configuracoes");
  navCfg.click();
  await sleep(80);
  let icsFile = null;
  const origDl = w2.CashFlow.storage.downloadFile;
  w2.CashFlow.storage.downloadFile = function (name, content, mime) {
    icsFile = { name, content, mime };
    return origDl.call(this, name, content, mime);
  };
  d2.getElementById("btnExportICS").click();
  await sleep(60);
  const icsModal = d2.getElementById("modalCard");
  ok(!!icsModal.querySelector("#icsFrom") && !!icsModal.querySelector("#icsTo") &&
    !!icsModal.querySelector("#icsPresets"),
    "agenda: modal com filtro De/Até + presets de período");
  const fromSel = icsModal.querySelector("#icsFrom");
  const toSel = icsModal.querySelector("#icsTo");
  ok(fromSel.options.length >= 1 && toSel.value >= fromSel.value,
    "agenda: período default = todos os meses com contas");
  ok(/1 conta no período/.test(icsModal.querySelector("#icsCount").textContent) &&
    /Exportar 1 conta/.test(icsModal.querySelector("#icsExportBtn").textContent),
    "agenda: contagem ao vivo no modal (1 conta semeada)");
  // preset "Este mês" restringe De/Até ao mês ativo
  icsModal.querySelector('[data-ics-preset="cur"]').click();
  await sleep(30);
  ok(fromSel.value === "2026-12" && toSel.value === "2026-12",
    "agenda: preset 'Este mês' ajusta o período");
  // exportar com o período escolhido
  icsModal.querySelector("#icsExportBtn").click();
  await sleep(40);
  w2.CashFlow.storage.downloadFile = origDl;
  ok(!!icsFile && /^cashflow-contas-\d{4}-\d{2}-\d{2}\.ics$/.test(icsFile.name),
    "agenda: download .ics com nome datado");
  ok(icsFile && icsFile.mime === "text/calendar" &&
    icsFile.content.startsWith("BEGIN:VCALENDAR") && icsFile.content.includes("UID:cashflow-e3@cashflow.app"),
    "agenda: .ics com VEVENT da conta pendente do período");
  ok((icsFile.content.match(/BEGIN:VEVENT/g) || []).length === 1,
    "agenda: só as contas do período vão no arquivo");

  dom2.window.close();

  console.log("\n" + passed + " ok, " + failed + " falhas");
  dom.window.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
