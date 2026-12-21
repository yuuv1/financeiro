/* ============================================================================
   CASHFLOW — MOTOR DE BLOCOS PROPORCIONAIS (js/blocks.js)
   ----------------------------------------------------------------------------
   Layout em prateleiras (linhas) das despesas do mês:
   - ordem obrigatória: maior valor → menor, da esquerda para a direita
     (desempate alfabético por nome);
   - largura de cada bloco proporcional à sua fatia da receita
     (amount / receitaTotal) — blocos maiores ocupam mais largura;
   - altura mínima legível (78px de largura × ~56px de altura na escala
     1.0x): muitas despesas pequenas quebram em mais linhas / rolam a
     caixa, em vez de espremer — sem nunca disparar o modo carmesim
     quando a soma está <= 100% da receita (trava anti-falso-estouro);
   - estouro (despesas > receita, ou receita zero com despesas): todos os
     blocos em carmesim, bolinha da cor original da categoria, linha
     tracejada em 100% da receita e zona hachurada além do limite.
   Layout é função pura (testável sem DOM); a renderização gera HTML.
   ============================================================================ */
(function () {
  "use strict";

  var CRIMSONS = ["#991B1B", "#B91C1C", "#DC2626", "#7F1D1D", "#BE123C", "#9F1239"];
  var MIN_BLOCK_W = 78;    // px na escala 1.0x (largura mínima legível)
  var BASE_ROW_H = 96;     // altura da linha dos blocos maiores (escala 1.0x)
  var GAP = 3;             // respiro entre blocos

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

  /* ------------------------------------------------------------ Layout geral */
  /**
   * opts: { expenses:[{id,name,amount,color,categoryId,categoryName,statusLabel}],
   *         revenue, width (px do container), zoom }
   */
  function layout(opts) {
    var zoom = opts.zoom || 1;
    var revenue = opts.revenue || 0;

    var items = (opts.expenses || [])
      .filter(function (e) { return e.amount > 0; })
      .slice()
      .sort(function (a, b) {
        if (b.amount !== a.amount) return b.amount - a.amount;
        return String(a.name).localeCompare(String(b.name), "pt-BR");
      });
    var totalExp = items.reduce(function (s, e) { return s + e.amount; }, 0);

    var Wcss = Math.max(280, opts.width || 680);
    var W = Wcss * zoom;                        // largura interna (com zoom)
    var isOverflow = totalExp > revenue && totalExp > 0;
    var capacityX = W;                          // onde fica a linha de 100%
    var masterW;
    if (revenue > 0) masterW = W * Math.max(1, totalExp / revenue);
    else masterW = totalExp > 0 ? W * 2 : W;    // sem receita: estouro no dobro

    // Largura-alvo ocupada pelas despesas (proporcional à receita).
    var wrapTarget;
    if (!items.length) wrapTarget = 0;
    else if (revenue > 0) wrapTarget = Math.min(masterW, W * (totalExp / revenue));
    else wrapTarget = masterW;

    var minW = MIN_BLOCK_W * zoom;
    var rowHBase = BASE_ROW_H * zoom;
    var maxAmt = items.length ? items[0].amount : 1;

    var sized = items.map(function (item) {
      var idealW;
      if (revenue > 0) idealW = (item.amount / revenue) * W;
      else idealW = (item.amount / totalExp) * masterW;
      var w = Math.max(minW, idealW);
      var h = rowHBase * clamp(Math.sqrt(item.amount / maxAmt), 0.58, 1.25);
      return { item: item, w: w, h: h };
    });

    // Anti-falso-estouro: se o mínimo legível estourar a largura proporcional,
    // alarga a quebra de linhas (até a largura total, com rolagem) em vez de
    // espremer os blocos ou ativar o modo carmesim.
    var totalW = sized.reduce(function (s, b) { return s + b.w; }, 0) +
      Math.max(0, sized.length - 1) * GAP;
    var targetRows = sized.length <= 4 ? 1 : (sized.length <= 9 ? 2 : 3);
    var wrapLimit = Math.max(
      wrapTarget,
      Math.min(masterW, Math.ceil(totalW / targetRows)),
      Math.min(masterW, minW)
    );

    var rects = {};
    var x = 0, y = 0, rowH = 0, rowEndMax = 0;
    sized.forEach(function (b) {
      if (x > 0 && x + b.w > wrapLimit) {
        y += rowH + GAP;
        x = 0;
        rowH = 0;
      }
      rects[b.item.id] = { x: x, y: y, w: b.w, h: b.h };
      x += b.w + GAP;
      if (b.h > rowH) rowH = b.h;
      if (x - GAP > rowEndMax) rowEndMax = x - GAP;
    });
    var masterH = items.length ? y + rowH : Math.max(180 * zoom, 150);

    var freeRect = null;
    if (!isOverflow && revenue > totalExp && masterW - rowEndMax > GAP + 4) {
      freeRect = { x: rowEndMax, y: 0, w: masterW - rowEndMax, h: masterH };
    }
    var overflowRect = isOverflow && masterW - capacityX > 4
      ? { x: capacityX, y: 0, w: masterW - capacityX, h: masterH }
      : null;

    return {
      items: items,
      rects: rects,
      totalExpenses: totalExp,
      revenue: revenue,
      isOverflow: isOverflow,
      overflowAmount: isOverflow ? totalExp - revenue : 0,
      pctUsed: revenue > 0 ? (totalExp / revenue) * 100 : (totalExp > 0 ? 100 : 0),
      masterWidth: masterW,
      masterHeight: masterH,
      capacityX: capacityX,
      usedWidth: rowEndMax,
      wrapLimit: wrapLimit,
      freeRect: freeRect,
      overflowRect: overflowRect,
      zoom: zoom
    };
  }

  /* ------------------------------------------------------------- Renderização */
  /**
   * opts: { result (layout), moneyShort(v), money(v), fmtPct(v),
   *         selectedId, filterCategoryId (undefined = sem filtro) }
   */
  function renderHTML(opts) {
    var res = opts.result;
    var moneyShort = opts.moneyShort;
    var fmtPct = opts.fmtPct;
    var filter = opts.filterCategoryId; // undefined=tudo | null=Sem categoria | id
    var hasFilter = typeof filter !== "undefined";

    function esc(v) {
      return String(v == null ? "" : v)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    var html = '<div class="blocks-viewport"><div class="blocks-master" style="width:' +
      Math.round(res.masterWidth) + "px;height:" + Math.round(res.masterHeight) + 'px;">';

    if (res.overflowRect) {
      var ow = res.overflowRect.w;
      var label = "";
      if (ow >= 150) {
        label = '<span class="overflow-zone__title">ESTOURO DO ORÇAMENTO:</span>' +
          '<span class="overflow-zone__amount">+' + esc(opts.money(res.overflowAmount)) + "</span>" +
          '<span class="overflow-zone__sub">(' +
            (res.revenue > 0 ? fmtPct(res.pctUsed - 100) + " " : "") + "acima do limite)</span>";
      } else if (ow >= 64) {
        label = '<span class="overflow-zone__amount">+' + esc(moneyShort(res.overflowAmount)) + "</span>";
      }
      html += '<div class="overflow-zone" style="left:' + Math.round(res.overflowRect.x) +
        "px;width:" + Math.round(ow) + 'px;">' + label + "</div>";
    }

    res.items.forEach(function (item, index) {
      var r = res.rects[item.id];
      if (!r) return;
      var bg = res.isOverflow ? CRIMSONS[index % CRIMSONS.length] : item.color;
      var dimmed = hasFilter && item.categoryId !== filter;
      var selected = opts.selectedId === item.id;
      var pct = res.revenue > 0 ? fmtPct((item.amount / res.revenue) * 100) : "—";
      var title = item.name + " — " + opts.money(item.amount) + " (" + pct + " da receita)";

      html += '<button type="button" class="block' +
        (selected ? " is-selected" : "") + (dimmed ? " is-dimmed" : "") +
        '" data-block-id="' + item.id + '" title="' + esc(title) +
        '" style="left:' + Math.round(r.x + 1.5) + "px;top:" + Math.round(r.y + 1.5) +
        "px;width:" + Math.max(10, Math.round(r.w - GAP)) + "px;height:" +
        Math.max(10, Math.round(r.h - GAP)) + "px;background:" + bg + ';">';

      if (res.isOverflow && r.w >= 34) {
        html += '<span class="block__cat-dot" style="background:' + item.color +
          '" title="' + esc(item.categoryName || "") + '"></span>';
      }
      html += '<span class="block__name">' + esc(item.name) + "</span>";
      if (r.w >= 70 && r.h >= 34) {
        html += '<span class="block__value">' + esc(moneyShort(item.amount)) + "</span>";
      }
      if (r.w >= 84 && r.h >= 54) {
        html += '<span class="block__pct">' + pct + "</span>";
      }
      if (r.w >= 46 && r.h >= 30) {
        if (item.statusLabel === "Pago") {
          html += '<span class="block__status block__status--paid" title="Pago">✓</span>';
        } else if (item.statusLabel === "Atrasado") {
          html += '<span class="block__status block__status--overdue" title="Atrasado">!</span>';
        }
      }
      html += "</button>";
    });

    if (res.freeRect) {
      var fw = res.freeRect.w;
      var freeAmount = res.revenue - res.totalExpenses;
      var freePct = res.revenue > 0 ? fmtPct((freeAmount / res.revenue) * 100) : "0%";
      var freeInner = "";
      if (fw >= 170) {
        freeInner = '<span class="free-block__label">SALDO LIVRE / DISPONÍVEL:</span>' +
          '<span class="free-block__amount">' + esc(opts.money(freeAmount)) + "</span>" +
          '<span class="free-block__pct">(' + freePct + ")</span>";
      } else if (fw >= 86) {
        freeInner = '<span class="free-block__label">Saldo Livre</span>' +
          '<span class="free-block__amount">' + esc(moneyShort(freeAmount)) + "</span>";
      }
      html += '<div class="free-block" style="left:' + Math.round(res.freeRect.x + 1.5) +
        "px;top:1.5px;width:" + Math.max(10, Math.round(fw - GAP)) + "px;height:" +
        Math.max(10, Math.round(res.masterHeight - GAP)) + 'px;">' + freeInner + "</div>";
    }

    if (res.isOverflow) {
      html += '<div class="limit-line" style="left:' + Math.round(res.capacityX) + 'px;"></div>';
      html += '<span class="limit-label" style="left:' + Math.round(res.capacityX) +
        'px;">LIMITE 100% DA RECEITA' +
        (res.revenue > 0 ? " (" + esc(moneyShort(res.revenue)) + ")" : "") + "</span>";
    }

    html += "</div></div>";
    return html;
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.blocks = {
    CRIMSONS: CRIMSONS,
    MIN_BLOCK_W: MIN_BLOCK_W,
    BASE_ROW_H: BASE_ROW_H,
    layout: layout,
    renderHTML: renderHTML
  };
})();
