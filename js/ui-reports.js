/* ============================================================================
   CASHFLOW — RELATÓRIOS E EXPORTAÇÃO (js/ui-reports.js) — ETAPA 05 (FINAL)
   ----------------------------------------------------------------------------
   Aba Relatórios (ref-relatorios.png):
   - 4 KPIs compactos (variação, % de uso, % livre/Estouro, Saldo Economizado)
   - Gráfico Donut "Despesas por Categoria" em canvas puro (tooltip + legenda)
   - Gráfico de barras "Comparativo Mensal" (últimos 6 meses, tooltip, estouro
     em carmesim) — ZERO bibliotecas externas, 100% offline.
   Modal de Exportação (ref-modal-exportacao.png):
   - Relatório Completo (KPIs + blocos proporcionais + tabela) vs Resumido
   - Formato PDF (.pdf) via impressão nativa ou Imagem (.png) via canvas 2D
   - Pré-visualização em folha A4 antes de baixar
   Os blocos proporcionais reutilizam o cálculo puro de js/blocks.js.
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var B = window.CashFlow.blocks;

  var ICON_DOC = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M9 13h6M9 17h4"/></svg>';
  var ICON_DOWNLOAD = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>';
  var ICON_EYE = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  var ICON_X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  var ICON_WALLET = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><circle cx="17" cy="14.5" r="1.3" fill="currentColor" stroke="none"/></svg>';

  var BAR_REVENUE = "#7FD8AC";   // esmeralda suave (referência)
  var BAR_EXPENSE = "#8499F2";   // azul/índigo suave (referência)
  var CRIMSON = "#991B1B";
  var NO_CAT_COLOR = "#6B7280";

  /* --------------------------------------------------------- Estado da aba */
  var ctx = null;
  var exportType = "completo";      // completo | resumido (faixa inferior)
  var includeSaved = true;
  var includeDueTable = true;

  /* Estado do modal de exportação */
  var modal = null;                 // { type, format, includeSaved, respectPrivacy }

  function db() { return ctx.getDB(); }
  function $(id) { return document.getElementById(id); }

  /** Cor de um token CSS do tema vigente (canvas não herda variáveis). */
  function cssVar(name, fallback) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name);
      return (v && v.trim()) || fallback;
    } catch (e) {
      return fallback;
    }
  }
  function activeKey() { return db().settings.activeMonth; }
  function hidden() { return !!db().settings.privacyHidden; }
  function money(v, forceHidden) {
    return S.fmtMoney(v, forceHidden === undefined ? hidden() : forceHidden);
  }
  /* Valor com variante por viewport: desktop = centavos; mobile (refs) = curto. */
  function moneyDual(v) {
    return '<span class="hide-mobile">' + S.escapeHtml(money(v)) + "</span>" +
      '<span class="only-mobile">' + S.escapeHtml(S.fmtMoneyShort(v, hidden()).replace("- R$ ", "-R$ ")) + "</span>";
  }

  /* ========================================================================
     DADOS
     ======================================================================== */
  function monthInfo(key) {
    var m = S.getMonth(db(), key);
    var t = S.monthTotals(m);
    return {
      key: key, exists: !!m,
      revenues: t.revenues, expenses: t.expenses, balance: t.balance,
      status: m ? m.status : "open",
      expensesList: m && m.expenses ? m.expenses.slice() : []
    };
  }

  /** Despesas do mês agrupadas por categoria, do maior para o menor valor. */
  function categoryData(key) {
    var info = monthInfo(key);
    var map = {};
    info.expensesList.forEach(function (exp) {
      var cat = S.categoryById(db(), exp.categoryId);
      var id = exp.categoryId || "none";
      if (!map[id]) {
        map[id] = {
          id: id,
          name: exp.categoryId ? cat.name : "Sem categoria",
          color: exp.categoryId ? cat.color : NO_CAT_COLOR,
          amount: 0
        };
      }
      if (isFinite(exp.amount)) map[id].amount += exp.amount;
    });
    var list = Object.keys(map).map(function (k) { return map[k]; });
    list.sort(function (a, b) {
      if (b.amount !== a.amount) return b.amount - a.amount;
      return a.name.localeCompare(b.name, "pt-BR");
    });
    var total = 0;
    list.forEach(function (c) { total += c.amount; });
    list.forEach(function (c) {
      c.pct = total > 0 ? (c.amount / total) * 100 : 0;
    });
    return { total: total, categories: list };
  }

  /** Últimos 6 meses (inclusive o selecionado) com receita/despesa/saldo. */
  function last6Months() {
    var out = [];
    for (var i = 5; i >= 0; i--) {
      var key = S.addMonths(activeKey(), -i);
      var info = monthInfo(key);
      out.push({
        key: key, label: S.monthLabelShort(key),
        revenues: info.revenues, expenses: info.expenses, balance: info.balance,
        overflow: info.expenses > info.revenues && info.expenses > 0
      });
    }
    return out;
  }

  function isOverflowMonth(key) {
    var info = monthInfo(key);
    return info.expenses > info.revenues && info.expenses > 0;
  }

  /* ========================================================================
     KPIs DA ABA
     ======================================================================== */
  /* Percentual com variante por viewport (mobile = refs: inteiro >= 10%). */
  function pctDual(v) {
    return '<span class="hide-mobile">' + S.fmtPercent(v) + "</span>" +
      '<span class="only-mobile">' + S.fmtPercentMobile(v) + "</span>";
  }

  function renderKPIs() {
    var key = activeKey();
    var info = monthInfo(key);
    var prev = monthInfo(S.addMonths(key, -1));

    $("reportKpiReceita").textContent = money(info.revenues);
    $("reportKpiDespesas").textContent = money(info.expenses);
    $("reportKpiSaldo").innerHTML = moneyDual(info.balance);

    // Pílula 1: variação da receita vs mês anterior
    var varEl = $("reportKpiReceitaPill");
    if (prev.revenues > 0 && info.revenues > 0) {
      var pct = ((info.revenues - prev.revenues) / prev.revenues) * 100;
      var rounded = Math.round(pct);
      varEl.textContent = (rounded >= 0 ? "+" : "") + rounded + "%";
      varEl.className = "kpi-pill " + (rounded >= 0 ? "kpi-pill--green" : "kpi-pill--red");
    } else {
      varEl.textContent = "--";
      varEl.className = "kpi-pill kpi-pill--gray";
    }

    // Pílula 2: despesas como % da receita
    var useEl = $("reportKpiDespesasPill");
    if (info.revenues > 0) {
      useEl.textContent = S.fmtPercent(S.safePercent(info.expenses, info.revenues));
      useEl.className = "kpi-pill kpi-pill--gray";
    } else {
      useEl.textContent = info.expenses > 0 ? "Sem receita" : "--";
      useEl.className = "kpi-pill kpi-pill--gray";
    }

    // Pílula 3: % livre ou Estouro
    var saldoEl = $("reportKpiSaldoPill");
    if (info.balance < 0) {
      saldoEl.textContent = "Estouro";
      saldoEl.className = "kpi-pill kpi-pill--red";
    } else if (info.revenues > 0) {
      saldoEl.innerHTML = pctDual(S.safePercent(info.balance, info.revenues)) + " livre";
      saldoEl.className = "kpi-pill kpi-pill--green";
    } else {
      saldoEl.textContent = "--";
      saldoEl.className = "kpi-pill kpi-pill--gray";
    }

    // Saldo Economizado: real (mês fechado) ou projeção (mês aberto)
    var saved = S.savedBalance(db());
    var savedEl = $("reportKpiSaved");
    var savedSub = $("reportKpiSavedSub");
    if (info.status === "closed") {
      savedEl.innerHTML = moneyDual(saved);
      savedSub.textContent = "Mês fechado • Acumulado até " + S.monthLabelShort(key);
    } else {
      savedEl.innerHTML = moneyDual(saved + info.balance);
      savedSub.textContent = "Projeção após fechamento";
    }

    $("reportMonthLabel").textContent = "Mês: " + S.monthLabelShort(key);
    $("reportDonutSub").textContent = S.monthLabelLong(key);
  }

  /* ========================================================================
     GRÁFICO DONUT — Despesas por Categoria (canvas puro)
     ======================================================================== */
  var donutSegs = [];   // {startAngle,endAngle,cat} para hit-test
  var donutGeom = null;

  function renderDonut() {
    var wrap = $("reportDonutWrap");
    var legend = $("reportDonutLegend");
    var canvas = $("reportDonut");
    if (!wrap || !canvas) return;
    var data = categoryData(activeKey());
    var hide = hidden();

    // Legenda HTML (ordenada do maior para o menor) — % sempre visível:
    // no celular é ela que permite entender as divisões do donut.
    if (!data.categories.length) {
      legend.innerHTML = '<p class="report-empty-text">Sem despesas neste mês para categorizar.</p>';
    } else {
      legend.innerHTML = data.categories.map(function (c) {
        return '<div class="report-legend-row" title="' + S.escapeHtml(c.name) + '">' +
          '<span class="dot" style="background:' + S.escapeHtml(c.color) + '"></span>' +
          '<span class="report-legend-name">' + S.escapeHtml(c.name) + "</span>" +
          '<span class="report-legend-value">' + moneyDual(c.amount) +
          ' <em class="report-legend-pct">(' + S.fmtPercent(c.pct) + ")</em></span>" +
          "</div>";
      }).join("");
    }

    // Painel escondido (render geral de todas as abas): sem layout ainda —
    // pular o canvas; o switchTab para "relatorios" repinta com medida real.
    if (wrap.clientWidth < 50) { donutSegs = []; return; }

    var size = Math.max(180, Math.min(260, wrap.clientWidth || 240));
    var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    var g = null;
    try { g = canvas.getContext("2d"); } catch (e) { g = null; }
    if (!g) { donutSegs = []; return; }   // ambientes sem canvas (testes)
    g.scale(dpr, dpr);
    g.clearRect(0, 0, size, size);

    var cx = size / 2, cy = size / 2;
    var rOut = size / 2 - 6, rIn = rOut * 0.62;
    donutSegs = [];
    donutGeom = { cx: cx, cy: cy, rOut: rOut, rIn: rIn, canvas: canvas };

    if (!data.categories.length) {
      // Estado vazio elegante: anel tracejado
      g.setLineDash([6, 7]);
      g.strokeStyle = cssVar("--border-dashed", "#D3DAE2");
      g.lineWidth = rOut - rIn;
      g.beginPath();
      g.arc(cx, cy, (rOut + rIn) / 2, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = cssVar("--icon-muted", "#9AA5B1");
      g.font = "600 13px Inter, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("Sem despesas", cx, cy - 8);
      g.font = "400 11px Inter, sans-serif";
      g.fillText("neste mês", cx, cy + 10);
      drawDonutCenter(g, cx, cy, 0, hide);
      return;
    }

    var start = -Math.PI / 2;
    data.categories.forEach(function (c) {
      var ang = (c.pct / 100) * Math.PI * 2;
      var gap = data.categories.length > 1 ? 0.012 : 0;
      g.beginPath();
      g.arc(cx, cy, rOut, start + gap, start + ang - gap);
      g.arc(cx, cy, rIn, start + ang - gap, start + gap, true);
      g.closePath();
      g.fillStyle = c.color;
      g.fill();
      donutSegs.push({ start: start, end: start + ang, cat: c });
      start += ang;
    });

    drawDonutCenter(g, cx, cy, data.total, hide);
  }

  function drawDonutCenter(g, cx, cy, total, hide) {
    g.fillStyle = cssVar("--text-primary", "#111827");
    g.font = "700 17px Inter, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(hide ? "R$ ••••" : S.fmtMoney(total).replace("R$ ", "R$ "), cx, cy - 7);
    g.fillStyle = cssVar("--text-muted", "#6B7280");
    g.font = "400 11px Inter, sans-serif";
    g.fillText("Total Gasto", cx, cy + 13);
  }

  function donutHitTest(event) {
    if (!donutGeom || !donutSegs.length) return null;
    var rect = donutGeom.canvas.getBoundingClientRect();
    var x = event.clientX - rect.left - donutGeom.cx;
    var y = event.clientY - rect.top - donutGeom.cy;
    var dist = Math.sqrt(x * x + y * y);
    if (dist < donutGeom.rIn || dist > donutGeom.rOut) return null;
    var ang = Math.atan2(y, x);
    for (var i = 0; i < donutSegs.length; i++) {
      var seg = donutSegs[i];
      var a = ang;
      // normaliza para o intervalo do segmento (começa em -PI/2)
      while (a < seg.start) a += Math.PI * 2;
      if (a >= seg.start && a <= seg.end) return seg.cat;
    }
    return null;
  }

  /* ========================================================================
     GRÁFICO DE BARRAS — Comparativo Mensal (canvas puro)
     ======================================================================== */
  var barsGeom = null;   // {groups:[{x,w,month}], canvas}

  function niceStep(maxVal) {
    if (!(maxVal > 0)) return 1;
    var raw = maxVal / 4;
    var pow = Math.pow(10, Math.floor(Math.log10(raw)));
    var mults = [1, 2, 2.5, 4, 5, 10];
    for (var i = 0; i < mults.length; i++) {
      if (raw <= mults[i] * pow) return mults[i] * pow;
    }
    return 10 * pow;
  }

  function fmtAxis(v, hide, narrow) {
    if (hide) return "••••";
    if (v === 0) return narrow ? "0" : "R$ 0";
    if (v >= 1000) {
      var k = v / 1000;
      var t = (Math.round(k * 10) / 10).toLocaleString("pt-BR") + "k";
      return narrow ? t : "R$ " + t;
    }
    return narrow ? String(Math.round(v)) : "R$ " + Math.round(v);
  }

  function renderBars() {
    var canvas = $("reportBars");
    var wrap = $("reportBarsWrap");
    if (!canvas || !wrap) return;
    /* Painel escondido (render geral de todas as abas): clientWidth = 0 —
       desenhar com fallback fixo deixava o canvas 520px espremido pelo
       max-width e 30px mais alto que a caixa no mobile. Pula; o switchTab
       para "relatorios" repinta com a medida real. */
    if (wrap.clientWidth < 50) { barsGeom = null; return; }
    var months = last6Months();
    var hide = hidden();

    var W = Math.max(280, Math.min(wrap.clientWidth || 520, 720));
    var H = Math.max(170, Math.min(300, wrap.clientHeight || 260));
    var dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    var g = null;
    try { g = canvas.getContext("2d"); } catch (e) { g = null; }
    if (!g) { barsGeom = null; return; }
    g.scale(dpr, dpr);
    g.clearRect(0, 0, W, H);

    var narrow = W < 480;
    var padL = narrow ? 46 : 58, padR = 14, padT = 16, padB = 34;
    var plotW = W - padL - padR, plotH = H - padT - padB;

    var maxVal = 0;
    months.forEach(function (m) {
      maxVal = Math.max(maxVal, m.revenues, m.expenses);
    });
    var step = niceStep(maxVal);
    var top = Math.max(step, Math.ceil(maxVal / step) * step);

    // Grade + rótulos do eixo Y (estreito: sem "R$" — cabe sem cortar)
    g.font = "400 10.5px Inter, sans-serif";
    g.textAlign = "right";
    g.textBaseline = "middle";
    for (var v = 0; v <= top + 1e-6; v += step) {
      var y = padT + plotH - (v / top) * plotH;
      g.strokeStyle = cssVar("--grid-line", "#EDF0F3");
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(padL, y);
      g.lineTo(W - padR, y);
      g.stroke();
      g.fillStyle = cssVar("--icon-muted", "#9AA5B1");
      g.fillText(fmtAxis(v, hide, narrow), padL - 8, y);
    }

    // Barras agrupadas
    var groupW = plotW / months.length;
    var barW = Math.min(30, Math.max(9, groupW * 0.28));
    var groups = [];
    months.forEach(function (m, i) {
      var gx = padL + groupW * i + groupW / 2;
      var xRev = gx - barW - 2;
      var xExp = gx + 2;

      var hRev = top > 0 ? (m.revenues / top) * plotH : 0;
      var hExp = top > 0 ? (m.expenses / top) * plotH : 0;

      drawBar(g, xRev, padT + plotH - hRev, barW, hRev, BAR_REVENUE);
      drawBar(g, xExp, padT + plotH - hExp, barW, hExp, m.overflow ? CRIMSON : BAR_EXPENSE);

      g.fillStyle = cssVar("--text-muted", "#6B7280");
      g.font = "500 11px Inter, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "top";
      g.fillText(m.label.split(" ")[0], gx, padT + plotH + 9);
      groups.push({ x: gx - barW - 2, w: barW * 2 + 4, month: m });
    });
    barsGeom = { groups: groups, canvas: canvas };
  }

  function drawBar(g, x, y, w, h, color) {
    if (h <= 0) return;
    var r = Math.min(4, w / 2, h);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y + h);
    g.lineTo(x, y + r);
    g.arcTo(x, y, x + r, y, r);
    g.lineTo(x + w - r, y);
    g.arcTo(x + w, y, x + w, y + r, r);
    g.lineTo(x + w, y + h);
    g.closePath();
    g.fill();
  }

  function barsHitTest(event) {
    if (!barsGeom) return null;
    var rect = barsGeom.canvas.getBoundingClientRect();
    var x = event.clientX - rect.left;
    for (var i = 0; i < barsGeom.groups.length; i++) {
      var gr = barsGeom.groups[i];
      if (x >= gr.x - 6 && x <= gr.x + gr.w + 6) return gr.month;
    }
    return null;
  }

  /* Tooltips compartilhados */
  function showTooltip(el, event, html) {
    if (!el) return;
    el.innerHTML = html;
    el.hidden = false;
    var host = el.parentNode.getBoundingClientRect();
    el.style.left = (event.clientX - host.left + 12) + "px";
    el.style.top = (event.clientY - host.top + 10) + "px";
  }
  function hideTooltip(el) { if (el) el.hidden = true; }

  /* ========================================================================
     MODELO DE RELATÓRIO (compartilhado por PNG, PDF e preview)
     ======================================================================== */
  function buildReportModel(opts) {
    var key = opts.monthKey || activeKey();
    var hide = opts.maskValues;
    var info = monthInfo(key);
    var cats = categoryData(key);
    var items = info.expensesList.map(function (exp) {
      var cat = S.categoryById(db(), exp.categoryId);
      return {
        id: exp.id, name: exp.name, amount: exp.amount,
        color: exp.categoryId ? cat.color : NO_CAT_COLOR,
        categoryId: exp.categoryId || null,
        categoryName: exp.categoryId ? cat.name : "Sem categoria",
        statusLabel: S.expenseStatusLabel(exp),
        dueDate: exp.dueDate
      };
    });
    var total = info.expenses;
    var layout = B.layout({
      expenses: items,
      revenue: info.revenues,
      width: 1460,
      zoom: 1
    });
    var sorted = info.expensesList.slice().sort(function (a, b) {
      return String(a.dueDate || "").localeCompare(String(b.dueDate || ""));
    });
    return {
      monthKey: key,
      monthLabel: S.monthLabelLong(key),
      generatedAt: S.formatDateBR(S.todayISO()),
      type: opts.type || "completo",
      includeSaved: opts.includeSaved !== false,
      includeDueTable: opts.includeDueTable !== false,
      revenues: info.revenues, expenses: info.expenses, balance: info.balance,
      overflow: total > info.revenues && total > 0,
      overflowAmount: Math.max(0, total - info.revenues),
      savedBalance: S.savedBalance(db()),
      projection: S.savedBalance(db()) + info.balance,
      monthStatus: info.status,
      categories: cats.categories,
      items: items,
      blocks: layout,
      expensesSorted: sorted,
      maskValues: !!hide
    };
  }

  function moneyAt(model, v) {
    return model.maskValues ? "R$ ••••" : S.fmtMoney(v);
  }

  /* ========================================================================
     PNG — desenho programático em canvas 2D (1600px, alta resolução)
     ======================================================================== */
  function roundRectPath(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function drawBlocksOnCanvas(g, model, x, y, width) {
    var res = B.layout({
      expenses: model.items,
      revenue: model.revenues,
      width: width,
      zoom: 1
    });
    var M = 1.5;
    // fundo da área
    roundRectPath(g, x - 10, y - 10, width + 20, res.masterHeight + 20, 12);
    g.fillStyle = "#FCFDFE";
    g.fill();
    g.strokeStyle = "#E2E6EA";
    g.stroke();

    if (res.overflowRect) {
      var or = res.overflowRect;
      g.fillStyle = "rgba(185,28,28,0.10)";
      roundRectPath(g, x + or.x, y, Math.max(4, or.w), res.masterHeight, 8);
      g.fill();
    }

    res.items.forEach(function (item, index) {
      var r = res.rects[item.id];
      if (!r) return;
      var bg = res.isOverflow ? B.CRIMSONS[index % B.CRIMSONS.length] : item.color;
      var bx = x + r.x + M, by = y + r.y + M;
      var bw = Math.max(6, r.w - 3), bh = Math.max(6, r.h - 3);
      roundRectPath(g, bx, by, bw, bh, 7);
      g.fillStyle = bg;
      g.fill();
      if (res.isOverflow) {
        g.beginPath();
        g.arc(bx + bw - 10, by + 10, 4.5, 0, Math.PI * 2);
        g.fillStyle = item.color;
        g.fill();
      }
      if (bw >= 60) {
        g.fillStyle = "#fff";
        g.font = "600 11px Inter, sans-serif";
        g.textAlign = "left";
        g.textBaseline = "top";
        var name = item.name.length > 22 && bw < 160 ? item.name.slice(0, 20) + "…" : item.name;
        g.fillText(name, bx + 7, by + 7, bw - 14);
        if (bh >= 34) {
          g.font = "700 11.5px Inter, sans-serif";
          g.fillText(moneyAt(model, item.amount).replace("R$ ", "R$ "), bx + 7, by + 24, bw - 14);
        }
      }
    });

    if (res.freeRect) {
      var fr = res.freeRect;
      var fx = x + fr.x + M, fy = y + M;
      var fw = Math.max(6, fr.w - 3), fh = Math.max(6, res.masterHeight - 3);
      g.setLineDash([5, 5]);
      roundRectPath(g, fx, fy, fw, fh, 7);
      g.fillStyle = "#F0FAF4";
      g.fill();
      g.strokeStyle = "#A9DDBE";
      g.stroke();
      g.setLineDash([]);
      if (fw >= 120) {
        g.fillStyle = "#5E8A6E";
        g.font = "700 9.5px Inter, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText("SALDO LIVRE", fx + fw / 2, fy + fh / 2 - 12);
        g.fillStyle = "#14532D";
        g.font = "700 13px Inter, sans-serif";
        g.fillText(moneyAt(model, model.revenues - model.expenses), fx + fw / 2, fy + fh / 2 + 8);
      }
    }

    if (res.isOverflow) {
      var lx = x + res.capacityX;
      g.setLineDash([6, 5]);
      g.strokeStyle = CRIMSON;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(lx, y);
      g.lineTo(lx, y + res.masterHeight);
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = CRIMSON;
      g.font = "700 9.5px Inter, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "bottom";
      g.fillText("LIMITE 100% DA RECEITA", lx, y - 2);
    }
    return res;
  }

  function drawReportPNG(model, onComplete) {
    var W = 1600, M = 60;
    var innerW = W - M * 2;
    var hasSaved = model.includeSaved;
    var hasTable = model.includeDueTable;
    var isCompleto = model.type === "completo";

    // Altura dinâmica — nunca corta despesas
    var blocksRes = null;
    if (isCompleto) {
      blocksRes = B.layout({ expenses: model.items, revenue: model.revenues, width: 1460, zoom: 1 });
    }
    var rows = hasTable ? model.expensesSorted.length : 0;
    var H = 210 + 130 + (model.overflow ? 64 : 0) +
      (isCompleto ? 60 + blocksRes.masterHeight + 56 : 0) +
      (hasTable ? 60 + Math.max(1, rows) * 46 + 10 : 0) + 70;

    var canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = Math.round(H);
    var g = null;
    try { g = canvas.getContext("2d"); } catch (e) { g = null; }
    if (!g) { onComplete(null); return; }

    // Fundo
    g.fillStyle = "#FFFFFF";
    g.fillRect(0, 0, W, H);

    // Cabeçalho
    g.fillStyle = "#111827";
    g.font = "700 26px Inter, sans-serif";
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillText("CashFlow", M, 66);
    g.font = "500 16px Inter, sans-serif";
    g.fillStyle = "#4B5563";
    g.fillText("Relatório Financeiro — " + model.monthLabel, M + 118, 66);
    g.font = "400 12.5px Inter, sans-serif";
    g.fillStyle = "#9AA5B1";
    g.textAlign = "right";
    g.fillText("Gerado em " + model.generatedAt, W - M, 66);
    g.strokeStyle = "#E2E6EA";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(M, 92);
    g.lineTo(W - M, 92);
    g.stroke();

    // KPIs
    var kpis = [
      { label: "Receita Total", value: moneyAt(model, model.revenues) },
      { label: "Total Despesas", value: moneyAt(model, model.expenses) },
      { label: "Saldo do Mês", value: moneyAt(model, model.balance) }
    ];
    if (hasSaved) {
      kpis.push({
        label: "Saldo Economizado",
        value: moneyAt(model, model.monthStatus === "closed" ? model.savedBalance : model.projection),
        sub: model.monthStatus === "closed" ? "Acumulado até " + model.monthLabel : "Projeção após fechamento",
        saved: true
      });
    }
    var kw = (innerW - (kpis.length - 1) * 18) / kpis.length;
    kpis.forEach(function (k, i) {
      var x = M + i * (kw + 18), y = 112, h = 100;
      roundRectPath(g, x, y, kw, h, 12);
      g.fillStyle = k.saved ? "#F2FBF6" : "#FFFFFF";
      g.fill();
      g.strokeStyle = k.saved ? "#C9EAD8" : "#E2E6EA";
      g.stroke();
      g.fillStyle = "#6B7280";
      g.font = "500 13px Inter, sans-serif";
      g.textAlign = "left";
      g.textBaseline = "top";
      g.fillText(k.label, x + 18, y + 18);
      g.fillStyle = "#111827";
      g.font = "700 24px Inter, sans-serif";
      g.fillText(k.value, x + 18, y + 42);
      if (k.sub) {
        g.fillStyle = "#5F8A72";
        g.font = "400 11.5px Inter, sans-serif";
        g.fillText(k.sub, x + 18, y + 76);
      }
    });

    var curY = 112 + 100 + 30;

    // Alerta de estouro
    if (model.overflow) {
      roundRectPath(g, M, curY, innerW, 46, 10);
      g.fillStyle = "#FEF2F2";
      g.fill();
      g.strokeStyle = "#FECACA";
      g.stroke();
      g.fillStyle = CRIMSON;
      g.font = "700 14px Inter, sans-serif";
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.fillText("⚠ Estouro do orçamento: despesas acima da receita em " +
        moneyAt(model, model.overflowAmount), M + 18, curY + 23);
      curY += 64;
    }

    // Blocos proporcionais (modo Completo)
    if (isCompleto) {
      g.fillStyle = "#111827";
      g.font = "700 16px Inter, sans-serif";
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillText("Despesas do Mês — Blocos Proporcionais", M, curY + 18);
      curY += 34;
      drawBlocksOnCanvas(g, model, M, curY + 12, 1460);
      curY += 12 + blocksRes.masterHeight + 16;

      // Legenda de categorias
      var lx = M;
      g.textBaseline = "middle";
      model.categories.forEach(function (c) {
        var chip = c.name + "  " + moneyAt(model, c.amount) + " (" + S.fmtPercent(c.pct) + ")";
        g.font = "500 12px Inter, sans-serif";
        var cw = g.measureText(chip).width + 34;
        if (lx + cw > W - M) { lx = M; curY += 26; }
        roundRectPath(g, lx, curY, cw, 20, 10);
        g.fillStyle = "#FFFFFF";
        g.fill();
        g.strokeStyle = "#E2E6EA";
        g.stroke();
        g.beginPath();
        g.arc(lx + 12, curY + 10, 4.5, 0, Math.PI * 2);
        g.fillStyle = c.color;
        g.fill();
        g.fillStyle = "#4B5563";
        g.font = "500 12px Inter, sans-serif";
        g.textAlign = "left";
        g.fillText(chip, lx + 22, curY + 10.5);
        lx += cw + 8;
      });
      curY += 44;
    }

    // Tabela de despesas (por vencimento)
    if (hasTable) {
      g.fillStyle = "#111827";
      g.font = "700 15px Inter, sans-serif";
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillText("Despesas do Mês (por vencimento)", M, curY + 16);
      curY += 32;

      var cols = { name: M + 14, cat: M + 560, due: M + 850, val: M + 1080, st: M + 1300 };
      g.fillStyle = "#F3F5F7";
      roundRectPath(g, M, curY, innerW, 36, 8);
      g.fill();
      g.fillStyle = "#6B7280";
      g.font = "700 11px Inter, sans-serif";
      g.textBaseline = "middle";
      g.fillText("DESCRIÇÃO", cols.name, curY + 18);
      g.fillText("CATEGORIA", cols.cat, curY + 18);
      g.fillText("VENCIMENTO", cols.due, curY + 18);
      g.fillText("VALOR", cols.val, curY + 18);
      g.fillText("STATUS", cols.st, curY + 18);
      curY += 36;

      if (!model.expensesSorted.length) {
        g.fillStyle = "#9AA5B1";
        g.font = "500 13px Inter, sans-serif";
        g.fillText("Nenhuma despesa lançada neste mês.", cols.name, curY + 26);
        curY += 46;
      }
      model.expensesSorted.forEach(function (exp) {
        var cat = S.categoryById(db(), exp.categoryId);
        var st = S.expenseDisplayStatus(exp);
        g.fillStyle = "#FFFFFF";
        g.fillRect(M, curY, innerW, 46);
        g.strokeStyle = "#EFF2F5";
        g.beginPath();
        g.moveTo(M, curY + 46);
        g.lineTo(W - M, curY + 46);
        g.stroke();

        g.fillStyle = "#111827";
        g.font = "600 13px Inter, sans-serif";
        g.textBaseline = "middle";
        g.fillText(exp.name, cols.name, curY + 23, 520);

        g.beginPath();
        g.arc(cols.cat + 5, curY + 23, 4.5, 0, Math.PI * 2);
        g.fillStyle = exp.categoryId ? cat.color : NO_CAT_COLOR;
        g.fill();
        g.fillStyle = "#4B5563";
        g.font = "500 12.5px Inter, sans-serif";
        g.fillText(exp.categoryId ? cat.name : "Sem categoria", cols.cat + 16, curY + 23);

        g.fillStyle = "#4B5563";
        g.font = "500 12.5px Inter, sans-serif";
        g.fillText(S.formatDateBR(exp.dueDate), cols.due, curY + 23);

        g.fillStyle = "#111827";
        g.font = "700 13px Inter, sans-serif";
        g.fillText(moneyAt(model, exp.amount), cols.val, curY + 23);

        var stColor = st === "paid" ? "#047857" : st === "overdue" ? CRIMSON : "#B45309";
        var stBg = st === "paid" ? "#DAF6E7" : st === "overdue" ? "#FCE0DD" : "#FEF3C7";
        var stLabel = st === "paid" ? "Pago ✓" : st === "overdue" ? "Atrasado ⚠" : "Pendente";
        g.font = "700 11.5px Inter, sans-serif";
        var stW = g.measureText(stLabel).width + 20;
        roundRectPath(g, cols.st, curY + 11, stW, 24, 12);
        g.fillStyle = stBg;
        g.fill();
        g.fillStyle = stColor;
        g.fillText(stLabel, cols.st + 10, curY + 23);
        curY += 46;
      });
    }

    // Rodapé
    g.fillStyle = "#9AA5B1";
    g.font = "400 11.5px Inter, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillText("CashFlow — Relatório gerado em " + model.generatedAt +
      " • Valores em BRL (R$)" + (model.maskValues ? " • Modo privacidade ativo" : ""), W / 2, H - 28);

    if (typeof canvas.toBlob === "function") {
      canvas.toBlob(function (blob) { onComplete(blob); }, "image/png");
    } else {
      try {
        var dataUrl = canvas.toDataURL("image/png");
        var bin = atob(dataUrl.split(",")[1] || "");
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        onComplete(new window.Blob([arr], { type: "image/png" }));
      } catch (e) { onComplete(null); }
    }
  }

  /* ========================================================================
     PDF/Preview — folha A4 em HTML (com blocos via imagem do próprio canvas)
     ======================================================================== */
  function drawBlocksImage(model) {
    try {
      var c = document.createElement("canvas");
      var W = 700, H = 0;
      var res = B.layout({ expenses: model.items, revenue: model.revenues, width: 680, zoom: 1 });
      H = Math.max(150, res.masterHeight + 16);
      c.width = W * 2;
      c.height = H * 2;
      var g = c.getContext("2d");
      if (!g) return null;
      g.scale(2, 2);
      g.fillStyle = "#FCFDFE";
      g.fillRect(0, 0, W, H);
      drawBlocksOnCanvas(g, model, 10, 12, 680);
      return c.toDataURL("image/png");
    } catch (e) {
      return null;
    }
  }

  function buildReportSheetHTML(model, opts) {
    opts = opts || {};
    var m = model;
    var esc = S.escapeHtml;
    function moneyV(v) { return moneyAt(m, v); }

    var kpis =
      '<div class="rp-kpis">' +
        rpKpi("Receita Total", moneyV(m.revenues)) +
        rpKpi("Total Despesas", moneyV(m.expenses)) +
        rpKpi("Saldo do Mês", moneyV(m.balance)) +
        (opts.includeSaved
          ? rpKpi("Saldo Economizado",
              moneyV(m.monthStatus === "closed" ? m.savedBalance : m.projection),
              m.monthStatus === "closed" ? "Acumulado até " + esc(m.monthLabel) : "Projeção após fechamento")
          : "") +
      "</div>";

    var overflow = m.overflow
      ? '<div class="rp-alert">⚠ Estouro do orçamento: despesas acima da receita em ' +
        moneyV(m.overflowAmount) + "</div>"
      : "";

    var blocks = "";
    if (m.type === "completo") {
      var img = drawBlocksImage(m);
      blocks =
        '<h3 class="rp-section">Despesas do Mês — Blocos Proporcionais</h3>' +
        (img ? '<img class="rp-blocks-img" src="' + img + '" alt="Blocos proporcionais" />' : "") +
        '<div class="rp-legend">' + m.categories.map(function (c) {
          return '<span class="rp-legend-chip"><span class="rp-dot" style="background:' +
            esc(c.color) + '"></span>' + esc(c.name) + " · " + moneyV(c.amount) +
            " (" + S.fmtPercent(c.pct) + ")</span>";
        }).join("") + "</div>";
    }

    var table = "";
    if (opts.includeDueTable !== false) {
      table =
        '<h3 class="rp-section">Despesas do Mês (por vencimento)</h3>' +
        '<table class="rp-table"><thead><tr>' +
        "<th>Descrição</th><th>Categoria</th><th>Vencimento</th><th>Valor</th><th>Status</th>" +
        "</tr></thead><tbody>" +
        (m.expensesSorted.length
          ? m.expensesSorted.map(function (exp) {
              var cat = S.categoryById(db(), exp.categoryId);
              var st = S.expenseDisplayStatus(exp);
              var stLabel = st === "paid" ? "Pago ✓" : st === "overdue" ? "Atrasado ⚠" : "Pendente";
              var stCls = st === "paid" ? "rp-st--paid" : st === "overdue" ? "rp-st--overdue" : "rp-st--pending";
              return "<tr>" +
                "<td>" + esc(exp.name) + "</td>" +
                '<td><span class="rp-dot" style="background:' +
                  esc(exp.categoryId ? cat.color : NO_CAT_COLOR) + '"></span>' +
                  esc(exp.categoryId ? cat.name : "Sem categoria") + "</td>" +
                "<td>" + S.formatDateBR(exp.dueDate) + "</td>" +
                "<td>" + moneyV(exp.amount) + "</td>" +
                '<td><span class="rp-st ' + stCls + '">' + stLabel + "</span></td>" +
                "</tr>";
            }).join("")
          : '<tr><td colspan="5">Nenhuma despesa lançada neste mês.</td></tr>') +
        "</tbody></table>";
    }

    return '<div class="rp-sheet">' +
      '<div class="rp-head">' +
        "<strong>CashFlow</strong> · Relatório Financeiro — " + esc(m.monthLabel) +
        '<span class="rp-head__date">Gerado em ' + m.generatedAt + "</span>" +
      "</div>" +
      kpis + overflow + blocks + table +
      '<div class="rp-foot">CashFlow — Valores em BRL (R$)' +
        (m.maskValues ? " • Modo privacidade ativo" : "") + "</div>" +
      "</div>";
  }

  function rpKpi(label, value, sub) {
    return '<div class="rp-kpi' + (sub ? " rp-kpi--saved" : "") + '">' +
      '<span class="rp-kpi__label">' + label + "</span>" +
      '<strong class="rp-kpi__value">' + value + "</strong>" +
      (sub ? '<span class="rp-kpi__sub">' + sub + "</span>" : "") +
      "</div>";
  }

  /* ========================================================================
     FLUXOS DE EXPORTAÇÃO
     ======================================================================== */
  function currentModel(opts) {
    opts = opts || {};
    return buildReportModel({
      monthKey: activeKey(),
      type: opts.type || exportType,
      includeSaved: opts.includeSaved !== undefined ? opts.includeSaved : includeSaved,
      includeDueTable: opts.includeDueTable !== undefined ? opts.includeDueTable : includeDueTable,
      maskValues: opts.maskValues !== undefined ? opts.maskValues : hidden()
    });
  }

  function downloadPNG(model) {
    drawReportPNG(model, function (blob) {
      if (!blob) { ctx.toast("Não foi possível gerar a imagem.", "error"); return; }
      window.CashFlow.storage.downloadBlob(
        "cashflow-relatorio-" + model.monthKey + "-" + model.type + ".png",
        blob
      );
      ctx.toast("Relatório PNG baixado.", "ok");
    });
  }

  function downloadPDF(model, opts) {
    var root = $("print-report-root");
    if (!root) return;
    root.innerHTML = buildReportSheetHTML(model, {
      includeSaved: model.includeSaved,
      includeDueTable: model.includeDueTable
    });
    ctx.toast('No diálogo que abrir, escolha "Salvar como PDF".', "ok");
    setTimeout(function () {
      try { window.print(); } catch (e) { /* noop */ }
    }, 350);
  }

  /* ========================================================================
     MODAL DE EXPORTAÇÃO
     ======================================================================== */
  function openExportModal(presetFormat) {
    modal = {
      type: exportType,
      format: presetFormat === "png" ? "png" : "pdf",
      includeSaved: includeSaved,
      respectPrivacy: true
    };
    renderExportModal();
  }

  function renderExportModal() {
    var key = activeKey();
    var thumbBlocks =
      '<div class="rm-thumb__kpis"><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="rm-thumb__blocks">' +
        '<b style="background:#3B82F6;flex:2"></b><b style="background:#10B981;flex:1.4"></b>' +
        '<b style="background:#F97316;flex:1"></b><b style="background:#06B6D4;flex:.8"></b>' +
        '<b style="background:#8B5CF6;flex:1.2"></b><b style="background:#EC4899;flex:.7"></b>' +
        '<b style="background:#F59E0B;flex:.6"></b><b style="background:#64748B;flex:1"></b>' +
      "</div>" +
      '<div class="rm-thumb__rows"><i></i><i></i><i></i><i></i><i></i></div>';
    var thumbSimple =
      '<div class="rm-thumb__kpis"><i></i><i></i><i></i><i></i><i></i></div>' +
      '<div class="rm-thumb__rows rm-thumb__rows--tall"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>';

    var html =
      '<div class="modal-card__head">' +
        '<div class="rm-head">' + ICON_DOC +
          "<div><h2 class=\"modal-card__title\">Exportar Relatório — " + S.monthLabelLong(key) + "</h2>" +
          '<p class="modal-card__sub">Escolha o formato e o nível de detalhe do arquivo</p></div>' +
        "</div>" +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      '<div class="rm-types">' +
        '<button type="button" class="rm-type-card' + (modal.type === "completo" ? " is-selected" : "") +
          '" data-type="completo">' +
          '<span class="rm-check">✓</span>' +
          '<strong>Relatório Completo</strong>' +
          '<small>Inclui KPIs, gráfico de blocos proporcionais e lista de despesas</small>' +
          '<div class="rm-thumb">' + thumbBlocks + "</div>" +
        "</button>" +
        '<button type="button" class="rm-type-card' + (modal.type === "resumido" ? " is-selected" : "") +
          '" data-type="resumido">' +
          '<span class="rm-check">✓</span>' +
          '<strong>Relatório Resumido</strong>' +
          '<small>Apenas indicadores do mês, Saldo Economizado e tabela compacta</small>' +
          '<div class="rm-thumb">' + thumbSimple + "</div>" +
        "</button>" +
      "</div>" +
      '<div class="rm-bottom">' +
        '<div class="rm-format"><span>Formato:</span>' +
          '<button type="button" class="rm-format-pill' + (modal.format === "pdf" ? " is-active" : "") +
            '" data-format="pdf">PDF (.pdf)</button>' +
          '<button type="button" class="rm-format-pill' + (modal.format === "png" ? " is-active" : "") +
            '" data-format="png">Imagem (.png)</button>' +
        "</div>" +
        '<div class="rm-checks">' +
          '<label class="rm-check-row"><input type="checkbox" id="rmIncludeSaved"' +
            (modal.includeSaved ? " checked" : "") + " /> Incluir Saldo Economizado</label>" +
          '<label class="rm-check-row"><input type="checkbox" id="rmRespectPrivacy"' +
            (modal.respectPrivacy ? " checked" : "") + " /> Respeitar modo ocultar valores (R$ ••••)</label>" +
        "</div>" +
      "</div>" +
      '<div class="modal-card__actions modal-card__actions--spread">' +
        '<button class="btn btn-secondary" type="button" id="rmCancelBtn">Cancelar</button>' +
        '<span class="modal-actions-right">' +
          '<button class="btn btn-secondary" type="button" id="rmPreviewBtn">' + ICON_EYE + " Pré-visualizar</button>" +
          '<button class="btn btn-primary" type="button" id="rmDownloadBtn">' + ICON_DOWNLOAD + " Baixar Relatório</button>" +
        "</span>" +
      "</div>";

    ctx.openModal(html, { wide: true });
    bindExportModal();
  }

  function readModalOptions() {
    modal.includeSaved = !!($("rmIncludeSaved") && $("rmIncludeSaved").checked);
    modal.respectPrivacy = !!($("rmRespectPrivacy") && $("rmRespectPrivacy").checked);
  }

  function modalModel() {
    readModalOptions();
    return buildReportModel({
      monthKey: activeKey(),
      type: modal.type,
      includeSaved: modal.includeSaved,
      includeDueTable: true,
      maskValues: modal.respectPrivacy && hidden()
    });
  }

  function bindExportModal() {
    document.querySelectorAll(".rm-type-card").forEach(function (card) {
      card.addEventListener("click", function () {
        readModalOptions();
        modal.type = card.getAttribute("data-type");
        renderExportModal();
      });
    });
    document.querySelectorAll(".rm-format-pill").forEach(function (pill) {
      pill.addEventListener("click", function () {
        readModalOptions();
        modal.format = pill.getAttribute("data-format");
        renderExportModal();
      });
    });
    var cancel = $("rmCancelBtn");
    if (cancel) cancel.addEventListener("click", function () { ctx.closeModal(); });

    var preview = $("rmPreviewBtn");
    if (preview) preview.addEventListener("click", function () {
      var model = modalModel();
      var html =
        '<div class="modal-card__head">' +
          "<div><h2 class=\"modal-card__title\">Pré-visualização — " + S.monthLabelLong(activeKey()) + "</h2>" +
          '<p class="modal-card__sub">Folha A4 • ' +
            (modal.type === "completo" ? "Relatório Completo" : "Relatório Resumido") +
            " • " + (modal.format === "pdf" ? "PDF (.pdf)" : "Imagem (.png)") + "</p></div>" +
          '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
        "</div>" +
        '<div class="rp-preview-wrap">' + buildReportSheetHTML(model, {
          includeSaved: model.includeSaved,
          includeDueTable: true
        }) + "</div>" +
        '<div class="modal-card__actions modal-card__actions--spread">' +
          '<button class="btn btn-secondary" type="button" id="rmBackBtn">Voltar</button>' +
          '<button class="btn btn-primary" type="button" id="rmDownloadBtn">' + ICON_DOWNLOAD + " Baixar Relatório</button>" +
        "</div>";
      ctx.openModal(html, { wide: true });
      var back = $("rmBackBtn");
      if (back) back.addEventListener("click", function () { renderExportModal(); });
      bindDownloadButton(model);
    });

    bindDownloadButton(modalModel);
  }

  /** modelOrFn: modelo fixo (preview) ou fábrica (lê o formulário no clique). */
  function bindDownloadButton(modelOrFn) {
    var btn = $("rmDownloadBtn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var model = typeof modelOrFn === "function" ? modelOrFn() : modelOrFn;
      if (modal.format === "png") downloadPNG(model);
      else downloadPDF(model);
      ctx.closeModal();
    });
  }

  /* ========================================================================
     FAIXA INFERIOR — exportação rápida com as opções selecionadas
     ======================================================================== */
  function bindQuickExport() {
    document.querySelectorAll("#reportTypeToggle [data-type]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        exportType = btn.getAttribute("data-type");
        renderTypeToggle();
      });
    });
    var savedCb = $("reportIncludeSaved");
    if (savedCb) savedCb.addEventListener("change", function () {
      includeSaved = savedCb.checked;
    });
    var tableCb = $("reportIncludeTable");
    if (tableCb) tableCb.addEventListener("change", function () {
      includeDueTable = tableCb.checked;
    });
    var png = $("reportQuickPNG");
    if (png) png.addEventListener("click", function () {
      downloadPNG(currentModel({ maskValues: hidden() }));
    });
    var pdf = $("reportQuickPDF");
    if (pdf) pdf.addEventListener("click", function () {
      downloadPDF(currentModel({ maskValues: hidden() }));
    });

    // Cabeçalho: Exportar PNG / Exportar PDF → modal pré-selecionado
    var hpng = $("btnReportExportPNG");
    if (hpng) hpng.addEventListener("click", function () { openExportModal("png"); });
    var hpdf = $("btnReportExportPDF");
    if (hpdf) hpdf.addEventListener("click", function () { openExportModal("pdf"); });
  }

  function renderTypeToggle() {
    document.querySelectorAll("#reportTypeToggle [data-type]").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-type") === exportType);
    });
    var savedCb = $("reportIncludeSaved");
    if (savedCb) savedCb.checked = includeSaved;
    var tableCb = $("reportIncludeTable");
    if (tableCb) tableCb.checked = includeDueTable;
  }

  /* ========================================================================
     RENDER / BIND
     ======================================================================== */
  function render(context) {
    if (context) ctx = context;
    if (!ctx) return;
    renderKPIs();
    renderTypeToggle();
    renderDonut();
    renderBars();
  }

  function bind(getCtxFn) {
    ctx = getCtxFn();

    bindQuickExport();

    // Tooltips dos gráficos
    var donut = $("reportDonut");
    if (donut) {
      donut.addEventListener("mousemove", function (event) {
        var seg = donutHitTest(event);
        var tip = $("reportDonutTip");
        if (seg) {
          showTooltip(tip, event,
            S.escapeHtml(seg.cat.name) + " • " + money(seg.cat.amount) +
            " • " + S.fmtPercent(seg.cat.pct));
        } else {
          hideTooltip(tip);
        }
      });
      donut.addEventListener("mouseleave", function () { hideTooltip($("reportDonutTip")); });
    }

    var bars = $("reportBars");
    if (bars) {
      bars.addEventListener("mousemove", function (event) {
        var m = barsHitTest(event);
        var tip = $("reportBarsTip");
        if (m) {
          showTooltip(tip, event,
            "<strong>" + S.escapeHtml(m.label) + "</strong><br/>" +
            "Receita: " + money(m.revenues) + "<br/>" +
            "Despesa: " + money(m.expenses) + "<br/>" +
            "Saldo: " + money(m.balance));
        } else {
          hideTooltip(tip);
        }
      });
      bars.addEventListener("mouseleave", function () { hideTooltip($("reportBarsTip")); });
    }

    // Mês sincronizado com o mês ativo global
    var monthInput = $("reportMonthInput");
    function openPicker() {
      try {
        if (typeof monthInput.showPicker === "function") monthInput.showPicker();
        else monthInput.click();
      } catch (e) {
        monthInput.click();
      }
    }
    $("reportMonthPicker").addEventListener("click", openPicker);
    monthInput.addEventListener("change", function () {
      if (S.isValidMonthKey(monthInput.value)) ctx.setActiveMonth(monthInput.value);
    });
    $("reportPrevMonth").addEventListener("click", function () {
      ctx.setActiveMonth(S.addMonths(activeKey(), -1));
    });
    $("reportNextMonth").addEventListener("click", function () {
      ctx.setActiveMonth(S.addMonths(activeKey(), 1));
    });

    // Redesenha os gráficos ao redimensionar
    var resizeTimer = null;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        renderDonut();
        renderBars();
      }, 150);
    });
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.uiReports = {
    bind: bind,
    render: render,
    openExportModal: openExportModal
  };
})();
