/* ============================================================================
   CASHFLOW — MOTOR DE BLOCOS PROPORCIONAIS (js/blocks.js)
   ----------------------------------------------------------------------------
   Desktop (referência: ref-inicio-preenchido / ref-inicio-estourado):
   mosaico em colunas — "2 fileiras + sub-blocos":
   - container fixo: cofre "RECEITA" à esquerda; à direita o retângulo com
     "CAPACIDADE TOTAL DE RECEITA: R$ X (100%)" no topo;
   - despesas ordenadas maior → menor (desempate alfabético), empilhadas em
     colunas: 2 blocos por coluna nos valores maiores (duas fileiras) e mais
     sub-blocos por coluna conforme os valores diminuem, preenchendo da
     esquerda para a direita — largura da coluna e altura do bloco
     proporcionais ao valor (área ∝ valor), gap 5px, cantos arredondados;
   - cada bloco: nome em cima, valor em R$ em negrito no meio, % da receita
     abaixo; blocos pequenos reduzem a fonte / modo compacto (nunca estouram);
   - estado normal: cor sólida da categoria + zona livre à direita com
     "SALDO LIVRE / DISPONÍVEL:" (borda tracejada) — a sobra tem piso de
     largura (FREE_MIN_W) para o texto ficar sempre legível;
   - estouro (>100%): blocos em tons de carmesim/bordô, linha tracejada no
     limite de 100% ("LIMITE 100% DA RECEITA") e zona hachurada à direita do
     limite com "ESTOURO DO ORÇAMENTO: +R$ X (XX,X% ACIMA DO LIMITE)";
   - rodo pé do container (index.html/css): zoom +/− à esquerda e
     "Buscar despesa" + "+ Adicionar" à direita.
   Mobile (Etapa 06): layoutMobile/renderMobileHTML inalterados.
   Layout é função pura (testável sem DOM); a renderização gera HTML.
   ============================================================================ */
