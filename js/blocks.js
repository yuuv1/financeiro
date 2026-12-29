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
     abaixo — fonte ∝ tamanho do bloco (piso/teto com encaixe na largura e na
     altura útil: nunca corta nem transborda);
   - pisos por bloco (BLOCK_MIN_H/BLOCK_MIN_W): valores baixos mantêm tamanho
     mínimo legível; a altura gasta além do proporcional é redistribuída
     entre os outros blocos da coluna, então cada coluna SEMPRE preenche o
     mosaico até a borda (sem vão embaixo, sem estouro, sem distorção além
     do piso pedido);
   - modo encaixe (opts.height, Etapa 07): a altura da caixa é a medida da
     viewport e o zoom +/− passa a escalar a TIPOGRAFIA (fontZoom), não a
     caixa — assim o mosaico continua preenchendo a viewport inteira;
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
  var BLOCK_MIN_H = 42;        // altura mínima útil por bloco (nome+valor+%
                               // cabem; excedente redistribuído entre os outros)
  var BLOCK_MIN_W = 56;        // largura mínima por bloco (desktop): nome legível
  var HEIGHT_FIT_MAX = 1000;   // teto da altura no modo encaixe na viewport
                               // (sem ele, tela alta → vão morto no fim da caixa)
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

    /* Nº de colunas: até 3 no normal (caixas mais largas, estilo desktop —
       4 colunas deixava os blocos apertados demais no celular) e 2 colunas
       altas no estouro. */
    var nCols = n <= 1 ? 1 : (isOverflow ? 2 : Math.min(3, n));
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
    var minW = Math.min(netW / nCols, (isOverflow ? 72 : 88) * zoom);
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
    var rowH = isOverflow ? 56 : 92;
    var masterH = Math.round(clamp(maxRows * rowH * zoom, 140, 460));

    /* Alturas ∝ valor dentro da coluna, com piso de legibilidade (nome + valor
       sempre visíveis, como nas referências) renormalizado para preencher a caixa. */
    var minH = Math.round((isOverflow ? 52 : 60) * zoom);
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
      freeRect = { x: 0, y: masterH + 12, w: W, h: Math.round(118 * zoom) };
      masterHeight = freeRect.y + freeRect.h;
    } else {
      zoneH = Math.round(104 * zoom);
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
  function buildColumns(items, regionW, totalExp, masterH, minH) {
    var cols = [];
    if (!items.length || totalExp <= 0) return cols;
    var scale = regionW / totalExp;
    var minTarget = Math.max(MIN_COL_TARGET, regionW * MIN_COL_RATIO);
    var nMax = Math.max(2, Math.floor(masterH / (minH + GAP)));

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
       ou proporcional à largura (comportamento original). No encaixe a caixa é
       FIXA — o zoom não pode encolher o mosaico (deixava vão morto no pé);
       lá ele escala a tipografia via fontZoom. */
    var fitH = Math.round(Math.max(0, opts.height || 0));
    var fitMode = fitH > 0;
    var fontZoom = fitMode ? zoom : 1;
    var minH = Math.max(20, Math.round(BLOCK_MIN_H * fontZoom));
    var minW = Math.max(36, Math.round(BLOCK_MIN_W * fontZoom));
    var masterH = fitMode
      ? Math.round(clamp(fitH, 120, HEIGHT_FIT_MAX))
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

    var cols = buildColumns(items, usedW, totalExp, masterH, minH);
    var rects = {};
    var xEnd = 0;
    if (cols.length) {
      var gapsW = (cols.length - 1) * GAP;
      var netW = Math.max(1, usedW - gapsW);
      /* Alturas: ∝ valor dentro da coluna, com piso por bloco (minH) e
         REDISTRIBUIÇÃO do excedente — a soma das alturas + gaps fecha exato
         em masterH (sem vão no pé, sem estouro); entre os blocos acima do
         piso a proporcionalidade continua exata. */
      var x = 0;
      var yMax = 0;
      cols.forEach(function (col) {
        var k = col.items.length;
        var w = Math.max(minW, (col.total / totalExp) * netW);
        var gapsH = (k - 1) * GAP;
        var colNetH = Math.max(minH, masterH - gapsH);
        var hs = col.items.map(function (it) {
          return (it.amount / col.total) * colNetH;
        });
        var lockedH = 0, freeAmt = 0;
        for (var i = 0; i < k; i++) {
          if (hs[i] < minH) lockedH += minH;
          else freeAmt += col.items[i].amount;
        }
        if (lockedH > 0 && freeAmt > 0) {
          var freeH = Math.max(0, colNetH - lockedH);
          for (i = 0; i < k; i++) {
            hs[i] = hs[i] < minH ? minH : (col.items[i].amount / freeAmt) * freeH;
          }
        } else if (lockedH > 0) {
          /* Tudo abaixo do piso (coluna rasa): master cresce o necessário. */
          for (i = 0; i < k; i++) hs[i] = minH;
          var need = k * minH + (k - 1) * GAP;
          if (need > masterH) masterH = need;
        }
        var y = 0;
        for (i = 0; i < k; i++) {
          rects[col.items[i].id] = { x: x, y: y, w: w, h: hs[i] };
          y += hs[i] + GAP;
        }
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
      zoom: zoom,
      fontZoom: fontZoom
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
      html += '<div class="overflow-zone-h__label" style="top:' +
        Math.round(res.zoneTop + res.zoneH - 56) + 'px;">' +
        '<span class="overflow-zone-h__title">ESTOURO</span>' +
        '<span class="overflow-zone-h__amount">+' + esc(moneyShort(res.overflowAmount)) +
        (res.revenue > 0 ? "<em>(+" + fmtPct(res.pctUsed - 100) + ")</em>" : "") +
        "</span></div>";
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
      /* Fonte ∝ área do bloco (mesmo comportamento do desktop) com encaixe
         na largura útil: nunca corta o número nem o nome. Bases maiores no
         mobile (15/12) — o saldo e as caixas são a info principal no celular. */
      var avail = bw - (tier ? 15 : 19);
      var s = Math.sqrt((r.w * r.h) / 13200);
      s = Math.max(0.85, Math.min(1.5, s));
      var fsVal = tier ? 12.5 * s : 15 * s;
      var fsName = tier ? 10.5 * s : 12 * s;
      var fs = Math.max(10, Math.min(fsVal, avail / Math.max(1, valueText.length * 0.68)));
      fsName = Math.min(fsName, Math.max(9.5, avail / Math.max(1, String(item.name).length * 0.56)));
      var fit = "--block-fs:" + fs.toFixed(1) + "px;";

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
      html += '<span class="block__name" style="font-size:' + fsName.toFixed(1) + 'px">' + esc(item.name) + "</span>";
      if (showValue) html += '<span class="block__value">' + esc(valueText) + "</span>";
      if (showPct) html += '<span class="block__pct">' + pct + "</span>";
      html += "</span></button>";
    });

    if (res.freeRect) {
      var freeAmount = res.revenue - res.totalExpenses;
      var freePct = res.revenue > 0 ? fmtPct((freeAmount / res.revenue) * 100) : "0%";
      /* Destaque de 2 linhas: a sobra é a informação principal no celular. */
      html += '<div class="free-block-h" style="top:' + Math.round(res.freeRect.y) +
        "px;height:" + Math.round(res.freeRect.h) + 'px;">' +
        '<span class="free-block-h__label">SALDO LIVRE</span>' +
        '<span class="free-block-h__amount">' + esc(moneyShort(freeAmount)) +
        "<em>(" + freePct + ")</em></span></div>";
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

      /* Fonte ∝ tamanho do bloco: escala pela ÁREA (ref. 220×110 ≈ fonte base
         13.5/11/10, mesma tipografia de antes nos blocos médios), com piso/
         teto; depois encaixa na largura útil e na altura útil, escondendo %
         e nome só quando o bloco é minúsculo (nada cortado nem transborda). */
      var innerW = Math.max(12, r.w - 18);
      var innerH = Math.max(12, r.h - 12);
      var s = Math.sqrt((r.w * r.h) / 24200);
      s = Math.max(0.55, Math.min(2.4, s)) * (res.fontZoom || 1);
      var nameText = String(item.name);
      var valText = moneyShort(item.amount);
      var nameFs = clamp(11 * s, 8, 17);
      var valFs = clamp(13.5 * s, 9, 34);
      var pctFs = clamp(10 * s, 8, 14);
      nameFs = Math.min(nameFs, Math.max(8, innerW / Math.max(1, nameText.length * 0.56)));
      valFs = Math.min(valFs, Math.max(9, innerW / Math.max(1, valText.length * 0.62)));
      pctFs = Math.min(pctFs, Math.max(8, innerW / Math.max(1, pct.length * 0.55)));
      function stackH(withName, withPct) {
        var total = valFs * 1.2 + 4;
        if (withName) total += nameFs * 1.15;
        if (withPct) total += pctFs * 1.1;
        return total;
      }
      var showName = true, showPct = true;
      if (stackH(true, true) > innerH) {
        var fsF = innerH / stackH(true, true);
        valFs = Math.max(9, valFs * fsF);
        nameFs = Math.max(8, nameFs * fsF);
        pctFs = Math.max(8, pctFs * fsF);
      }
      if (stackH(true, true) > innerH) showPct = false;
      if (stackH(true, false) > innerH) {
        var fsF2 = innerH / stackH(true, false);
        valFs = Math.max(9, valFs * fsF2);
        nameFs = Math.max(8, nameFs * fsF2);
      }
      if (stackH(true, false) > innerH) showName = false;

      html += '<button type="button" class="block' +
        (selected ? " is-selected" : "") + (dimmed ? " is-dimmed" : "") +
        (res.isOverflow ? " block--over" : "") + tier +
        '" data-block-id="' + item.id + '" title="' + esc(title) +
        '" style="left:' + Math.round(r.x) + "px;top:" + Math.round(r.y) +
        "px;width:" + Math.max(4, Math.round(r.w)) + "px;height:" +
        Math.max(8, Math.round(r.h)) + "px;background:" + bg + ';">';
      if (showName) {
        html += '<span class="block__name" style="font-size:' + nameFs.toFixed(1) + 'px">' + esc(item.name) + "</span>";
      }
      html += '<span class="block__value" style="font-size:' + valFs.toFixed(1) + 'px">' + esc(valText) + "</span>";
      if (showPct) {
        html += '<span class="block__pct" style="font-size:' + pctFs.toFixed(1) + 'px">' + pct + "</span>";
      }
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
