/* ============================================================================
   CASHFLOW — MODAIS (js/modals.js)
   ----------------------------------------------------------------------------
   - Popup completo de detalhes/edição da despesa (ref-popup-despesa.png)
   - Nova Transação com abas Despesa | Receita | Parcelamento (Etapa 03)
   - Modal de receitas do mês (clique no KPI Receita Total)
   - Busca global em todos os meses (nome/observações)
   - Sininho: popover de atrasadas + vencendo em até 3 dias
   - Aviso de recálculo do Saldo Economizado ao mexer em mês fechado
   O "Desfazer" (toast 5s) é fornecido pelo app via ctx.toastUndo().
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var ctx = null;
  var ICON_X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  var ICON_TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/></svg>';
  var ICON_PENCIL = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
  var ICON_CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';

  function db() { return ctx.getDB(); }
  function money(v) { return S.fmtMoney(v, db().settings.privacyHidden); }
  function moneyShort(v) { return S.fmtMoneyShort(v, db().settings.privacyHidden); }
  function $(id) { return document.getElementById(id); }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function yesterdayISO() {
    var d = new Date();
    d.setDate(d.getDate() - 1);
    return d.getFullYear() + "-" + S.pad2(d.getMonth() + 1) + "-" + S.pad2(d.getDate());
  }

  function findExpense(monthKey, id) {
    var month = S.getMonth(db(), monthKey);
    if (!month) return null;
    return (month.expenses || []).filter(function (e) { return e.id === id; })[0] || null;
  }

  function findRevenue(monthKey, id) {
    var month = S.getMonth(db(), monthKey);
    if (!month) return null;
    return (month.revenues || []).filter(function (r) { return r.id === id; })[0] || null;
  }

  function isClosed(monthKey) {
    var m = S.getMonth(db(), monthKey);
    return !!m && m.status === "closed";
  }

  /**
   * Mexer em mês fechado: o aviso é discreto e inline no próprio editor
   * (.closed-month-warning), para não trocar de modal e perder o formulário.
   * Esta função apenas mantém a API: retorna true (o aviso já foi exibido).
   */
  function confirmIfClosed(monthKey) {
    void monthKey;
    return Promise.resolve(true);
  }

  function closedWarningHTML(monthKey) {
    if (!isClosed(monthKey)) return "";
    return '<div class="closed-month-warning">Mês fechado — ao salvar, o <strong>Saldo Economizado será recalculado automaticamente</strong>.</div>';
  }

  function deleteConfirmBody(name, value, monthKey) {
    return "Deseja excluir \"" + S.escapeHtml(name) + "\" (" + money(value) + ") de " +
      S.monthLabelLong(monthKey) + "?" +
      (isClosed(monthKey) ? "<br/><br/>O mês está fechado: o <strong>Saldo Economizado será recalculado</strong> automaticamente." : "");
  }

  /* ============================================================ EDITOR DE DESPESA */
  function expenseEditorHTML(prefix, exp, monthKey, opts) {
    opts = opts || {};
    var isCreate = !exp;
    var revenue = S.monthTotalsByKey(db(), monthKey).revenues;
    var cat = exp ? S.categoryById(db(), exp.categoryId) : S.NO_CATEGORY;

    var catOptions = '<option value="">Sem categoria</option>' + db().categories.map(function (c) {
      var sel = exp && exp.categoryId === c.id ? " selected" : "";
      return '<option value="' + c.id + '"' + sel + ">" + S.escapeHtml(c.name) + "</option>";
    }).join("");

    var initialStatus = isCreate ? "pending" : S.expenseDisplayStatus(exp);
    var segBtn = function (mode, label, icon) {
      return '<button type="button" class="seg-btn' + (initialStatus === mode ? " is-selected" : "") +
        '" data-seg="' + mode + '">' + label + (icon || "") + "</button>";
    };

    var amountVal = isCreate ? "" : S.fmtMoney(exp.amount);
    var pct = isCreate || revenue <= 0 ? 0 : S.safePercent(exp.amount, revenue);

    return '<div class="form-error" id="' + prefix + 'Error" hidden></div>' +
      '<form id="' + prefix + 'Form" novalidate>' +
        '<div class="expense-popup-grid">' +
          '<div class="expense-popup-col">' +
            '<div class="form-field"><label for="' + prefix + 'Name">Nome da Despesa</label>' +
              '<input class="input" id="' + prefix + 'Name" type="text" placeholder="Ex.: Aluguel" maxlength="70" value="' +
                (isCreate ? "" : S.escapeHtml(exp.name)) + '" /></div>' +
            '<div class="form-field"><label for="' + prefix + 'Category">Categoria</label>' +
              '<div class="select-with-dot"><span class="dot" id="' + prefix + 'CatDot" style="background:' +
                S.escapeHtml(cat.color) + '"></span>' +
                '<select class="input" id="' + prefix + 'Category">' + catOptions + "</select></div></div>" +
            '<div class="form-field"><label for="' + prefix + 'Amount">Valor (R$)</label>' +
              '<input class="input" id="' + prefix + 'Amount" type="text" inputmode="decimal" placeholder="R$ 0,00" value="' + amountVal + '" /></div>' +
            '<div class="form-field"><label for="' + prefix + 'DueDate">Data de Vencimento</label>' +
              '<input class="input" id="' + prefix + 'DueDate" type="date" value="' +
                (isCreate ? S.monthDateString(monthKey, 10) : (exp.dueDate || "")) + '" /></div>' +
          "</div>" +
          '<div class="expense-popup-col">' +
            '<div class="form-field"><label>Status do Pagamento</label>' +
              '<div class="seg-group" id="' + prefix + 'StatusSeg">' +
                segBtn("paid", "Pago", " " + ICON_CHECK) +
                segBtn("pending", "Pendente") +
                segBtn("overdue", "Atrasado") +
              "</div></div>" +
            '<div class="form-field"><label for="' + prefix + 'PaymentDate">Data do Pagamento</label>' +
              '<input class="input" id="' + prefix + 'PaymentDate" type="date" value="' +
                (exp && exp.paymentDate ? exp.paymentDate : "") + '"' +
                (initialStatus === "paid" ? "" : " disabled") + " /></div>" +
            '<div class="field-row expense-recurring-row"><span>Repetir automaticamente todo mês (Recorrente)</span>' +
              '<label class="switch"><input type="checkbox" id="' + prefix + 'Recurring"' +
                (exp && exp.recurringId ? " checked" : "") +
                ' /><span class="switch__track"></span></label></div>' +
            '<div class="form-field"><label for="' + prefix + 'Notes">Observações</label>' +
              '<textarea class="input" id="' + prefix + 'Notes" rows="3" maxlength="300" placeholder="Observações sobre esta despesa...">' +
                (isCreate ? "" : S.escapeHtml(exp.notes || "")) + "</textarea></div>" +
          "</div>" +
        "</div>" +
        '<div class="proportion"><span>Proporção no Orçamento:</span>' +
          '<div class="proportion-track"><div class="proportion-fill" id="' + prefix + 'PropFill" style="width:' +
            Math.min(100, pct) + "%;background:" + S.escapeHtml(cat.color) + ';"></div></div>' +
          '<strong id="' + prefix + 'PropText">' +
            (revenue > 0 ? S.fmtPercent(pct) + " da Receita Total" : "— da Receita Total") + "</strong></div>" +
        '<div class="modal-card__actions modal-card__actions--spread">' +
          (opts.showDelete
            ? '<button class="btn btn-danger-outline btn-sm" type="button" id="' + prefix + 'DeleteBtn">' + ICON_TRASH + " Excluir Despesa</button>"
            : "<span></span>") +
          '<span class="modal-actions-right">' +
            '<button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>' +
            '<button class="btn btn-primary" type="submit" id="' + prefix + 'SaveBtn">' +
              (isCreate ? "Adicionar Despesa" : ICON_CHECK + " Salvar Alterações") + "</button>" +
          "</span>" +
        "</div>" +
      "</form>";
  }

  function mountExpenseEditor(prefix, monthKey, handlers) {
    var form = $(prefix + "Form");
    if (!form) return;
    var errorBox = $(prefix + "Error");
    var nameEl = $(prefix + "Name");
    var catEl = $(prefix + "Category");
    var amountEl = $(prefix + "Amount");
    var dueEl = $(prefix + "DueDate");
    var payEl = $(prefix + "PaymentDate");
    var notesEl = $(prefix + "Notes");
    var recurEl = $(prefix + "Recurring");
    var segWrap = $(prefix + "StatusSeg");
    var dotEl = $(prefix + "CatDot");
    var fillEl = $(prefix + "PropFill");
    var propTextEl = $(prefix + "PropText");
    var revenue = S.monthTotalsByKey(db(), monthKey).revenues;

    function currentSeg() {
      var btn = segWrap.querySelector(".seg-btn.is-selected");
      return btn ? btn.getAttribute("data-seg") : "pending";
    }
    function setSeg(mode) {
      segWrap.querySelectorAll(".seg-btn").forEach(function (b) {
        b.classList.toggle("is-selected", b.getAttribute("data-seg") === mode);
      });
      if (mode === "paid") {
        payEl.disabled = false;
        payEl.value = S.todayISO();
      } else {
        payEl.disabled = true;
        if (mode === "overdue" && dueEl.value && dueEl.value >= S.todayISO()) {
          dueEl.value = yesterdayISO();
        }
      }
    }
    segWrap.querySelectorAll(".seg-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { setSeg(btn.getAttribute("data-seg")); });
    });

    function updateProportion() {
      var cat = S.categoryById(db(), catEl.value || null);
      if (dotEl) dotEl.style.background = cat.color;
      var amount = S.parseMoneyInput(amountEl.value);
      var pct = isFinite(amount) && revenue > 0 ? S.safePercent(amount, revenue) : 0;
      if (fillEl) {
        fillEl.style.width = Math.min(100, pct) + "%";
        fillEl.style.background = cat.color;
      }
      if (propTextEl) {
        propTextEl.textContent = revenue > 0
          ? S.fmtPercent(pct) + " da Receita Total"
          : "— da Receita Total";
      }
    }
    catEl.addEventListener("change", updateProportion);
    amountEl.addEventListener("input", updateProportion);
    updateProportion();

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var name = nameEl.value.trim();
      var amount = S.parseMoneyInput(amountEl.value);
      var mode = currentSeg();
      function showError(msg) { errorBox.textContent = msg; errorBox.hidden = false; }
      errorBox.hidden = true;
      if (!name) { showError("Digite o nome da despesa."); nameEl.focus(); return; }
      if (!isFinite(amount) || amount <= 0) { showError("Digite um valor válido maior que zero."); amountEl.focus(); return; }
      if (!dueEl.value) { showError("Escolha a data de vencimento."); dueEl.focus(); return; }
      var status = mode === "paid" ? "paid" : "pending";
      if (status === "paid" && !payEl.value) payEl.value = S.todayISO();
      handlers.onSave({
        name: name,
        categoryId: catEl.value || null,
        amount: amount,
        dueDate: dueEl.value,
        status: status,
        paymentDate: status === "paid" ? (payEl.value || S.todayISO()) : null,
        notes: notesEl.value.trim(),
        recurring: recurEl.checked
      });
    });

    var deleteBtn = $(prefix + "DeleteBtn");
    if (deleteBtn && handlers.onDelete) {
      deleteBtn.addEventListener("click", handlers.onDelete);
    }
  }

  /** Liga/desliga a recorrência de uma despesa (cria/atualiza/remove o modelo). */
  function applyRecurringLink(expense, data, monthKey) {
    var dueDay = parseInt(String(data.dueDate || "").split("-")[2], 10) || 1;
    if (data.recurring) {
      if (!expense.recurringId) {
        var id = S.uid("rec-exp");
        db().recurringExpenses.push({
          id: id, name: data.name, categoryId: data.categoryId, amount: data.amount,
          dayOfMonth: dueDay, active: true, startMonth: monthKey, notes: data.notes
        });
        expense.recurringId = id;
      } else {
        db().recurringExpenses.forEach(function (r) {
          if (r.id === expense.recurringId) {
            r.name = data.name; r.categoryId = data.categoryId; r.amount = data.amount;
            r.dayOfMonth = dueDay; r.notes = data.notes; r.active = true;
          }
        });
      }
    } else if (expense.recurringId) {
      var rid = expense.recurringId;
      db().recurringExpenses = db().recurringExpenses.filter(function (r) { return r.id !== rid; });
      expense.recurringId = null;
    }
  }

  function deleteExpenseWithUndo(monthKey, expenseId) {
    var month = S.ensureMonth(db(), monthKey);
    var index = month.expenses.findIndex(function (e) { return e.id === expenseId; });
    if (index < 0) return;
    var snapshot = clone(month.expenses[index]);
    month.expenses.splice(index, 1);
    if (ctx.getSelectedExpenseId && ctx.getSelectedExpenseId() === expenseId && ctx.setSelectedExpense) {
      ctx.setSelectedExpense(null);
    }
    ctx.save();
    ctx.closeModal();
    ctx.toastUndo("Despesa excluída.", function () {
      var m = S.ensureMonth(db(), monthKey);
      m.expenses.splice(Math.min(index, m.expenses.length), 0, snapshot);
      ctx.save();
      ctx.refresh();
    });
    ctx.refresh();
  }

  /* ------------------------------------------------------ Popup da despesa */
  function openExpenseEditor(expenseOrId, monthKey) {
    var data = db();
    monthKey = monthKey || data.settings.activeMonth;
    S.ensureMonth(data, monthKey);
    var exp = null;
    if (typeof expenseOrId === "string") exp = findExpense(monthKey, expenseOrId);
    else if (expenseOrId) exp = expenseOrId;
    var isCreate = !exp;
    var cat = exp ? S.categoryById(data, exp.categoryId) : S.NO_CATEGORY;
    var revenue = S.monthTotalsByKey(data, monthKey).revenues;

    var subtitle = isCreate
      ? "Nova despesa em " + S.monthLabelLong(monthKey)
      : money(exp.amount) + " · Ocupa " +
        (revenue > 0 ? S.fmtPercent(S.safePercent(exp.amount, revenue)) : "—") +
        " da receita total (" + money(revenue) + ")";

    var html =
      '<div class="modal-card__head">' +
        '<span class="popup-chip"><span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
          S.escapeHtml(cat.name) + "</span>" +
        '<div class="popup-title-wrap">' +
          '<h2 class="modal-card__title">' +
            (isCreate ? "Nova Despesa" : "Detalhes da Despesa: " + S.escapeHtml(exp.name)) + "</h2>" +
          '<p class="modal-card__sub">' + subtitle + "</p>" +
        "</div>" +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      closedWarningHTML(monthKey) +
      expenseEditorHTML("expPop", exp, monthKey, { showDelete: !isCreate });

    ctx.openModal(html, { wide: true });

    mountExpenseEditor("expPop", monthKey, {
      onSave: function (entry) {
        confirmIfClosed(monthKey).then(function (ok) {
          if (!ok) return;
          var month = S.ensureMonth(db(), monthKey);
          if (isCreate) {
            var created = {
              id: S.uid("exp"), name: entry.name, categoryId: entry.categoryId,
              amount: entry.amount, dueDate: entry.dueDate, status: entry.status,
              paymentDate: entry.paymentDate, notes: entry.notes, recurringId: null,
              installmentPlanId: null, installmentNumber: null, totalInstallments: null,
              isOverridden: false
            };
            month.expenses.push(created);
            applyRecurringLink(created, entry, monthKey);
            ctx.save();
            ctx.closeModal();
            ctx.toast("Despesa \"" + entry.name + "\" adicionada.", "ok");
          } else {
            exp.name = entry.name;
            exp.categoryId = entry.categoryId;
            exp.amount = entry.amount;
            exp.dueDate = entry.dueDate;
            exp.status = entry.status;
            exp.paymentDate = entry.paymentDate;
            exp.notes = entry.notes;
            applyRecurringLink(exp, entry, monthKey);
            ctx.save();
            ctx.closeModal();
            ctx.toast("Despesa atualizada.", "ok");
          }
          ctx.refresh();
        });
      },
      onDelete: function () {
        if (isCreate || !exp) return;
        ctx.confirm({
          title: "Excluir despesa",
          body: deleteConfirmBody(exp.name, exp.amount, monthKey),
          confirmText: "Excluir despesa",
          danger: true
        }).then(function (ok) {
          if (ok) deleteExpenseWithUndo(monthKey, exp.id);
        });
      }
    });

    setTimeout(function () {
      var input = $("expPopName");
      if (input) { input.focus(); input.select(); }
    }, 30);
  }

  /* ============================================================ EDITOR DE RECEITA */
  function revenueEditorHTML(prefix, rev, monthKey, opts) {
    opts = opts || {};
    var isCreate = !rev;
    var now = new Date();
    var defaultDay = rev ? (rev.dayOfMonth || 1)
      : (monthKey === S.currentMonthKey() ? S.clampDay(monthKey, now.getDate()) : S.clampDay(monthKey, 1));
    return '<div class="form-error" id="' + prefix + 'Error" hidden></div>' +
      '<form id="' + prefix + 'Form" novalidate>' +
        '<div class="form-field"><label for="' + prefix + 'Name">Nome da receita</label>' +
          '<input class="input" id="' + prefix + 'Name" type="text" placeholder="Ex.: Salário" maxlength="60" value="' +
            (isCreate ? "" : S.escapeHtml(rev.name)) + '" /></div>' +
        '<div class="form-row-2">' +
          '<div class="form-field"><label for="' + prefix + 'Amount">Valor (R$)</label>' +
            '<input class="input" id="' + prefix + 'Amount" type="text" inputmode="decimal" placeholder="R$ 0,00" value="' +
              (isCreate ? "" : S.fmtMoney(rev.amount)) + '" /></div>' +
          '<div class="form-field"><label for="' + prefix + 'Day">Dia (1–31)</label>' +
            '<input class="input" id="' + prefix + 'Day" type="number" min="1" max="31" step="1" value="' + defaultDay + '" /></div>' +
        "</div>" +
        '<div class="modal-card__actions modal-card__actions--spread">' +
          (opts.showDelete && rev
            ? '<button class="btn btn-danger-outline btn-sm" type="button" id="' + prefix + 'DeleteBtn">' + ICON_TRASH + " Excluir Receita</button>"
            : "<span></span>") +
          '<span class="modal-actions-right">' +
            '<button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>' +
            '<button class="btn btn-primary" type="submit">' +
              (isCreate ? "Adicionar receita" : ICON_CHECK + " Salvar Alterações") + "</button>" +
          "</span>" +
        "</div>" +
      "</form>";
  }

  function mountRevenueEditor(prefix, monthKey, handlers) {
    var form = $(prefix + "Form");
    if (!form) return;
    var errorBox = $(prefix + "Error");
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var name = $(prefix + "Name").value.trim();
      var amount = S.parseMoneyInput($(prefix + "Amount").value);
      var day = parseInt($(prefix + "Day").value, 10);
      function showError(msg) { errorBox.textContent = msg; errorBox.hidden = false; }
      errorBox.hidden = true;
      if (!name) { showError("Digite o nome da receita."); return; }
      if (!isFinite(amount) || amount <= 0) { showError("Digite um valor válido maior que zero."); return; }
      if (!isFinite(day) || day < 1 || day > 31) { showError("O dia deve estar entre 1 e 31."); return; }
      handlers.onSave({ name: name, amount: amount, dayOfMonth: S.clampDay(monthKey, day) });
    });
    var deleteBtn = $(prefix + "DeleteBtn");
    if (deleteBtn && handlers.onDelete) deleteBtn.addEventListener("click", handlers.onDelete);
  }

  function deleteRevenueWithUndo(monthKey, revenueId) {
    var month = S.ensureMonth(db(), monthKey);
    var index = month.revenues.findIndex(function (r) { return r.id === revenueId; });
    if (index < 0) return;
    var snapshot = clone(month.revenues[index]);
    month.revenues.splice(index, 1);
    ctx.save();
    ctx.closeModal();
    ctx.toastUndo("Receita excluída.", function () {
      var m = S.ensureMonth(db(), monthKey);
      m.revenues.splice(Math.min(index, m.revenues.length), 0, snapshot);
      ctx.save();
      ctx.refresh();
    });
    ctx.refresh();
  }

  function openRevenueEditor(revenueOrId, monthKey) {
    var data = db();
    monthKey = monthKey || data.settings.activeMonth;
    S.ensureMonth(data, monthKey);
    var rev = null;
    if (typeof revenueOrId === "string") rev = findRevenue(monthKey, revenueOrId);
    else if (revenueOrId) rev = revenueOrId;
    var isCreate = !rev;

    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">' + (isCreate ? "Adicionar receita" : "Editar receita") + "</h2>" +
        '<p class="modal-card__sub">Em ' + S.monthLabelLong(monthKey) + "</p></div>" +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      closedWarningHTML(monthKey) +
      revenueEditorHTML("revPop", rev, monthKey, { showDelete: !isCreate });

    ctx.openModal(html);
    mountRevenueEditor("revPop", monthKey, {
      onSave: function (entry) {
        confirmIfClosed(monthKey).then(function (ok) {
          if (!ok) return;
          var month = S.ensureMonth(db(), monthKey);
          if (isCreate) {
            month.revenues.push({
              id: S.uid("rev"), name: entry.name, amount: entry.amount,
              dayOfMonth: entry.dayOfMonth, recurringId: null,
              date: S.monthDateString(monthKey, entry.dayOfMonth)
            });
            ctx.toast("Receita \"" + entry.name + "\" adicionada.", "ok");
          } else {
            rev.name = entry.name;
            rev.amount = entry.amount;
            rev.dayOfMonth = entry.dayOfMonth;
            rev.date = S.monthDateString(monthKey, entry.dayOfMonth);
            ctx.toast("Receita atualizada.", "ok");
          }
          month.revenues.sort(function (a, b) {
            return String(a.date || "").localeCompare(String(b.date || ""));
          });
          ctx.save();
          ctx.closeModal();
          ctx.refresh();
        });
      },
      onDelete: function () {
        if (isCreate || !rev) return;
        ctx.confirm({
          title: "Excluir receita",
          body: deleteConfirmBody(rev.name, rev.amount, monthKey),
          confirmText: "Excluir receita",
          danger: true
        }).then(function (ok) {
          if (ok) deleteRevenueWithUndo(monthKey, rev.id);
        });
      }
    });
    setTimeout(function () {
      var input = $("revPopName");
      if (input) { input.focus(); if (!isCreate) input.select(); }
    }, 30);
  }

  /* ------------------------------------------- Modal de receitas do mês */
  function openMonthRevenues(monthKey) {
    var data = db();
    monthKey = monthKey || data.settings.activeMonth;
    var month = S.ensureMonth(data, monthKey);
    var total = S.monthTotals(month).revenues;

    var rows;
    if (!month.revenues.length) {
      rows = '<div class="empty-state empty-state--compact">' +
        '<p class="empty-state__title" style="margin-top:0;">Nenhuma receita em ' + S.monthLabelLong(monthKey) + "</p>" +
        '<p class="empty-state__text">Adicione a primeira receita do mês.</p></div>';
    } else {
      rows = month.revenues.map(function (rev) {
        return '<div class="mini-row">' +
          '<span class="mini-row__grow"><span class="mini-row__name">' + S.escapeHtml(rev.name) + "</span> " +
          '<span class="mini-row__meta">· ' + S.formatDateBR(rev.date) + "</span></span>" +
          '<span class="mini-row__amount">' + money(rev.amount) + "</span>" +
          '<button class="row-icon-btn" data-rev-edit="' + rev.id + '" title="Editar receita" aria-label="Editar receita">' + ICON_PENCIL + "</button>" +
          '<button class="row-icon-btn row-icon-btn--danger" data-rev-delete="' + rev.id + '" title="Excluir receita" aria-label="Excluir receita">' + ICON_TRASH + "</button>" +
        "</div>";
      }).join("");
    }

    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Receitas de ' + S.monthLabelLong(monthKey) + "</h2>" +
        '<p class="modal-card__sub">Total: ' + money(total) + "</p></div>" +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      '<div id="monthRevenuesList">' + rows + "</div>" +
      '<div class="modal-card__actions">' +
        '<button class="btn btn-secondary" data-modal-close>Fechar</button>' +
        '<button class="btn btn-primary" id="btnAddRevenueInMonth">+ Adicionar Receita</button>' +
      "</div>";
    ctx.openModal(html);

    var listEl = $("monthRevenuesList");
    listEl.addEventListener("click", function (event) {
      var editBtn = event.target.closest("[data-rev-edit]");
      if (editBtn) {
        openRevenueEditor(editBtn.getAttribute("data-rev-edit"), monthKey);
        return;
      }
      var delBtn = event.target.closest("[data-rev-delete]");
      if (delBtn) {
        var rev = findRevenue(monthKey, delBtn.getAttribute("data-rev-delete"));
        if (!rev) return;
        ctx.confirm({
          title: "Excluir receita",
          body: deleteConfirmBody(rev.name, rev.amount, monthKey),
          confirmText: "Excluir receita",
          danger: true
        }).then(function (ok) {
          if (ok) deleteRevenueWithUndo(monthKey, rev.id);
        });
      }
    });
    $("btnAddRevenueInMonth").addEventListener("click", function () {
      openRevenueEditor(null, monthKey);
    });
  }

  /* ====================================================== NOVA TRANSAÇÃO (abas) */
  function openNewTransaction() {
    var data = db();
    var monthKey = data.settings.activeMonth;
    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Nova Transação</h2>' +
        '<p class="modal-card__sub">Em ' + S.monthLabelLong(monthKey) + "</p></div>" +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      '<div class="tx-tabs" role="tablist">' +
        '<button type="button" class="tx-tab is-active" data-tx-tab="expense">Despesa</button>' +
        '<button type="button" class="tx-tab" data-tx-tab="revenue">Receita</button>' +
        '<button type="button" class="tx-tab" data-tx-tab="installment" disabled title="Parcelamento chega na Etapa 03">Parcelamento <span class="tx-tab__soon">Etapa 03</span></button>' +
      "</div>" +
      '<div id="txExpensePanel">' + expenseEditorHTML("txExp", null, monthKey, { showDelete: false }) + "</div>" +
      closedWarningHTML(monthKey) +
      '<div id="txRevenuePanel" hidden style="margin-top:16px;">' +
        revenueEditorHTML("txRev", null, monthKey, { showDelete: false }) + "</div>";

    ctx.openModal(html, { wide: true });

    document.querySelectorAll("[data-tx-tab]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        if (tab.disabled) return;
        document.querySelectorAll("[data-tx-tab]").forEach(function (t) {
          t.classList.toggle("is-active", t === tab);
        });
        var which = tab.getAttribute("data-tx-tab");
        $("txExpensePanel").hidden = which !== "expense";
        $("txRevenuePanel").hidden = which !== "revenue";
      });
    });

    mountExpenseEditor("txExp", monthKey, {
      onSave: function (entry) {
        confirmIfClosed(monthKey).then(function (ok) {
          if (!ok) return;
          var month = S.ensureMonth(db(), monthKey);
          var created = {
            id: S.uid("exp"), name: entry.name, categoryId: entry.categoryId,
            amount: entry.amount, dueDate: entry.dueDate, status: entry.status,
            paymentDate: entry.paymentDate, notes: entry.notes, recurringId: null,
            installmentPlanId: null, installmentNumber: null, totalInstallments: null,
            isOverridden: false
          };
          month.expenses.push(created);
          applyRecurringLink(created, entry, monthKey);
          ctx.save();
          ctx.closeModal();
          ctx.toast("Despesa \"" + entry.name + "\" adicionada.", "ok");
          ctx.refresh();
        });
      }
    });

    mountRevenueEditor("txRev", monthKey, {
      onSave: function (entry) {
        confirmIfClosed(monthKey).then(function (ok) {
          if (!ok) return;
          var month = S.ensureMonth(db(), monthKey);
          month.revenues.push({
            id: S.uid("rev"), name: entry.name, amount: entry.amount,
            dayOfMonth: entry.dayOfMonth, recurringId: null,
            date: S.monthDateString(monthKey, entry.dayOfMonth)
          });
          ctx.save();
          ctx.closeModal();
          ctx.toast("Receita \"" + entry.name + "\" adicionada.", "ok");
          ctx.refresh();
        });
      }
    });

    setTimeout(function () {
      var input = $("txExpName");
      if (input) input.focus();
    }, 30);
  }

  /* ============================================================ BUSCA GLOBAL */
  var searchResults = [];

  function openSearch() {
    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">Buscar</h2>' +
        '<p class="modal-card__sub">Nome ou observação, em todos os meses.</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      '<div class="form-field"><input class="input" id="searchInput" type="text" placeholder="Buscar por nome ou observação..." autocomplete="off" /></div>' +
      '<div class="search-results" id="searchResults"><p class="card-subtitle">Digite para buscar em todo o CashFlow.</p></div>';
    ctx.openModal(html);

    var input = $("searchInput");
    var box = $("searchResults");

    function collect(query) {
      var q = query.trim().toLowerCase();
      var results = [];
      if (!q) return results;
      function has(text) { return String(text || "").toLowerCase().indexOf(q) >= 0; }
      var data = db();

      Object.keys(data.months).sort().forEach(function (key) {
        var month = data.months[key];
        month.expenses.forEach(function (exp) {
          var cat = S.categoryById(data, exp.categoryId);
          if (has(exp.name) || has(exp.notes) || has(cat.name)) {
            results.push({
              kind: "expense", monthKey: key, id: exp.id, type: "Despesa",
              label: exp.name,
              meta: S.formatDateBR(exp.dueDate) + " · " + moneyShort(exp.amount) + " · " + S.expenseStatusLabel(exp),
              color: cat.color
            });
          }
        });
        month.revenues.forEach(function (rev) {
          if (has(rev.name)) {
            results.push({
              kind: "revenue", monthKey: key, id: rev.id, type: "Receita",
              label: rev.name,
              meta: S.formatDateBR(rev.date) + " · " + money(rev.amount)
            });
          }
        });
      });

      data.categories.forEach(function (cat) {
        if (has(cat.name)) {
          results.push({ kind: "category", type: "Categoria", label: cat.name, meta: "Configurações", color: cat.color });
        }
      });
      data.recurringRevenues.forEach(function (item) {
        if (has(item.name)) {
          results.push({ kind: "tab", tab: "configuracoes", type: "Receita fixa", label: item.name, meta: money(item.amount) + " · todo dia " + S.pad2(item.dayOfMonth || 1) });
        }
      });
      return results.slice(0, 14);
    }

    function renderResults() {
      var query = input.value;
      searchResults = collect(query);
      if (!query.trim()) {
        box.innerHTML = '<p class="card-subtitle">Digite para buscar em todo o CashFlow.</p>';
        return;
      }
      if (!searchResults.length) {
        box.innerHTML = '<p class="card-subtitle">Nada encontrado para "' + S.escapeHtml(query) + '".</p>';
        return;
      }
      box.innerHTML = searchResults.map(function (item, index) {
        var dot = item.color ? '<span class="dot" style="background:' + S.escapeHtml(item.color) + '"></span>' : "";
        return '<button type="button" class="search-result" data-search-index="' + index + '">' + dot +
          '<span class="mini-row__grow"><span class="search-result__type">' + S.escapeHtml(item.type) + "</span><br/>" +
          '<span class="mini-row__name">' + S.escapeHtml(item.label) + "</span> " +
          '<span class="mini-row__meta">· ' + S.escapeHtml(item.meta) + "</span></span>" +
        "</button>";
      }).join("");
      box.querySelectorAll("[data-search-index]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var item = searchResults[parseInt(btn.getAttribute("data-search-index"), 10)];
          if (!item) return;
          ctx.closeModal();
          if (item.kind === "expense") {
            ctx.setActiveMonth(item.monthKey);
            if (ctx.setSelectedExpense) ctx.setSelectedExpense(item.id);
            ctx.switchTab("inicio");
            openExpenseEditor(item.id, item.monthKey);
          } else if (item.kind === "revenue") {
            ctx.setActiveMonth(item.monthKey);
            ctx.switchTab("inicio");
            openMonthRevenues(item.monthKey);
          } else if (item.kind === "category" || item.kind === "tab") {
            ctx.switchTab("configuracoes");
          }
        });
      });
    }

    input.addEventListener("input", renderResults);
    setTimeout(function () { input.focus(); }, 30);
  }

  /* ============================================================ SINO (popover) */
  function closeNotifications() {
    var pop = $("notificationsPopover");
    if (pop) pop.hidden = true;
  }
  function isNotificationsOpen() {
    var pop = $("notificationsPopover");
    return !!pop && !pop.hidden;
  }

  function toggleNotifications() {
    var pop = $("notificationsPopover");
    if (!pop) return;
    if (!pop.hidden) { pop.hidden = true; return; }

    var urgent = S.urgentExpenses(db(), 3);
    var counts = { overdue: 0, soon: 0 };
    urgent.forEach(function (u) {
      if (u.displayStatus === "overdue") counts.overdue++; else counts.soon++;
    });

    var items;
    if (!urgent.length) {
      items = '<div class="empty-state empty-state--compact" style="padding:18px 10px;">' +
        '<p class="empty-state__title" style="margin-top:0;">Nenhum alerta</p>' +
        '<p class="empty-state__text">Nenhuma conta atrasada ou vencendo nos próximos 3 dias.</p></div>';
    } else {
      items = '<div class="alert-list">' + urgent.map(function (u) {
        var exp = u.expense;
        var cat = S.categoryById(db(), exp.categoryId);
        var when = u.displayStatus === "overdue"
          ? "Atrasada · venceu " + S.formatDateBR(exp.dueDate)
          : "Vence " + S.formatDateBR(exp.dueDate);
        return '<button type="button" class="alert-item alert-item--btn" data-notif-month="' + u.monthKey +
          '" data-notif-id="' + exp.id + '">' +
          '<span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
          '<span class="mini-row__grow"><span class="mini-row__name">' + S.escapeHtml(exp.name) + "</span><br/>" +
          '<span class="mini-row__meta">' + when + " · " + S.escapeHtml(cat.name) + "</span></span>" +
          "<strong>" + moneyShort(exp.amount) + "</strong>" +
          (u.displayStatus === "overdue"
            ? '<span class="status-pill status-pill--overdue">Atrasado</span>'
            : '<span class="status-pill">Pendente</span>') +
        "</button>";
      }).join("") + "</div>";
    }

    pop.innerHTML =
      '<div class="notif-pop__head"><div><h3>Alertas</h3>' +
      '<p>' + counts.overdue + (counts.overdue === 1 ? " atrasada" : " atrasadas") + " · " +
      counts.soon + " vencendo em até 3 dias</p></div>" +
      '<button class="row-icon-btn" data-notif-close aria-label="Fechar">' + ICON_X + "</button></div>" +
      '<div class="notif-pop__body">' + items + "</div>";
    pop.hidden = false;

    var list = pop.querySelector(".alert-list");
    if (list) {
      list.addEventListener("click", function (event) {
        var btn = event.target.closest("[data-notif-id]");
        if (!btn) return;
        var monthKey = btn.getAttribute("data-notif-month");
        var id = btn.getAttribute("data-notif-id");
        closeNotifications();
        ctx.setActiveMonth(monthKey);
        if (ctx.setSelectedExpense) ctx.setSelectedExpense(id);
        ctx.switchTab("inicio");
        openExpenseEditor(id, monthKey);
      });
    }
    var closeBtn = pop.querySelector("[data-notif-close]");
    if (closeBtn) closeBtn.addEventListener("click", closeNotifications);
  }

  /* ------------------------------------------------------------ Ligações */
  function bind(getContext) {
    ctx = getContext();
    document.addEventListener("click", function (event) {
      if (isNotificationsOpen() && !event.target.closest(".notif-wrap")) {
        closeNotifications();
      }
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") closeNotifications();
    });
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.modals = {
    bind: bind,
    openExpenseEditor: openExpenseEditor,
    openRevenueEditor: openRevenueEditor,
    openMonthRevenues: openMonthRevenues,
    openNewTransaction: openNewTransaction,
    openSearch: openSearch,
    toggleNotifications: toggleNotifications,
    closeNotifications: closeNotifications,
    isNotificationsOpen: isNotificationsOpen,
    confirmIfClosed: confirmIfClosed,
    deleteExpenseWithUndo: deleteExpenseWithUndo,
    deleteRevenueWithUndo: deleteRevenueWithUndo
  };
})();
