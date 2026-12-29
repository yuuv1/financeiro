/* ============================================================================
   CASHFLOW — ABA CONFIGURAÇÕES (js/ui-settings.js)
   ----------------------------------------------------------------------------
   100% funcional:
   - Categorias e Cores (paleta fixa + cor personalizada, editar inline,
     excluir com trava: despesas vinculadas vão para "Sem categoria")
   - Receitas Padrão Mensais (criar/editar/excluir, switch ativo/pausado)
   - Fechamento do Mês e Saldo Economizado
   - Dados e Backup (exportar/importar .json, exportar CSV, zerar com
     confirmação dupla digitando ZERAR)
   Toda a persistência passa por CashFlow.storage (via ctx.save()).
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var storage = window.CashFlow.storage;

  var PALETTE = [
    { name: "Azul", color: "#2563EB" },
    { name: "Esmeralda", color: "#10B981" },
    { name: "Laranja", color: "#F97316" },
    { name: "Roxo", color: "#8B5CF6" },
    { name: "Rosa", color: "#EC4899" },
    { name: "Ciano", color: "#06B6D4" },
    { name: "Âmbar", color: "#F59E0B" },
    { name: "Cinza Ardósia", color: "#64748B" }
  ];

  var ICON_PENCIL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
  var ICON_TRASH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/></svg>';
  var ICON_X = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  var ctx = null;          // contexto vindo do app.js (getDB, save, toast, ...)
  var selectedColor = PALETTE[0].color;
  var editingCategoryId = null;
  var editingColor = null;
  var savedHintTimer = null;

  function db() { return ctx.getDB(); }
  function money(value) {
    return S.fmtMoney(value, db().settings.privacyHidden);
  }
  function $(id) { return document.getElementById(id); }

  function todayFileStamp() {
    var now = new Date();
    return now.getFullYear() + "-" + S.pad2(now.getMonth() + 1) + "-" + S.pad2(now.getDate());
  }

  /* ------------------------------------------------------------ Paleta */
  function buildPalette(container, selected, onSelect) {
    if (!container) return;
    container.innerHTML = "";
    PALETTE.forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "color-swatch" + (selected === item.color ? " is-selected" : "");
      btn.style.background = item.color;
      btn.title = item.name;
      btn.setAttribute("aria-label", "Cor " + item.name);
      btn.addEventListener("click", function () { onSelect(item.color); });
      container.appendChild(btn);
    });
    // Cor personalizada
    var label = document.createElement("label");
    label.className = "color-custom" + (isCustomColor(selected) ? " is-selected" : "");
    label.title = "Cor personalizada";
    var input = document.createElement("input");
    input.type = "color";
    input.value = isCustomColor(selected) ? selected : "#2563EB";
    input.setAttribute("aria-label", "Escolher cor personalizada");
    input.addEventListener("input", function () { onSelect(input.value.toUpperCase()); });
    label.appendChild(input);
    container.appendChild(label);
  }

  function isCustomColor(color) {
    return PALETTE.every(function (p) { return p.color !== color; });
  }

  /* ----------------------------------------------------------- Categorias */
  function categoryNameExists(dbData, name, excludeId) {
    var target = name.trim().toLowerCase();
    return dbData.categories.some(function (c) {
      return c.id !== excludeId && String(c.name).trim().toLowerCase() === target;
    });
  }

  function renderCategories() {
    var data = db();
    var list = $("categoryList");
    if (!list) return;

    if (!data.categories.length) {
      list.innerHTML = '<div class="list-empty">Nenhuma categoria cadastrada ainda.<br/>Adicione a primeira categoria acima.</div>';
      return;
    }

    list.innerHTML = data.categories.map(function (cat) {
      if (editingCategoryId === cat.id) {
        return '<div class="cat-row" data-cat-row="' + cat.id + '">' +
          '<span class="dot" style="background:' + S.escapeHtml(editingColor || cat.color) + '"></span>' +
          '<span class="cat-edit-form">' +
            '<input class="input input--grow" data-edit-name value="' + S.escapeHtml(cat.name) + '" maxlength="40" />' +
            '<span class="color-palette" data-edit-palette></span>' +
            '<button class="btn btn-primary btn-sm" data-action="save-cat" data-id="' + cat.id + '" type="button">Salvar</button>' +
            '<button class="btn btn-secondary btn-sm" data-action="cancel-cat" type="button">Cancelar</button>' +
          '</span>' +
        '</div>';
      }
      return '<div class="cat-row">' +
        '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
        '<span class="cat-row__name">' + S.escapeHtml(cat.name) + '</span>' +
        '<span class="cat-row__actions">' +
          '<button class="row-icon-btn" data-action="edit-cat" data-id="' + cat.id + '" title="Editar categoria" aria-label="Editar categoria">' + ICON_PENCIL + '</button>' +
          '<button class="row-icon-btn row-icon-btn--danger" data-action="delete-cat" data-id="' + cat.id + '" title="Excluir categoria" aria-label="Excluir categoria">' + ICON_TRASH + '</button>' +
        '</span>' +
      '</div>';
    }).join("");

    // Paleta da linha em edição
    var editPalette = list.querySelector("[data-edit-palette]");
    if (editPalette) {
      buildPalette(editPalette, editingColor, function (color, isCustom) {
        editingColor = color;
        if (isCustom) {
          editPalette.querySelectorAll(".color-swatch").forEach(function (sw) { sw.classList.remove("is-selected"); });
          var custom = editPalette.querySelector(".color-custom");
          if (custom) custom.classList.add("is-selected");
          var row = editPalette.closest("[data-cat-row]");
          var dot = row ? row.querySelector(".dot") : null;
          if (dot) dot.style.background = color;
          return;
        }
        renderCategories();
      });
      var nameInput = list.querySelector("[data-edit-name]");
      if (nameInput) {
        nameInput.focus();
        nameInput.setSelectionRange(nameInput.value.length, nameInput.value.length);
      }
    }
  }

  function handleAddCategory(event) {
    event.preventDefault();
    var input = $("catNameInput");
    var name = input.value.trim();
    if (!name) { ctx.toast("Digite o nome da categoria.", "error"); input.focus(); return; }
    if (categoryNameExists(db(), name, null)) {
      ctx.toast("Já existe uma categoria com esse nome.", "error");
      input.focus();
      return;
    }
    db().categories.push({ id: S.uid("cat"), name: name, color: selectedColor });
    ctx.save();
    input.value = "";
    ctx.toast("Categoria \"" + name + "\" adicionada.", "ok");
    ctx.refresh();
    input.focus();
  }

  function handleCategoryListClick(event) {
    var btn = event.target.closest("[data-action]");
    if (!btn) return;
    var action = btn.getAttribute("data-action");
    var id = btn.getAttribute("data-id");

    if (action === "edit-cat") {
      var cat = db().categories.filter(function (c) { return c.id === id; })[0];
      if (!cat) return;
      editingCategoryId = id;
      editingColor = cat.color;
      renderCategories();
      return;
    }

    if (action === "cancel-cat") {
      editingCategoryId = null;
      editingColor = null;
      renderCategories();
      return;
    }

    if (action === "save-cat") {
      var row = btn.closest("[data-cat-row]");
      var nameInput = row ? row.querySelector("[data-edit-name]") : null;
      var name = nameInput ? nameInput.value.trim() : "";
      if (!name) { ctx.toast("O nome da categoria não pode ficar vazio.", "error"); return; }
      if (categoryNameExists(db(), name, id)) {
        ctx.toast("Já existe outra categoria com esse nome.", "error");
        return;
      }
      db().categories.forEach(function (c) {
        if (c.id === id) { c.name = name; c.color = editingColor || c.color; }
      });
      editingCategoryId = null;
      editingColor = null;
      ctx.save();
      ctx.toast("Categoria atualizada.", "ok");
      ctx.refresh();
      return;
    }

    if (action === "delete-cat") {
      var target = db().categories.filter(function (c) { return c.id === id; })[0];
      if (!target) return;
      var links = S.countCategoryLinks(db(), id);
      var body = links > 0
        ? "A categoria \"" + S.escapeHtml(target.name) + "\" possui " + links +
          (links === 1 ? " lançamento vinculado" : " lançamentos vinculados") +
          ". As despesas NÃO serão apagadas: elas serão movidas para \"Sem categoria\". Deseja excluir mesmo assim?"
        : "Deseja excluir a categoria \"" + S.escapeHtml(target.name) + "\"?";
      ctx.confirm({
        title: "Excluir categoria",
        body: body,
        confirmText: "Excluir",
        cancelText: "Cancelar",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        if (links > 0) S.detachCategory(db(), id);
        db().categories = db().categories.filter(function (c) { return c.id !== id; });
        if (editingCategoryId === id) { editingCategoryId = null; editingColor = null; }
        ctx.save();
        ctx.toast(links > 0
          ? "Categoria excluída. Despesas movidas para \"Sem categoria\"."
          : "Categoria excluída.", "ok");
        ctx.refresh();
      });
    }
  }

  /* --------------------------------------------------- Receitas padrão */
  function renderRecurringRevenues() {
    var data = db();
    var list = $("recurringRevenueList");
    var totalEl = $("recurringRevenueTotal");
    if (!list) return;

    if (totalEl) {
      totalEl.textContent = "Total: " + money(S.totalMonthlyRecurringRevenues(data)) + "/mês";
    }

    if (!data.recurringRevenues.length) {
      list.innerHTML = '<p class="card-subtitle" style="padding:4px 2px 0;">Nenhuma receita fixa cadastrada.</p>';
      return;
    }

    list.innerHTML = data.recurringRevenues.map(function (item) {
      var pausedClass = item.active ? "" : " is-paused";
      return '<div class="recur-row' + pausedClass + '">' +
        '<span class="recur-row__text"><strong>' + S.escapeHtml(item.name) + '</strong> · ' +
          money(item.amount) + ' · Todo dia ' + S.pad2(item.dayOfMonth || 1) + '</span>' +
        '<label class="switch" title="' + (item.active ? "Ativo" : "Pausado") + '">' +
          '<input type="checkbox" data-recur-toggle="' + item.id + '"' + (item.active ? " checked" : "") + ' />' +
          '<span class="switch__track"></span>' +
        '</label>' +
        '<button class="row-icon-btn" data-recur-edit="' + item.id + '" title="Editar receita fixa" aria-label="Editar receita fixa">' + ICON_PENCIL + '</button>' +
        '<button class="row-icon-btn row-icon-btn--danger" data-recur-delete="' + item.id + '" title="Excluir receita fixa" aria-label="Excluir receita fixa">' + ICON_TRASH + '</button>' +
      '</div>';
    }).join("");
  }

  function openRecurringRevenueModal(existing) {
    var data = db();
    var isEdit = !!existing;
    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">' + (isEdit ? "Editar Receita Fixa" : "Nova Receita Fixa") + '</h2>' +
        '<p class="modal-card__sub">Esta receita se repete automaticamente a cada mês.</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + '</button>' +
      '</div>' +
      '<div class="form-error" id="recurError" hidden></div>' +
      '<form id="recurRevenueForm" novalidate>' +
        '<div class="form-field"><label for="recurName">Nome da receita</label>' +
          '<input class="input" id="recurName" type="text" placeholder="Ex.: Salário Mensal" maxlength="60" value="' + (isEdit ? S.escapeHtml(existing.name) : "") + '" /></div>' +
        '<div class="form-row-2">' +
          '<div class="form-field"><label for="recurAmount">Valor (R$)</label>' +
            '<input class="input" id="recurAmount" type="text" inputmode="decimal" placeholder="R$ 0,00" value="' + (isEdit ? S.fmtMoney(existing.amount).replace("R$ ", "") : "") + '" /></div>' +
          '<div class="form-field"><label for="recurDay">Dia do mês (1–31)</label>' +
            '<input class="input" id="recurDay" type="number" min="1" max="31" step="1" value="' + (isEdit ? (existing.dayOfMonth || 1) : 5) + '" /></div>' +
        '</div>' +
        '<div class="field-row"><span>Ativa (repete todo mês)</span>' +
          '<label class="switch"><input type="checkbox" id="recurActive"' + (!isEdit || existing.active ? " checked" : "") + ' /><span class="switch__track"></span></label>' +
        '</div>' +
        '<div class="modal-card__actions">' +
          '<button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>' +
          '<button class="btn btn-primary" type="submit">' + (isEdit ? "Salvar alterações" : "Adicionar receita") + '</button>' +
        '</div>' +
      '</form>';

    ctx.openModal(html, { wide: false });
    var form = document.getElementById("recurRevenueForm");
    var errorBox = document.getElementById("recurError");

    function showError(msg) {
      errorBox.textContent = msg;
      errorBox.hidden = false;
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var name = document.getElementById("recurName").value.trim();
      var amount = S.parseMoneyInput(document.getElementById("recurAmount").value);
      var day = parseInt(document.getElementById("recurDay").value, 10);
      var active = document.getElementById("recurActive").checked;

      if (!name) { showError("Digite o nome da receita."); return; }
      if (!isFinite(amount) || amount <= 0) { showError("Digite um valor válido maior que zero."); return; }
      if (!isFinite(day) || day < 1 || day > 31) { showError("O dia do mês deve estar entre 1 e 31."); return; }

      if (isEdit) {
        data.recurringRevenues.forEach(function (item) {
          if (item.id === existing.id) {
            item.name = name;
            item.amount = amount;
            item.dayOfMonth = day;
            item.active = active;
          }
        });
        ctx.toast("Receita fixa \"" + name + "\" atualizada.", "ok");
      } else {
        data.recurringRevenues.push({
          id: S.uid("rec-rev"),
          name: name,
          amount: amount,
          dayOfMonth: day,
          active: active,
          startMonth: data.settings.activeMonth
        });
        ctx.toast("Receita fixa \"" + name + "\" adicionada.", "ok");
      }
      // Gera (sem duplicar) a entrada no mês ativo, se já estiver valendo.
      S.generateAllRecurring(data, data.settings.activeMonth);
      ctx.save();
      ctx.closeModal();
      ctx.refresh();
    });

    setTimeout(function () {
      var nameInput = document.getElementById("recurName");
      if (nameInput) nameInput.focus();
    }, 30);
  }

  function handleRecurringListChange(event) {
    var toggle = event.target.closest("[data-recur-toggle]");
    if (!toggle) return;
    var id = toggle.getAttribute("data-recur-toggle");
    var data = db();
    data.recurringRevenues.forEach(function (item) {
      if (item.id === id) item.active = toggle.checked;
    });
    if (toggle.checked) {
      S.generateAllRecurring(data, data.settings.activeMonth);
    }
    ctx.save();
    ctx.refresh();
  }

  function handleRecurringListClick(event) {
    var editBtn = event.target.closest("[data-recur-edit]");
    if (editBtn) {
      var id = editBtn.getAttribute("data-recur-edit");
      var item = db().recurringRevenues.filter(function (r) { return r.id === id; })[0];
      if (item) openRecurringRevenueModal(item);
      return;
    }
    var delBtn = event.target.closest("[data-recur-delete]");
    if (delBtn) {
      var delId = delBtn.getAttribute("data-recur-delete");
      var target = db().recurringRevenues.filter(function (r) { return r.id === delId; })[0];
      if (!target) return;
      ctx.confirm({
        title: "Excluir receita fixa",
        body: "Deseja excluir \"" + S.escapeHtml(target.name) + "\"? Os lançamentos já gerados nos meses não serão apagados — somente a repetição automática.",
        confirmText: "Excluir",
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        db().recurringRevenues = db().recurringRevenues.filter(function (r) { return r.id !== delId; });
        ctx.save();
        ctx.toast("Receita fixa excluída.", "ok");
        ctx.refresh();
      });
    }
  }

  /* --------------------------------------------------------- Aparência */
  function renderThemeCard() {
    var seg = $("themeSeg");
    if (!seg) return;
    var theme = db().settings.theme;
    Array.prototype.forEach.call(seg.querySelectorAll("[data-theme-opt]"), function (btn) {
      var on = btn.getAttribute("data-theme-opt") === theme;
      btn.classList.toggle("is-selected", on);
      btn.setAttribute("aria-checked", on ? "true" : "false");
    });
  }

  function handleThemeClick(event) {
    var btn = event.target.closest("[data-theme-opt]");
    if (!btn) return;
    var theme = btn.getAttribute("data-theme-opt");
    if (theme !== "light" && theme !== "dark" && theme !== "system") return;
    db().settings.theme = theme;
    if (window.CashFlow.theme) window.CashFlow.theme.apply(theme);
    ctx.save();
    renderThemeCard();
  }

  /* ------------------------------------------- Fechamento e economizado */
  function renderCloseMonthCard() {
    var data = db();
    var toggle = $("autoCloseToggle");
    var balanceInput = $("initialSavedBalanceInput");
    var closeBtn = $("btnCloseMonth");
    if (!toggle || !balanceInput || !closeBtn) return;

    toggle.checked = !!data.settings.autoCloseMonth;

    if (document.activeElement !== balanceInput) {
      var initial = data.settings.initialSavedBalance || 0;
      balanceInput.value = initial !== 0
        ? initial.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : "";
    }

    var key = data.settings.activeMonth;
    var month = S.getMonth(data, key);
    var isClosed = month && month.status === "closed";
    closeBtn.textContent = isClosed ? "Reabrir Mês" : "Fechar Mês Atual Agora";
  }

  function handleAutoCloseChange(event) {
    var data = db();
    data.settings.autoCloseMonth = event.target.checked;
    if (data.settings.autoCloseMonth) {
      S.applyAutoClose(data);
      S.generateAllRecurring(data, data.settings.activeMonth);
    }
    ctx.save();
    ctx.toast(data.settings.autoCloseMonth
      ? "Fechamento automático ativado."
      : "Fechamento automático desativado.", "ok");
    ctx.refresh();
  }

  function handleInitialBalanceChange(event) {
    var input = event.target;
    var text = input.value.trim();
    var value = text === "" ? 0 : S.parseMoneyInput(text);
    if (!isFinite(value)) {
      ctx.toast("Digite um valor válido para o Saldo Economizado inicial (ex.: 1.500,00).", "error");
      ctx.refresh();
      return;
    }
    db().settings.initialSavedBalance = value;
    ctx.save();
    var hint = $("savedBalanceHint");
    if (hint) {
      hint.textContent = "Salvo ✓";
      clearTimeout(savedHintTimer);
      savedHintTimer = setTimeout(function () { hint.textContent = ""; }, 2200);
    }
    ctx.refresh();
  }

  function handleCloseMonthClick() {
    var data = db();
    var key = data.settings.activeMonth;
    var month = S.ensureMonth(data, key);
    var label = S.monthLabelLong(key);

    if (month.status === "closed") {
      ctx.confirm({
        title: "Reabrir " + label,
        body: "O mês será reaberto e deixará de contar para o Saldo Economizado. Deseja reabrir?"
      }).then(function (ok) {
        if (!ok) return;
        S.reopenMonth(data, key);
        ctx.save();
        ctx.toast(label + " foi reaberto.", "ok");
        ctx.refresh();
      });
      return;
    }

    var totals = S.monthTotals(month);
    var diff = totals.balance;
    var diffText = diff >= 0
      ? "A sobra de " + money(diff) + " será somada ao Saldo Economizado."
      : "O vermelho de " + money(diff) + " será subtraído do Saldo Economizado.";
    ctx.confirm({
      title: "Fechar " + label,
      body: "Receita total: " + money(totals.revenues) + "<br/>" +
        "Despesas totais: " + money(totals.expenses) + "<br/>" +
        diffText + "<br/><br/>O valor NÃO entra como receita do mês seguinte. Fechar agora?",
      confirmText: "Fechar mês"
    }).then(function (ok) {
      if (!ok) return;
      S.closeMonth(data, key);
      ctx.save();
      ctx.toast(label + " fechado. Saldo Economizado atualizado.", "ok");
      ctx.refresh();
    });
  }

  /* ------------------------------------------------------ Dados e backup */
  function handleExportJSON() {
    storage.downloadFile(
      "cashflow-backup-" + todayFileStamp() + ".json",
      storage.exportJSON(db()),
      "application/json"
    );
    ctx.toast("Backup exportado.", "ok");
  }

  /**
   * Agenda do Google: modal com FILTRO DE PERÍODO (presets + De/Até) e
   * contagem ao vivo, então exporta o .ics só com os meses escolhidos.
   */
  function openICSExportModal() {
    var ical = window.CashFlow.ical;
    if (!ical) return;
    if (!ical.collectUnpaid(db()).length) {
      ctx.toast("Nenhuma conta pendente ou atrasada para exportar. ✓", "ok");
      return;
    }
    var active = db().settings.activeMonth;
    var monthKeys = ical.monthsWithUnpaid(db());
    if (monthKeys.indexOf(active) < 0) monthKeys.push(active);
    monthKeys.sort();

    var options = monthKeys.map(function (k) {
      return '<option value="' + k + '">' + S.escapeHtml(S.monthLabelShort(k)) + "</option>";
    }).join("");

    var html =
      '<div class="modal-card__head">' +
        "<div><h2 class=\"modal-card__title\">Agenda do Google (.ics)</h2>" +
        '<p class="modal-card__sub">Escolha o período das contas não pagas a exportar</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      '<div class="modal-card__body">' +
        '<div class="seg-group ics-presets" id="icsPresets" role="radiogroup" aria-label="Período predefinido">' +
          '<button type="button" class="seg-btn" data-ics-preset="cur">Este mês</button>' +
          '<button type="button" class="seg-btn" data-ics-preset="3m">Próx. 3</button>' +
          '<button type="button" class="seg-btn" data-ics-preset="6m">Próx. 6</button>' +
          '<button type="button" class="seg-btn is-selected" data-ics-preset="all">Todos</button>' +
        "</div>" +
        '<div class="ics-range">' +
          '<div class="form-field"><label for="icsFrom">De</label>' +
            '<select class="input" id="icsFrom">' + options + "</select></div>" +
          '<div class="form-field"><label for="icsTo">Até</label>' +
            '<select class="input" id="icsTo">' + options + "</select></div>" +
        "</div>" +
        '<p class="ics-count" id="icsCount"></p>' +
        '<p class="muted sync-foot">No PC: Google Calendar → Configurações → Importar e exportar. ' +
          'No celular: abra o arquivo baixado e toque em "Adicionar tudo". ' +
          "Re-exportar e importar de novo não duplica (UID estável).</p>" +
      "</div>" +
      '<div class="modal-card__actions">' +
        '<button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>' +
        '<button class="btn btn-primary" type="button" id="icsExportBtn">Exportar .ics</button>' +
      "</div>";

    ctx.openModal(html, {});

    var fromSel = $("icsFrom");
    var toSel = $("icsTo");
    var countEl = $("icsCount");
    var exportBtn = $("icsExportBtn");
    var presets = $("icsPresets");
    fromSel.value = monthKeys[0];
    toSel.value = monthKeys[monthKeys.length - 1];

    function ensureOption(sel, key) {
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === key) return;
      }
      var opt = document.createElement("option");
      opt.value = key;
      opt.textContent = S.monthLabelShort(key);
      sel.appendChild(opt);
    }
    function markPresets() {
      var ranges = { cur: [active, active], "3m": [active, S.addMonths(active, 2)],
        "6m": [active, S.addMonths(active, 5)], all: [monthKeys[0], monthKeys[monthKeys.length - 1]] };
      presets.querySelectorAll("[data-ics-preset]").forEach(function (b) {
        var r = ranges[b.getAttribute("data-ics-preset")];
        b.classList.toggle("is-selected", r[0] === fromSel.value && r[1] === toSel.value);
      });
    }
    function updateCount() {
      var items = ical.collectUnpaid(db(), { fromKey: fromSel.value, toKey: toSel.value });
      var total = items.reduce(function (s, e) { return s + e.amount; }, 0);
      countEl.textContent = items.length === 0
        ? "Nenhuma conta no período."
        : items.length + (items.length === 1 ? " conta no período" : " contas no período") +
          " · Total " + S.fmtMoney(total, db().settings.privacyHidden);
      exportBtn.disabled = !items.length;
      exportBtn.textContent = items.length
        ? "Exportar " + items.length + (items.length === 1 ? " conta" : " contas")
        : "Nada para exportar";
      markPresets();
    }
    presets.addEventListener("click", function (event) {
      var btn = event.target.closest("[data-ics-preset]");
      if (!btn) return;
      var preset = btn.getAttribute("data-ics-preset");
      var ranges = { cur: [active, active], "3m": [active, S.addMonths(active, 2)],
        "6m": [active, S.addMonths(active, 5)], all: [monthKeys[0], monthKeys[monthKeys.length - 1]] };
      var r = ranges[preset];
      ensureOption(fromSel, r[0]);
      ensureOption(toSel, r[1]);
      fromSel.value = r[0];
      toSel.value = r[1] < r[0] ? r[0] : r[1];
      updateCount();
    });
    fromSel.addEventListener("change", function () {
      if (toSel.value < fromSel.value) toSel.value = fromSel.value;
      updateCount();
    });
    toSel.addEventListener("change", function () {
      if (toSel.value < fromSel.value) fromSel.value = toSel.value;
      updateCount();
    });
    exportBtn.addEventListener("click", function () {
      var items = ical.collectUnpaid(db(), { fromKey: fromSel.value, toKey: toSel.value });
      if (!items.length) return;
      var stamp = todayFileStamp();
      storage.downloadFile(
        "cashflow-contas-" + stamp + ".ics",
        ical.buildICS(items, { hide: db().settings.privacyHidden, stamp: stamp }),
        "text/calendar"
      );
      ctx.closeModal();
      ctx.toast(items.length + (items.length === 1 ? " conta exportada" : " contas exportadas") +
        ". Importe no Google Calendar (PC: Configurações → Importar e exportar).", "ok");
    });

    updateCount();
  }

  /** Agenda do Google: abre o modal com filtro de período e exporta. */
  function handleExportICS() {
    openICSExportModal();
  }

  function handleExportCSV() {
    // CSV compartilhado da Etapa 04 (BOM, ";", pt-BR) — mesmo utilitário do Fluxo de Caixa.
    if (window.CashFlow.exportCSV) {
      window.CashFlow.exportCSV(db().settings.activeMonth);
    }
    ctx.toast("CSV exportado.", "ok");
  }

  function handleImportFile(event) {
    var file = event.target.files && event.target.files[0];
    event.target.value = ""; // permite importar o mesmo arquivo de novo
    if (!file) return;

    var reader = new FileReader();
    reader.onload = function () {
      var result = storage.importJSON(String(reader.result || ""));
      if (!result.ok) {
        ctx.toast(result.error, "error");
        return;
      }
      var imported = S.normalizeState(result.data);
      var summary = storage.summarize(imported);
      var row = function (label, value) {
        return '<div class="import-summary__row"><span>' + label + '</span><strong>' + value + '</strong></div>';
      };
      var html =
        '<div class="modal-card__head">' +
          '<div><h2 class="modal-card__title">Importar backup</h2>' +
          '<p class="modal-card__sub">Confira o conteúdo do arquivo antes de confirmar.</p></div>' +
          '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + '</button>' +
        '</div>' +
        '<div class="modal-card__body">O backup contém:' +
          '<div class="import-summary" style="margin-top:12px;">' +
            row("Categorias", summary.categories) +
            row("Meses", summary.months) +
            row("Receitas padrão mensais", summary.recurringRevenues) +
            row("Despesas recorrentes", summary.recurringExpenses) +
            row("Receitas lançadas", summary.revenues) +
            row("Despesas lançadas", summary.expenses) +
          '</div>' +
          '<p style="margin-top:12px;">Importar substituirá <strong>todos</strong> os dados atuais. Deseja continuar?</p>' +
        '</div>' +
        '<div class="modal-card__actions">' +
          '<button class="btn btn-secondary" data-modal-close>Cancelar</button>' +
          '<button class="btn btn-primary" id="btnConfirmImport">Substituir e importar</button>' +
        '</div>';
      ctx.openModal(html, { wide: false });
      document.getElementById("btnConfirmImport").addEventListener("click", function () {
        ctx.replaceData(imported);
        ctx.closeModal();
        ctx.toast("Backup importado com sucesso.", "ok");
      });
    };
    reader.onerror = function () {
      ctx.toast("Não foi possível ler o arquivo selecionado.", "error");
    };
    reader.readAsText(file);
  }

  function handleResetAll() {
    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Zerar todos os dados</h2>' +
        '<p class="modal-card__sub">Esta ação apaga categorias, receitas, despesas e todo o histórico. Não pode ser desfeita.</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + '</button>' +
      '</div>' +
      '<div class="modal-card__body">' +
        '<p>Para confirmar, digite <strong>ZERAR</strong> no campo abaixo:</p>' +
        '<div class="form-field"><input class="input zera-input" id="resetConfirmInput" type="text" placeholder="ZERAR" autocomplete="off" maxlength="10" /></div>' +
      '</div>' +
      '<div class="modal-card__actions">' +
        '<button class="btn btn-secondary" data-modal-close>Cancelar</button>' +
        '<button class="btn btn-danger" id="btnConfirmReset" disabled>Apagar tudo</button>' +
      '</div>';
    ctx.openModal(html, { wide: false });

    var input = document.getElementById("resetConfirmInput");
    var confirmBtn = document.getElementById("btnConfirmReset");
    input.addEventListener("input", function () {
      confirmBtn.disabled = input.value.trim().toUpperCase() !== "ZERAR";
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !confirmBtn.disabled) {
        event.preventDefault();
        confirmBtn.click();
      }
    });
    confirmBtn.addEventListener("click", function () {
      storage.resetAll();
      ctx.replaceData(S.createEmptyState());
      ctx.closeModal();
      ctx.toast("Todos os dados foram apagados. Começando do zero.", "ok");
    });
    setTimeout(function () { input.focus(); }, 30);
  }

  /* ------------------------------------------------------------ Render */
  function render(context) {
    ctx = context;
    buildPalette($("catPalette"), selectedColor, paletteHandler);
    renderCategories();
    renderRecurringRevenues();
    renderCloseMonthCard();
    renderThemeCard();
    if (window.CashFlow.notify && window.CashFlow.notify.renderCard) {
      window.CashFlow.notify.renderCard();
    }
    if (window.CashFlow.pwa && window.CashFlow.pwa.renderCard) {
      window.CashFlow.pwa.renderCard();
    }
  }

  function paletteHandler(color) {
    selectedColor = color;
    buildPalette($("catPalette"), selectedColor, paletteHandler);
  }

  /* -------------------------------------------------------------- Ligações */
  function bind(getContext) {
    ctx = getContext();

    var form = $("categoryForm");
    if (form) form.addEventListener("submit", handleAddCategory);

    var list = $("categoryList");
    if (list) list.addEventListener("click", handleCategoryListClick);

    var recurList = $("recurringRevenueList");
    if (recurList) {
      recurList.addEventListener("change", handleRecurringListChange);
      recurList.addEventListener("click", handleRecurringListClick);
    }

    var btnNewRecur = $("btnNewRecurringRevenue");
    if (btnNewRecur) {
      btnNewRecur.addEventListener("click", function () { openRecurringRevenueModal(null); });
    }

    var toggle = $("autoCloseToggle");
    var themeSeg = $("themeSeg");
    if (themeSeg) themeSeg.addEventListener("click", handleThemeClick);

    if (toggle) toggle.addEventListener("change", handleAutoCloseChange);

    var balanceInput = $("initialSavedBalanceInput");
    if (balanceInput) balanceInput.addEventListener("change", handleInitialBalanceChange);

    var closeBtn = $("btnCloseMonth");
    if (closeBtn) closeBtn.addEventListener("click", handleCloseMonthClick);

    var btnExport = $("btnExportJSON");
    if (btnExport) btnExport.addEventListener("click", handleExportJSON);

    var btnICS = $("btnExportICS");
    if (btnICS) btnICS.addEventListener("click", handleExportICS);

    var btnImport = $("btnImportJSON");
    var fileInput = $("importFileInput");
    if (btnImport && fileInput) {
      btnImport.addEventListener("click", function () { fileInput.click(); });
    }
    if (fileInput) fileInput.addEventListener("change", handleImportFile);

    var btnCSV = $("btnExportCSV");
    if (btnCSV) btnCSV.addEventListener("click", handleExportCSV);

    var btnReset = $("btnResetAll");
    if (btnReset) btnReset.addEventListener("click", handleResetAll);
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.uiSettings = {
    PALETTE: PALETTE,
    bind: bind,
    render: render,
    buildPalette: buildPalette,
    handleExportJSON: handleExportJSON,
    handleExportICS: handleExportICS,
    handleExportCSV: handleExportCSV,
    isCustomColor: isCustomColor
  };
})();
