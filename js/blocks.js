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
     "SALDO LIVRE / DISPONÍVEL:" (borda tracejada);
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
  var HEIGHT_RATIO = 2.35;     // altura do mosaico = largura / 2.35 (desktop amplo)
  var HEIGHT_MIN = 240;
  var HEIGHT_MAX = 430;
  var ZONE_MIN_W = 168;        // zona de estouro: largura mínima para o texto
  var ZONE_MAX_RATIO = 0.42;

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
   * Grade fluida de 2 a 4 colunas proporcionais (bloco mínimo legível ~76px),
   * uma linha = 100% da receita. No estouro, o excesso transborda para BAIXO,
   * dentro de zona hachurada, com linha horizontal tracejada
   * "LIMITE 100% DA RECEITA" (ref-mobile-estourado.png).
   * opts: igual a layout(), mais mobile: true.
   */
  function layoutMobile(opts) {
    var zoom = opts.zoom || 1;
    var revenue = opts.revenue || 0;

    var items = (opts.expenses || [])
      .filter(function (e) { return e.amount > 0; })
      .slice()
      .sort(function (a, b) {
        if (b.amount !== a.amount) return b.amount - a.amount;
        return String(a.name).localeCompare(b.name, "pt-BR");
      });
    var totalExp = items.reduce(function (s, e) { return s + e.amount; }, 0);
    var isOverflow = totalExp > revenue && totalExp > 0;

    var W = Math.max(260, opts.width || 340);        // 1 linha = 100% da receita
    var minW = Math.max(56, Math.min(W / 2, Math.max(76 * zoom, W / 4.2)));
    var rowHBase = 88 * zoom;
    var minH = 76 * zoom;
    var maxAmt = items.length ? items[0].amount : 1;

    var sized = items.map(function (item) {
      var idealW = revenue > 0
        ? (item.amount / revenue) * W
        : (item.amount / Math.max(1, totalExp)) * W;
      var w = Math.max(minW, idealW);
      var h = Math.max(minH, rowHBase * clamp(Math.sqrt(item.amount / maxAmt), 0.58, 1.25));
      return { item: item, w: w, h: h, idealW: idealW };
    });

    // Prateleiras com linhas limitadas à largura W.
    var rects = {};
    var rows = [];
    var x = 0, y = 0, rowH = 0, rowFirst = 0;
    sized.forEach(function (b, i) {
      if (x > 0 && x + b.w > W) {
        rows.push({ y: y, h: rowH, firstIdx: rowFirst, lastIdx: i - 1 });
        y += rowH + GAP;
        x = 0;
        rowH = 0;
        rowFirst = i;
      }
      rects[b.item.id] = { x: x, y: y, w: b.w, h: b.h };
      x += b.w + GAP;
      if (b.h > rowH) rowH = b.h;
    });
    if (items.length) rows.push({ y: y, h: rowH, firstIdx: rowFirst, lastIdx: items.length - 1 });
    var contentH = items.length ? y + rowH : 0;

    // Corte do limite de 100%: blocos cujo início já passou da capacidade
    // (largura proporcional acumulada >= W) transbordam para baixo.
    var cutIdx = items.length;
    var limitY = contentH + 8;
    var zoneTop = limitY + 26;
    var zoneH = 0;
    if (isOverflow) {
      var cum = 0;
      for (var i = 0; i < sized.length; i++) {
        if (cum >= W - 1e-6) { cutIdx = i; break; }
        cum += sized[i].idealW;
      }
      if (cutIdx < items.length) {
        var cutRow = null;
        for (var r = 0; r < rows.length; r++) {
          if (rows[r].firstIdx <= cutIdx && cutIdx <= rows[r].lastIdx) { cutRow = rows[r]; break; }
        }
        var cutTop = cutRow ? cutRow.y : rects[items[cutIdx].id].y;
        limitY = (cutRow ? cutRow.y + cutRow.h : contentH) + GAP * 2;
        zoneTop = limitY + 12;
        // Desloca os blocos excedentes para dentro da zona hachurada.
        var dy = zoneTop - cutTop;
        for (var j = cutIdx; j < items.length; j++) {
          var rr = rects[items[j].id];
          rr.y += dy;
        }
        var maxBottom = 0;
        for (var k = cutIdx; k < items.length; k++) {
          var rk = rects[items[k].id];
          if (rk.y + rk.h > maxBottom) maxBottom = rk.y + rk.h;
        }
        zoneH = maxBottom + 42 - zoneTop;
      } else {
        // Excesso pequeno: linha logo abaixo dos blocos, zona só com o rótulo.
        limitY = contentH + 8;
        zoneTop = limitY + 12;
        zoneH = 64;
      }
    }

    var masterH = contentH;
    var freeRect = null;
    if (!isOverflow) {
      var freeY = contentH + 10;
      freeRect = { x: 0, y: freeY, w: W, h: 92 * zoom };
      masterH = freeY + freeRect.h;
    } else {
      masterH = Math.max(contentH, zoneTop + zoneH);
    }

    return {
      items: items,
      rects: rects,
      totalExpenses: totalExp,
      revenue: revenue,
      isOverflow: isOverflow,
      overflowAmount: isOverflow ? totalExp - revenue : 0,
      pctUsed: revenue > 0 ? (totalExp / revenue) * 100 : (totalExp > 0 ? 100 : 0),
      masterWidth: W,
      masterHeight: masterH,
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
    var masterH = Math.round(clamp(W / HEIGHT_RATIO, HEIGHT_MIN, HEIGHT_MAX) * zoom);

    // Geometria horizontal: região dos blocos + zona livre (normal) ou zona de
    // estouro (direita do limite tracejado de 100%).
    var capacityX, usedW, freeW = 0, zoneW = 0;
    if (!isOverflow) {
      capacityX = W;
      usedW = revenue > 0 ? Math.round(W * (totalExp / revenue)) : 0;
      freeW = W - usedW;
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
    if (cols.length) {
      var gapsW = (cols.length - 1) * GAP;
      var netW = Math.max(1, usedW - gapsW);
      var gapsMax = 0;
      cols.forEach(function (col) {
        if ((col.items.length - 1) * GAP > gapsMax) gapsMax = (col.items.length - 1) * GAP;
      });
      var netH = Math.max(1, masterH - gapsMax);
      // Alturas proporcionais por coluna (a maior coluna usa a altura total).
      var x = 0;
      cols.forEach(function (col) {
        var w = (col.total / totalExp) * netW;
        var gapsH = (col.items.length - 1) * GAP;
        var colNetH = Math.max(1, masterH - gapsH);
        var y = 0;
        col.items.forEach(function (item) {
          var h = (item.amount / col.total) * colNetH;
          rects[item.id] = { x: x, y: y, w: w, h: h };
          y += h + GAP;
        });
        x += w + GAP;
      });
    }

    var freeRect = null;
    if (!isOverflow && freeW > GAP + 4) {
      freeRect = { x: usedW + 2, y: 0, w: freeW - 2, h: masterH }; // 2px de folga dos blocos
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
      masterWidth: W,
      masterHeight: masterH,
      capacityX: capacityX,
      usedWidth: usedW,
      freeRect: freeRect,
      overflowRect: overflowRect,
      zoom: zoom
    };
  }

  /* ------------------------------------------------------------- Renderização */
  /** HTML do modo mobile (Etapa 06): linha horizontal do limite + zona de estouro. */
  function renderMobileHTML(opts) {
    var res = opts.result;
    var moneyShort = opts.moneyShort;
    var money = opts.money;
    var fmtPct = opts.fmtPct;

    function esc(v) {
      return String(v == null ? "" : v)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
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
        Math.round(res.zoneTop + res.zoneH - 32) + 'px;">ESTOURO: +' +
        esc(moneyShort(res.overflowAmount)) +
        (res.revenue > 0 ? " (+" + fmtPct(res.pctUsed - 100) + ")" : "") + "</span>";
    }

    res.items.forEach(function (item, index) {
      var r = res.rects[item.id];
      if (!r) return;
      var bg = res.isOverflow ? crimsonRamp(index, res.items.length) : item.color;
      var pct = res.revenue > 0 ? fmtPct((item.amount / res.revenue) * 100) : "—";
      var title = item.name + " — " + money(item.amount) + " (" + pct + " da receita)";

      html += '<button type="button" class="block' + (res.isOverflow ? " block--over" : "") +
        '" data-block-id="' + item.id + '" title="' + esc(title) +
        '" style="left:' + Math.round(r.x + 1.5) + "px;top:" + Math.round(r.y + 1.5) +
        "px;width:" + Math.max(10, Math.round(r.w - GAP)) + "px;height:" +
        Math.max(10, Math.round(r.h - GAP)) + "px;background:" + bg + ';">';

      html += '<span class="block__cat-dot" style="background:' + item.color + '" title="' +
        esc(item.categoryName || "") + '"></span>';
      html += '<span class="block__name">' + esc(item.name) + "</span>";
      if (r.w >= 60) {
        html += '<span class="block__value">' + esc(moneyShort(item.amount)) + "</span>";
      }
      if (r.w >= 78 && r.h >= 50) {
        html += '<span class="block__pct">' + pct + "</span>";
      }
      html += "</button>";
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

      html += '<span class="block__name">' + esc(item.name) + "</span>";
      html += '<span class="block__value">' + esc(moneyShort(item.amount)) + "</span>";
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
