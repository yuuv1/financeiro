/* ============================================================================
   CASHFLOW — AGENDA DO GOOGLE (js/ical.js)
   ----------------------------------------------------------------------------
   Exportar as contas a pagar para o Google Calendar SEM servidor e SEM
   integração de API (decisão do usuário: nada de OAuth/Passo 3):

   1) Link por conta (Google Calendar "TEMPLATE"): buildEventLink(item) monta
      a URL https://calendar.google.com/calendar/render?action=TEMPLATE&…
      que, ao abrir, mostra o evento JÁ PREENCHIDO — o usuário só confirma
      ("Salvar"). Um toque por conta, direto do sheet de edição.

   2) Agenda completa (.ics): buildICS(itens) gera o arquivo padrão iCalendar
      (RFC 5545) com TODAS as contas não pagas + lembretes (1 dia antes e
      no dia, ~9h antes). No Google Calendar: Configurações → Importar e
      exportar → selecionar o arquivo. No celular: abrir o arquivo baixado
      e escolher "Adicionar tudo" na agenda.

   Limitação honesta do .ics: é uma foto — se a conta mudar depois, gere o
   arquivo de novo (os UIDs estáveis fazem o Google atualizar/substituir no
   re-import, sem duplicar). Para sync automático contínuo, veja o plano
   arquivado em docs/plano-google-calendar.md.

   Funções PURAS (testáveis sem DOM); nada de localStorage aqui.
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var CAL_BASE = "https://calendar.google.com/calendar/render";

  /** Escapa texto por RFC 5545 (seções 3.3.11/3.3.10). */
  function icalEscape(text) {
    return String(text == null ? "" : text)
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r?\n/g, "\\n");
  }

  /** Dobra linhas em no máximo 75 caracteres (CRLF + espaço na continuação). */
  function foldLine(line) {
    var out = [];
    var rest = String(line);
    while (rest.length > 75) {
      out.push(rest.slice(0, 75));
      rest = " " + rest.slice(75);
    }
    out.push(rest);
    return out.join("\r\n");
  }

  /** "2026-12-19" → "20261219". */
  function compactDate(iso) {
    return String(iso || "").replace(/-/g, "");
  }

  /** Dia seguinte (para DTEND de evento de dia inteiro, que é exclusivo). */
  function nextDay(iso) {
    var parts = String(iso || "").split("-");
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    d.setDate(d.getDate() + 1);
    var pad = function (n) { return n < 10 ? "0" + n : String(n); };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  /**
   * Contas não pagas (pendentes + atrasadas), ordenadas por vencimento:
   * [{ id, name, amount, dueDate, categoryName, monthKey }].
   * opts: { fromKey, toKey } — filtra INCLUSIVE pelo mês (YYYY-MM) a que a
   * conta pertence, para exportar só o período que o usuário quer.
   */
  function collectUnpaid(db, opts) {
    opts = opts || {};
    var items = [];
    Object.keys((db && db.months) || {}).sort().forEach(function (key) {
      if (opts.fromKey && key < opts.fromKey) return;
      if (opts.toKey && key > opts.toKey) return;
      ((db.months[key] && db.months[key].expenses) || []).forEach(function (exp) {
        if (!exp || exp.status === "paid" || !exp.dueDate) return;
        var cat = S.categoryById(db, exp.categoryId);
        items.push({
          id: exp.id,
          name: exp.name,
          amount: exp.amount,
          dueDate: exp.dueDate,
          categoryName: cat && cat.name ? cat.name : "Sem categoria",
          monthKey: key
        });
      });
    });
    items.sort(function (a, b) {
      return String(a.dueDate).localeCompare(String(b.dueDate));
    });
    return items;
  }

  /** Meses (YYYY-MM) que têm contas não pagas, ordenados. */
  function monthsWithUnpaid(db) {
    var keys = [];
    Object.keys((db && db.months) || {}).sort().forEach(function (key) {
      var exps = (db.months[key] && db.months[key].expenses) || [];
      for (var i = 0; i < exps.length; i++) {
        var exp = exps[i];
        if (exp && exp.status !== "paid" && exp.dueDate) { keys.push(key); return; }
      }
    });
    return keys;
  }

  /**
   * Link "Adicionar ao Google Calendar" de UMA conta: abre o Calendar com o
   * evento pré-preenchido (o usuário confirma com "Salvar").
   * opts: { hide } — com valores ocultos o título não mostra o R$.
   */
  function buildEventLink(item, opts) {
    opts = opts || {};
    var title = item.name;
    if (!opts.hide && isFinite(item.amount)) {
      title += " — " + S.fmtMoneyShort(item.amount);
    }
    var details = "Adicionado pelo CashFlow";
    if (item.categoryName && item.categoryName !== "Sem categoria") {
      details += " · Categoria: " + item.categoryName;
    }
    var params = [
      "action=TEMPLATE",
      "text=" + encodeURIComponent(title),
      "dates=" + compactDate(item.dueDate) + "/" + compactDate(nextDay(item.dueDate)),
      "details=" + encodeURIComponent(details),
      "ctz=" + encodeURIComponent("America/Sao_Paulo")
    ];
    return CAL_BASE + "?" + params.join("&");
  }

  /** SUMÁRIO do evento: nome + valor (valor omitido com privacidade). */
  function eventSummary(item, hide) {
    var title = item.name;
    if (!hide && isFinite(item.amount)) {
      title += " — " + S.fmtMoneyShort(item.amount);
    }
    return title;
  }

  function vevent(item, opts) {
    var uid = "cashflow-" + String(item.id || item.monthKey + item.name)
      .replace(/[^a-zA-Z0-9_-]/g, "") + "@cashflow.app";
    var lines = [
      "BEGIN:VEVENT",
      "UID:" + uid,
      "DTSTAMP:" + compactDate(opts.stamp),
      "DTSTART;VALUE=DATE:" + compactDate(item.dueDate),
      "DTEND;VALUE=DATE:" + compactDate(nextDay(item.dueDate)),
      "SUMMARY:" + icalEscape(eventSummary(item, opts.hide)),
      "CATEGORIES:" + icalEscape(item.categoryName || "CashFlow"),
      "DESCRIPTION:" + icalEscape(
        "Conta do CashFlow (mês " + item.monthKey + ")" +
        (opts.hide ? "" : " · Valor: " + S.fmtMoney(item.amount))
      ),
      "STATUS:CONFIRMED",
      "TRANSP:TRANSPARENT",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + icalEscape("Amanhã vence: " + item.name),
      "TRIGGER:-P1D",
      "END:VALARM",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + icalEscape("Hoje vence: " + item.name),
      "TRIGGER:-PT9H",
      "END:VALARM",
      "END:VEVENT"
    ];
    return lines;
  }

  /**
   * Arquivo iCalendar completo (CRLF, linhas dobradas ≤ 75) com um VEVENT
   * por conta. opts: { hide, stamp ("YYYY-MM-DD") }.
   */
  function buildICS(items, opts) {
    opts = opts || {};
    var stamp = opts.stamp || (function () {
      var d = new Date();
      var pad = function (n) { return n < 10 ? "0" + n : String(n); };
      return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    })();
    var lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//CashFlow//Contas a Pagar//PT-BR",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:" + icalEscape("CashFlow — Contas a Pagar"),
      "X-WR-CALDESC:" + icalEscape("Contas não pagas exportadas do CashFlow.")
    ];
    (items || []).forEach(function (item) {
      lines = lines.concat(vevent(item, { hide: opts.hide, stamp: stamp }));
    });
    lines.push("END:VCALENDAR");
    return lines.map(foldLine).join("\r\n") + "\r\n";
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.ical = {
    collectUnpaid: collectUnpaid,
    monthsWithUnpaid: monthsWithUnpaid,
    buildEventLink: buildEventLink,
    buildICS: buildICS,
    icalEscape: icalEscape,
    foldLine: foldLine,
    nextDay: nextDay
  };
})();