(function () {
  "use strict";

  var CRIMSONS = ["#991B1B", "#B91C1C", "#DC2626", "#7F1D1D", "#BE123C", "#9F1239"];
  var GAP = 5;                 // respiro uniforme entre blocos (4–6px)
  var MIN_COL_TARGET = 60;     // alvo mínimo de largura de coluna (px, escala 1.0)
  var MIN_COL_RATIO = 0.14;    // idem como fração da região dos blocos
  var BLOCK_MIN_H = 28;        // altura mínima útil por bloco (piso flexível)
  var BLOCK_MIN_W = 56;        // largura mínima por bloco (desktop): nome legível
  var HEIGHT_FIT_MAX = 620;    // teto da altura no modo encaixe na viewport
  var HEIGHT_RATIO = 2.35;     // altura do mosaico = largura / 2.35 (desktop amplo)
  var HEIGHT_MIN = 240;
  var HEIGHT_MAX = 430;
  var ZONE_MIN_W = 168;        // zona de estouro: largura mínima para o texto
  var ZONE_MAX_RATIO = 0.42;
  var FREE_MIN_W = 174;        // zona livre (sobra): largura mínima p/ o texto
                               // (rótulo "SALDO LIVRE / DISPONÍVEL:" ≈ 155px em
                               // Inter Bold 10.5px + padding 12px + folga)

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  /**
   * Rampa contínua de carmesim para o mobile no estouro: o maior bloco fica
   * bordô escuro e os menores ganham vermelhos cada vez mais vivos
   * (ref-mobile-estourado.png). Só o renderMobileHTML usa esta rampa — o
   * desktop continua com a paleta CRIMSONS fixa.
   */
  function crimsonRamp(i, n) {
    var from = [122, 24, 24];
    var to = [230, 57, 45];
    var t = n > 1 ? i / (n - 1) : 0;
    var r = Math.round(from[0] + (to[0] - from[0]) * t);
    var g = Math.round(from[1] + (to[1] - from[1]) * t);
    var b = Math.round(from[2] + (to[2] - from[2]) * t);
    return "rgb(" + r + "," + g + "," + b + ")";
  }

  /* ------------------------------------------------- Layout mobile (Etapa 06) */
  /**
   * Mobile (ref-mobile-inicio.png / ref-mobile-estourado.png): mosaico de
   * colunas proporcionais — largura da coluna ∝ soma da coluna e altura do
   * bloco ∝ valor dentro da coluna (área ∝ valor), em caixa baixa:
   * - estado normal: até 4 colunas (no máximo 2 blocos por coluna), o maior
   *   bloco vira coluna alta à esquerda e abaixo a faixa tracejada de largura
   *   total "SALDO LIVRE: R$ X (Y%)";
   * - estado estourado: 2 colunas altas em rampa de carmesim (com bolinha da
   *   cor original da categoria), linha tracejada "LIMITE 100% DA RECEITA" na
   *   base do mosaico e caixa hachurada "ESTOURO: +R$ X (+Y%)" abaixo.
   * opts: igual a layout(), mais mobile: true.
   */
  function layoutMobile(opts) {
    var zoom = clamp(opts.zoom || 1, 0.7, 1.6);
    var revenue = opts.revenue || 0;

    var items = sortItems(opts.expenses);
    var totalExp = items.reduce(function (s, e) { return s + e.amount; }, 0);
    var isOverflow = totalExp > revenue && totalExp > 0;
    var W = Math.max(240, opts.width || 320);
    var n = items.length;

    /* Nº de colunas: 4 no normal (o maior vira a 1ª coluna inteira),
       2 colunas altas no estouro — como nas referências. */
    var nCols = n <= 1 ? 1 : (isOverflow ? 2 : Math.min(4, n));
    nCols = Math.min(nCols, n);
    var maxPerCol = Math.max(1, Math.ceil(n / nCols));

    var cols = [], sums = [];
    for (var i = 0; i < nCols; i++) { cols.push([]); sums.push(0); }

    function pushBalanced(it) {
      var best = -1;
      for (var c = 0; c < nCols; c++) {
        if (cols[c].length >= maxPerCol) continue;
        if (best === -1 || sums[c] < sums[best] - 1e-9) best = c;
      }
      if (best === -1) best = nCols - 1;
      cols[best].push(it);
      sums[best] += it.amount;
    }

    if (isOverflow || n <= nCols) {
      /* Estouro: colunas altas equilibradas por soma. Poucos itens: um por coluna. */
      items.forEach(pushBalanced);
    } else {
      /* Normal: o maior ocupa a primeira coluna do topo à base e os demais
         preenchem as colunas seguintes em ordem de leitura (refs). */
      cols[0].push(items[0]);
      sums[0] = items[0].amount;
      var rest = nCols - 1;
      items.slice(1).forEach(function (it, k) {
        var c = 1 + (k % rest);
        cols[c].push(it);
        sums[c] += it.amount;
      });
    }

    /* Larguras ∝ soma da coluna, com piso de leitura e renormalização. */
    var gapsW = (nCols - 1) * GAP;
    var netW = Math.max(1, W - gapsW);
    var colTot = sums.reduce(function (s, v) { return s + v; }, 0);
    var minW = Math.min(netW / nCols, (isOverflow ? 62 : 66) * zoom);
    var widths = cols.map(function (col, ci) {
      var w = colTot > 0 ? (sums[ci] / colTot) * netW : netW / nCols;
      return Math.max(minW, w);
    });
    var wSum = widths.reduce(function (s, v) { return s + v; }, 0);
    if (wSum > netW) {
      /* Estreitou demais? Tira o excesso só das colunas acima do piso. */
      var flex = widths.map(function (w) { return Math.max(0, w - minW); });
      var flexSum = flex.reduce(function (s, v) { return s + v; }, 0);
      var deficit = wSum - netW;
      widths = widths.map(function (w, ci) {
        return flexSum > 0 ? Math.max(minW, w - (deficit * flex[ci]) / flexSum) : netW / nCols;
      });
    }

    /* Altura do mosaico: nº de fileiras da coluna mais cheia. */
    var maxRows = 1;
    cols.forEach(function (col) { if (col.length > maxRows) maxRows = col.length; });
    var rowH = isOverflow ? 50 : 74;
    var masterH = Math.round(clamp(maxRows * rowH * zoom, 120, 360));

    /* Alturas ∝ valor dentro da coluna, com piso de legibilidade (nome + valor
       sempre visíveis, como nas referências) renormalizado para preencher a caixa. */
    var minH = Math.round((isOverflow ? 42 : 48) * zoom);
    /* masterH cresce o necessário para nenhum bloco ficar abaixo do piso. */
    cols.forEach(function (col) {
      var need = col.length * minH + (col.length - 1) * GAP;
      if (need > masterH) masterH = need;
    });
    var rects = {};
    var x = 0;
    cols.forEach(function (col, ci) {
      var w = widths[ci];
      var gapsH = (col.length - 1) * GAP;
      var colSum = sums[ci] || 1;
      var extra = Math.max(0, masterH - gapsH - col.length * minH);
      /* Normal: fileiras de altura igual e coluna de um só item ocupa tudo.
         Estouro: altura ∝ valor dentro da coluna (rampa das refs). */
      var evenH = !isOverflow ? (masterH - gapsH) / col.length : 0;
      var y = 0;
      col.forEach(function (item) {
        var h = isOverflow ? minH + (item.amount / colSum) * extra : evenH;
        rects[item.id] = { x: x, y: y, w: w, h: h };
        y += h + GAP;
      });
      x += w + GAP;
    });

    var freeRect = null;
    var limitY = masterH + 16;
    var zoneTop = limitY + 12;
    var zoneH = 0;
    var masterHeight = masterH;

    if (!isOverflow) {
      freeRect = { x: 0, y: masterH + 12, w: W, h: Math.round(92 * zoom) };
      masterHeight = freeRect.y + freeRect.h;
    } else {
      zoneH = Math.round(78 * zoom);
      masterHeight = zoneTop + zoneH;
    }

    return {
      items: items,
      rects: rects,
      cols: cols.map(function (col, ci) { return { items: col, total: sums[ci], width: widths[ci] }; }),
      totalExpenses: totalExp,
      revenue: revenue,
      isOverflow: isOverflow,
      overflowAmount: isOverflow ? totalExp - revenue : 0,
      pctUsed: revenue > 0 ? (totalExp / revenue) * 100 : (totalExp > 0 ? 100 : 0),
      masterWidth: W,
      masterHeight: masterHeight,
      mosaicHeight: masterH,
      capacityX: W,
      usedWidth: W,
      wrapLimit: W,
      freeRect: freeRect,
      overflowRect: null,
      zoom: zoom,
      mobile: true,
      limitY: limitY,
      zoneTop: zoneTop,
      zoneH: zoneH
    };
  }

  /* ------------------------------------------------------ Utilidades (desktop) */
  function sortItems(expenses) {
    return (expenses || [])
      .filter(function (e) { return e && e.amount > 0; })
      .slice()
      .sort(function (a, b) {
        if (b.amount !== a.amount) return b.amount - a.amount;
        return String(a.name).localeCompare(String(b.name), "pt-BR");
      });
  }

  /**
   * Agrupa os itens (ordenados desc) em colunas: começa com 2 por coluna
   * (as "duas fileiras") e aumenta para 3, 4... enquanto a coluna ficar
   * estreita demais — assim os valores pequenos se agrupam à direita em
   * sub-blocos menores. Cauda unitária é absorvida pela coluna anterior.
   */
  function buildColumns(items, regionW, totalExp, masterH) {
    var cols = [];
    if (!items.length || totalExp <= 0) return cols;
    var scale = regionW / totalExp;
    var minTarget = Math.max(MIN_COL_TARGET, regionW * MIN_COL_RATIO);
    var nMax = Math.max(2, Math.floor(masterH / (BLOCK_MIN_H + GAP)));

    var i = 0;
    while (i < items.length) {
      var remaining = items.length - i;
      var take = Math.min(2, remaining);
      var colTotal = 0;
      for (;;) {
        colTotal = 0;
        for (var k = i; k < i + take; k++) colTotal += items[k].amount;
        if (colTotal * scale >= minTarget || take >= remaining || take >= nMax) break;
        take++;
      }
      cols.push({ items: items.slice(i, i + take), total: colTotal });
      i += take;
    }
    if (cols.length >= 2 && cols[cols.length - 1].items.length === 1) {
      var prev = cols[cols.length - 2];
      var last = cols.pop();
      prev.items = prev.items.concat(last.items);
      prev.total += last.total;
    }
    return cols;
  }

  /* ------------------------------------------------------------ Layout geral */
  /**
   * opts: { expenses:[{id,name,amount,color,categoryId,categoryName,statusLabel}],
   *         revenue, width (px do container), zoom, mobile }
   * Área de cada bloco é exatamente proporcional ao valor
   * (largura da coluna ∝ soma da coluna; altura ∝ valor dentro da coluna).
   */
  function layout(opts) {
    if (opts && opts.mobile) return layoutMobile(opts);
    var zoom = opts.zoom || 1;
    var revenue = opts.revenue || 0;
    var items = sortItems(opts.expenses);
    var totalExp = items.reduce(function (s, e) { return s + e.amount; }, 0);
    var isOverflow = totalExp > revenue && totalExp > 0;

    var W = Math.max(280, opts.width || 680);
    /* Altura: modo encaixe (opts.height = espaço medido da viewport, Etapa 07)
       ou proporcional à largura (comportamento original). */
    var fitH = Math.round(Math.max(0, opts.height || 0));
    var masterH = fitH > 0
      ? Math.round(clamp(fitH, 120, HEIGHT_FIT_MAX) * zoom)
      : Math.round(clamp(W / HEIGHT_RATIO, HEIGHT_MIN, HEIGHT_MAX) * zoom);
    var masterW = W;

    // Geometria horizontal: região dos blocos + zona livre (normal) ou zona de
    // estouro (direita do limite tracejado de 100%).
    var capacityX, usedW, freeW = 0, zoneW = 0;
    if (!isOverflow) {
      capacityX = W;
      usedW = revenue > 0 ? Math.round(W * (totalExp / revenue)) : 0;
      freeW = W - usedW;
      /* Piso de leitura da sobra: mesmo com ~98% da receita alocada, a caixa
         "SALDO LIVRE / DISPONÍVEL" mantém largura mínima e o texto continua
         visível — os blocos encolhem proporcionalmente para abrir o espaço.
         Em containers estreitos o piso cede até metade da caixa. */
      var freeMin = Math.round(Math.min(FREE_MIN_W, W * 0.5));
      if (freeW < freeMin) { freeW = freeMin; usedW = W - freeW; }
    } else if (revenue > 0) {
      var ideal = W * (totalExp / revenue - 1);
      zoneW = Math.round(clamp(ideal, Math.min(ZONE_MIN_W, W * ZONE_MAX_RATIO), W * ZONE_MAX_RATIO));
      capacityX = W - zoneW;
      usedW = capacityX;
    } else {
      zoneW = Math.round(W * ZONE_MAX_RATIO);
      capacityX = W - zoneW;
      usedW = capacityX;
    }

    var cols = buildColumns(items, usedW, totalExp, masterH);
    var rects = {};
    var xEnd = 0;
    if (cols.length) {
      var gapsW = (cols.length - 1) * GAP;
      var netW = Math.max(1, usedW - gapsW);
      /* Pisos por bloco: nenhum fica menor que BLOCK_MIN_W × BLOCK_MIN_H —
         nome/valor sempre legíveis (colunas largas empurram a zona livre e,
         se necessário, o master cresce e a viewport rola). */
      var x = 0;
      var yMax = 0;
      cols.forEach(function (col) {
        var w = Math.max(BLOCK_MIN_W, (col.total / totalExp) * netW);
        var gapsH = (col.items.length - 1) * GAP;
        var colNetH = Math.max(BLOCK_MIN_H, masterH - gapsH);
        var y = 0;
        col.items.forEach(function (item) {
          var h = Math.max(BLOCK_MIN_H, (item.amount / col.total) * colNetH);
          rects[item.id] = { x: x, y: y, w: w, h: h };
          y += h + GAP;
        });
        yMax = Math.max(yMax, y - GAP);
        x += w + GAP;
      });
      if (yMax > masterH) masterH = yMax;      // master cresce p/ não cortar bloco
      xEnd = Math.max(0, x - GAP);
      if (xEnd > masterW) masterW = xEnd;      // rolagem horizontal se precisar
    }

    var freeRect = null;
    if (!isOverflow && freeW > GAP + 4) {
      var fx = usedW + 2;
      var fw2 = freeW - 2; // 2px de folga dos blocos
      if (xEnd > usedW) {                      // colunas alargadas invadem a zona livre
        fx = xEnd + 2;
        fw2 = W - fx;
        if (fw2 < 40) { fw2 = 0; }
      }
      if (fw2 > 0) freeRect = { x: fx, y: 0, w: fw2, h: masterH };
    }
    var overflowRect = isOverflow && zoneW > 0
      ? { x: capacityX, y: 0, w: zoneW, h: masterH }
      : null;

    return {
      items: items,
      rects: rects,
      cols: cols,
      totalExpenses: totalExp,
      revenue: revenue,
      isOverflow: isOverflow,
      overflowAmount: isOverflow ? totalExp - revenue : 0,
      pctUsed: revenue > 0 ? (totalExp / revenue) * 100 : (totalExp > 0 ? 100 : 0),
      masterWidth: masterW,
      masterHeight: masterH,
      capacityX: capacityX,
      usedWidth: usedW,
      freeRect: freeRect,
      overflowRect: overflowRect,
      zoom: zoom
    };
  }

  /* ------------------------------------------------------------- Renderização */
  /**
   * HTML do modo mobile (ref-mobile-inicio.png / ref-mobile-estourado.png):
   * mosaico absoluto + linha do limite 100% + zona hachurada de estouro ou
   * faixa tracejada de saldo livre (largura total, abaixo do mosaico).
   */
  function renderMobileHTML(opts) {
    var res = opts.result;
    var moneyRaw = opts.moneyShort;
    /* refs: sinais colados no valor ("-R$ 1.450") — só na renderização mobile */
    function moneyShort(v) { return String(moneyRaw(v)).replace("- R$ ", "-R$ "); }
    var money = opts.money;
    var fmtPct = opts.fmtPct;

    function esc(v) {
      return String(v == null ? "" : v)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;");
    }

    var html = '<div class="blocks-viewport"><div class="blocks-master" style="width:' +
      Math.round(res.masterWidth) + "px;height:" + Math.round(res.masterHeight) + 'px;">';

    if (res.isOverflow) {
      html += '<div class="overflow-zone-h" style="top:' + Math.round(res.zoneTop) +
        "px;height:" + Math.round(res.zoneH) + 'px;"></div>';
      html += '<div class="limit-line-h" style="top:' + Math.round(res.limitY) + 'px;"></div>';
      html += '<span class="limit-label-h" style="top:' + Math.round(res.limitY) + 'px;">' +
        "LIMITE 100% DA RECEITA</span>";
      html += '<span class="overflow-zone-h__label" style="top:' +
        Math.round(res.zoneTop + res.zoneH - 34) + 'px;">ESTOURO: +' +
        esc(moneyShort(res.overflowAmount)) +
        (res.revenue > 0 ? " (+" + fmtPct(res.pctUsed - 100) + ")" : "") + "</span>";
    }

    res.items.forEach(function (item, index) {
      var r = res.rects[item.id];
      if (!r) return;
      var bg = res.isOverflow ? crimsonRamp(index, res.items.length) : item.color;
      var pct = res.revenue > 0 ? fmtPct((item.amount / res.revenue) * 100) : "—";
      var title = item.name + " — " + money(item.amount) + " (" + pct + " da receita)";
      var showValue = r.w >= 52 && r.h >= 40;
      var showPct = !res.isOverflow && r.w >= 62 && r.h >= 62;
      var tier = (r.w < 74 || r.h < 58) ? " block--tight" : "";
      var bw = Math.max(10, Math.round(r.w - GAP));
      var bh = Math.max(10, Math.round(r.h - GAP));
      var valueText = moneyShort(item.amount);
      /* Fonte do valor ajustada à largura útil: nunca corta o número (refs). */
      var avail = bw - (tier ? 15 : 19);
      var fsBase = tier ? 11.5 : 13;
      var fs = Math.max(8.5, Math.min(fsBase, avail / Math.max(1, valueText.length * 0.68)));
      var fit = Math.abs(fs - fsBase) > 0.2 ? "--block-fs:" + fs.toFixed(1) + "px;" : "";

      html += '<button type="button" class="block' + (res.isOverflow ? " block--over" : "") +
        (showValue ? "" : " block--micro") +
        tier +
        '" data-block-id="' + item.id + '" title="' + esc(title) +
        '" style="left:' + Math.round(r.x + 1.5) + "px;top:" + Math.round(r.y + 1.5) +
        "px;width:" + bw + "px;height:" + bh + "px;" + fit + "background:" + bg + ';">' +
        '<span class="block__inner">';

      /* Bolinha da cor original: o CSS so mostra no estado estourado (refs). */
      html += '<span class="block__cat-dot" style="background:' + item.color + '" title="' +
        esc(item.categoryName || "") + '"></span>';
      html += '<span class="block__name">' + esc(item.name) + "</span>";
      if (showValue) html += '<span class="block__value">' + esc(valueText) + "</span>";
      if (showPct) html += '<span class="block__pct">' + pct + "</span>";
      html += "</span></button>";
    });

    if (res.freeRect) {
      var freeAmount = res.revenue - res.totalExpenses;
      var freePct = res.revenue > 0 ? fmtPct((freeAmount / res.revenue) * 100) : "0%";
      html += '<div class="free-block-h" style="top:' + Math.round(res.freeRect.y) +
        "px;height:" + Math.round(res.freeRect.h) + 'px;">SALDO LIVRE: ' +
        esc(moneyShort(freeAmount)) + " (" + freePct + ")</div>";
    }

    html += "</div></div>";
    return html;
  }

  /** Percentual com 1 casa decimal sempre ("35,0%", "14,5%") — nunca NaN%. */
  function pct1(v) {
    var n = isFinite(v) ? v : 0;
    return String(n.toFixed(1)).replace(".", ",") + "%";
  }

  /**
   * opts: { result (layout), moneyShort(v), money(v), fmtPct(v),
   *         selectedId, filterCategoryId (undefined = sem filtro), query }
   */
  function renderHTML(opts) {
    var res = opts.result;
    if (res && res.mobile) return renderMobileHTML(opts);
    var money = opts.money;
    var moneyShort = opts.moneyShort;
    var fmtPct = opts.fmtPct;
    var filter = opts.filterCategoryId; // undefined=tudo | null=Sem categoria | id
    var hasFilter = typeof filter !== "undefined";
    var query = String(opts.query || "").toLowerCase();

    function esc(v) {
      return String(v == null ? "" : v)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    var html = '<div class="blocks-box"><div class="blocks-viewport"><div class="blocks-master" style="width:' +
      Math.round(res.masterWidth) + "px;height:" + Math.round(res.masterHeight) + 'px;">';

    /* Zona de estouro (direita do limite tracejado) */
    if (res.isOverflow && res.overflowRect) {
      html += '<div class="overflow-zone" style="left:' + Math.round(res.overflowRect.x) +
        "px;width:" + Math.round(res.overflowRect.w) + 'px;">';
      html += '<span class="overflow-zone__title">ESTOURO DO ORÇAMENTO:</span>';
      html += '<span class="overflow-zone__amount">+' + esc(money(res.overflowAmount)) + "</span>";
      if (res.revenue > 0) {
        html += '<span class="overflow-zone__sub">(' +
          pct1((res.overflowAmount / res.revenue) * 100) + " ACIMA DO LIMITE)</span>";
      }
      html += "</div>";
      html += '<div class="limit-line" style="left:' + Math.round(res.capacityX) + 'px;"></div>';
      html += '<span class="limit-label" style="left:' + Math.round(res.capacityX) + 'px;">' +
        "LIMITE 100% DA RECEITA" +
        (res.revenue > 0 ? " (" + esc(money(res.revenue)) + ")" : "") + "</span>";
    }

    /* Blocos proporcionais (maior → menor, esquerda → direita) */
    res.items.forEach(function (item, index) {
      var r = res.rects[item.id];
      if (!r) return;
      var bg = res.isOverflow ? CRIMSONS[index % CRIMSONS.length] : item.color;
      var dimmed = (hasFilter && item.categoryId !== filter) ||
        (query.length > 0 && String(item.name).toLowerCase().indexOf(query) < 0);
      var selected = opts.selectedId === item.id;
      var pct = res.revenue > 0 ? fmtPct((item.amount / res.revenue) * 100) : "—";
      var title = item.name + " — " + money(item.amount) + " (" + pct + " da receita)";

      var tier = "";
      if (r.w < 36 || r.h < 24) tier = " block--xxs";
      else if (r.w < 58 || r.h < 36) tier = " block--xs";
      else if (r.w < 92 || r.h < 54) tier = " block--sm";

      html += '<button type="button" class="block' +
        (selected ? " is-selected" : "") + (dimmed ? " is-dimmed" : "") +
        (res.isOverflow ? " block--over" : "") + tier +
        '" data-block-id="' + item.id + '" title="' + esc(title) +
        '" style="left:' + Math.round(r.x) + "px;top:" + Math.round(r.y) +
        "px;width:" + Math.max(4, Math.round(r.w)) + "px;height:" +
        Math.max(8, Math.round(r.h)) + "px;background:" + bg + ';">';

      /* Fonte ajustada à largura útil do bloco (como no mobile): nome e valor
         nunca cortados mesmo em blocos pequenos. */
      var availW = Math.max(12, r.w - 18);
      var valText = moneyShort(item.amount);
      var valFs = 13.5, nameFs = 11;
      if (tier === " block--sm") { valFs = 11.5; nameFs = 9.5; }
      else if (tier === " block--xs") { valFs = 10.5; nameFs = 8.5; }
      else if (tier === " block--xxs") { valFs = 9; nameFs = 8.5; }
      var valFit = availW / Math.max(1, valText.length * 0.62);
      if (valFit < valFs) valFs = Math.max(8, valFit);
      var nameFit = availW / Math.max(1, String(item.name).length * 0.56);
      if (nameFit < nameFs) nameFs = Math.max(8, nameFit);
      html += '<span class="block__name" style="font-size:' + nameFs.toFixed(1) + 'px">' + esc(item.name) + "</span>";
      html += '<span class="block__value" style="font-size:' + valFs.toFixed(1) + 'px">' + esc(valText) + "</span>";
      html += '<span class="block__pct">' + pct + "</span>";
      html += "</button>";
    });

    /* Zona livre (estado normal): texto centralizado em 3 linhas */
    if (res.freeRect) {
      var freeAmount = res.revenue - res.totalExpenses;
      var fw = res.freeRect.w;
      var freeInner = "";
      if (fw >= 168) {
        freeInner = '<span class="free-block__label">SALDO LIVRE / DISPONÍVEL:</span>' +
          '<span class="free-block__amount">' + esc(money(freeAmount)) + "</span>" +
          '<span class="free-block__pct">(' +
          (res.revenue > 0 ? pct1((freeAmount / res.revenue) * 100) : "0,0%") + ")</span>";
      } else if (fw >= 86) {
        freeInner = '<span class="free-block__label">SALDO LIVRE</span>' +
          '<span class="free-block__amount">' + esc(moneyShort(freeAmount)) + "</span>";
      } else {
        freeInner = '<span class="free-block__label">LIVRE</span>' +
          '<span class="free-block__amount">' + esc(moneyShort(freeAmount)) + "</span>";
      }
      html += '<div class="free-block" style="left:' + Math.round(res.freeRect.x) +
        "px;top:0;width:" + Math.max(10, Math.round(fw)) + "px;height:" +
        Math.round(res.masterHeight) + 'px;">' + freeInner + "</div>";
    }

    html += "</div></div></div>";
    return html;
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.blocks = {
    CRIMSONS: CRIMSONS,
    GAP: GAP,
    layout: layout,
    renderHTML: renderHTML
  };
})();
