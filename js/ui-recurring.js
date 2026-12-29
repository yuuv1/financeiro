/* ============================================================================
   CASHFLOW — ABA RECORRENTES (js/ui-recurring.js)
   ----------------------------------------------------------------------------
   - Contas Fixas Mensais (toggle ativa/pausada, editar, soma das ativas)
   - Compras Parceladas Ativas (1/X automáticas, barra de progresso,
     seção colapsável de quitadas)
   - Receitas fixas em acesso rápido (atalho para Configurações)
   - Rodapé: Compromisso Fixo Mensal Total
   Os formulários de parcelamento são reutilizáveis pelo modal
   "+ Nova Transação" (js/modals.js): buildInstallmentFormHTML,
   mountInstallmentForm e createInstallmentPlan.
   ============================================================================ */
(function () {
  "use strict";

  var S = window.CashFlow.state;
  var ICON_X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  var ICON_PENCIL = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
  var ICON_TRASH = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6"/></svg>';
  var ICON_CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
  var ICON_CHEVRON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';

  var ctx = null;
  var showFinished = false;

  function db() { return ctx.getDB(); }
  function money(v) { return S.fmtMoney(v, db().settings.privacyHidden); }
  function moneyShort(v) { return S.fmtMoneyShort(v, db().settings.privacyHidden); }
  function $(id) { return document.getElementById(id); }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  /** Celular/tablet (≤900px): bottom sheet — sem foco automático ao abrir,
      senão o teclado sobe de cara e cobre a folha. O teclado abre nativamente
      quando o usuário toca num campo. Foco automático só no desktop. */
  function focusOnOpen(id, select) {
    var mobile = false;
    try {
      mobile = !!(window.matchMedia && window.matchMedia("(max-width: 900px)").matches);
    } catch (e) {
      mobile = (window.innerWidth || 1200) <= 900;
    }
    setTimeout(function () {
      if (mobile) return;
      var input = $(id);
      if (!input) return;
      input.focus();
      if (select) input.select();
    }, 30);
  }

  /* ============================================================ RENDER */
  function render(context) {
    ctx = context;
    var data = db();
    var refKey = S.currentMonthKey();

    /* ---- Contas fixas ---- */
    var activeFixed = data.recurringExpenses.filter(function (t) {
      return t.active && (!t.startMonth || t.startMonth <= refKey);
    });
    var fixedTotal = activeFixed.reduce(function (s, t) { return s + (t.amount || 0); }, 0);
    var paused = data.recurringExpenses.filter(function (t) { return !t.active; });
    var pausedTotal = paused.reduce(function (s, t) { return s + (t.amount || 0); }, 0);

    var fixedPill = $("fixedExpensesTotal");
    if (fixedPill) fixedPill.textContent = money(fixedTotal) + "/mês";

    var fixedList = $("fixedExpensesList");
    if (fixedList) {
      if (!data.recurringExpenses.length) {
        fixedList.innerHTML = '<div class="list-empty">Nenhuma conta fixa cadastrada.<br/>' +
          'Clique em <strong>+ Nova Fixa</strong> para começar.</div>';
      } else {
        var sorted = data.recurringExpenses.slice().sort(function (a, b) {
          if (!!a.active !== !!b.active) return a.active ? -1 : 1;
          if ((a.dayOfMonth || 1) !== (b.dayOfMonth || 1)) return (a.dayOfMonth || 1) - (b.dayOfMonth || 1);
          return String(a.name).localeCompare(String(b.name), "pt-BR");
        });
        fixedList.innerHTML = sorted.map(function (t) {
          var cat = S.categoryById(data, t.categoryId);
          return '<div class="fixed-row' + (t.active ? "" : " is-paused") + '">' +
            '<span class="fixed-col-name"><span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
              '<span class="fixed-col-name-text"><strong>' + S.escapeHtml(t.name) + '</strong>' +
              '<small>' + S.escapeHtml(cat.name) + "</small></span></span>" +
            '<span><span class="due-badge">Todo dia ' + S.pad2(t.dayOfMonth || 1) + "</span></span>" +
            '<span class="fixed-col-value">' + S.escapeHtml(money(t.amount)) + "</span>" +
            '<span class="fixed-col-status">' +
              '<label class="switch" title="' + (t.active ? "Ativa" : "Pausada") + '">' +
                '<input type="checkbox" data-fixed-toggle="' + t.id + '"' + (t.active ? " checked" : "") + " />" +
                '<span class="switch__track"></span></label>' +
              (t.active ? "" : '<span class="paused-tag">Pausada</span>') +
            "</span>" +
            '<span class="fixed-col-actions">' +
              '<button class="row-icon-btn" data-fixed-edit="' + t.id + '" title="Editar conta fixa" aria-label="Editar conta fixa">' + ICON_PENCIL + "</button>" +
            "</span>" +
          "</div>";
        }).join("");
      }
    }

    /* ---- Receitas fixas (acesso rápido) ---- */
    var revList = $("fixedRevenuesList");
    if (revList) {
      if (!data.recurringRevenues.length) {
        revList.innerHTML = '<p class="card-subtitle">Nenhuma receita fixa cadastrada.</p>';
      } else {
        revList.innerHTML = data.recurringRevenues.map(function (r) {
          return '<div class="recur-quick-row">' +
            '<span class="recur-quick-row__grow"><strong>' + S.escapeHtml(r.name) + "</strong> · " +
              S.escapeHtml(money(r.amount)) + ' · Todo dia ' + S.pad2(r.dayOfMonth || 1) + "</span>" +
            '<label class="switch" title="' + (r.active ? "Ativa" : "Pausada") + '">' +
              '<input type="checkbox" data-fixed-rev-toggle="' + r.id + '"' + (r.active ? " checked" : "") + " />" +
              '<span class="switch__track"></span></label>' +
          "</div>";
        }).join("");
      }
    }

    /* ---- Parcelamentos ---- */
    var planInfos = data.installmentPlans.map(function (plan) {
      return { plan: plan, progress: S.installmentProgress(data, plan, refKey) };
    });
    var activePlans = planInfos.filter(function (info) { return !info.progress.finished; });
    var finishedPlans = planInfos.filter(function (info) { return info.progress.finished; });

    var installmentsMonthly = activePlans.reduce(function (sum, info) {
      return info.progress.activeInRef ? sum + info.progress.currentAmount : sum;
    }, 0);
    var instPill = $("installmentsTotal");
    if (instPill) instPill.textContent = money(installmentsMonthly) + "/mês";

    function planCard(info, compact) {
      var plan = info.plan;
      var prog = info.progress;
      var cat = S.categoryById(data, plan.categoryId);
      var pct = Math.round(prog.percent);
      var head =
        '<div class="installment-card__head">' +
          '<span class="fixed-col-name"><span class="dot" style="background:' + S.escapeHtml(cat.color) + '"></span>' +
            '<span class="fixed-col-name-text"><strong>' + S.escapeHtml(plan.name) + "</strong>" +
            "<small>" + S.escapeHtml(cat.name) + "</small></span></span>" +
          '<button class="row-icon-btn" data-plan-edit="' + plan.id + '" title="Editar parcelamento" aria-label="Editar parcelamento">' + ICON_PENCIL + "</button>" +
        "</div>";
      if (compact) {
        return head +
          '<div class="installment-card__meta-row"><span>' +
            (info.progress.quitada ? "Quitado" : "Encerrado") + " · " +
            prog.total + " parcelas</span><span class=\"installment-card__done\">" + ICON_CHECK + " 100%</span></div>";
      }
      var metaText;
      if (prog.elapsed === 0) {
        metaText = "Inicia em " + S.monthLabelLong(plan.startMonth) + " · Faltam " + money(plan.totalAmount);
      } else {
        metaText = "Parcela " + prog.elapsed + " de " + prog.total + " · Faltam " + money(prog.remainingAmount);
      }
      return head +
        '<div class="installment-card__amount">' + S.escapeHtml(money(prog.currentAmount)) + "/mês</div>" +
        '<div class="installment-progress">' +
          '<div class="installment-progress-track"><div class="installment-progress-fill" style="width:' +
            Math.min(100, prog.percent) + '%"></div></div>' +
          '<span class="installment-progress-pct">' + pct + "%</span>" +
        "</div>" +
        '<div class="installment-card__meta">' + S.escapeHtml(metaText) + "</div>";
    }

    var instList = $("installmentsList");
    if (instList) {
      if (!data.installmentPlans.length) {
        instList.innerHTML = '<div class="list-empty">Nenhum parcelamento cadastrado.<br/>' +
          'Clique em <strong>+ Novo Parcelamento</strong> para começar.</div>';
      } else if (!activePlans.length) {
        instList.innerHTML = '<p class="card-subtitle">Nenhum parcelamento ativo no momento.</p>';
      } else {
        var sortedPlans = activePlans.slice().sort(function (a, b) {
          if (a.progress.percent !== b.progress.percent) return a.progress.percent - b.progress.percent;
          return String(a.plan.name).localeCompare(String(b.plan.name), "pt-BR");
        });
        instList.innerHTML = sortedPlans.map(function (info) {
          return '<div class="installment-card">' + planCard(info, false) + "</div>";
        }).join("");
      }
    }

    var finishedWrap = $("finishedInstallmentsWrap");
    if (finishedWrap) {
      if (!finishedPlans.length) {
        finishedWrap.innerHTML = "";
      } else {
        finishedWrap.innerHTML =
          '<button type="button" class="finished-toggle" id="btnToggleFinished" aria-expanded="' + showFinished + '">' +
            '<span>Parcelamentos quitados (' + finishedPlans.length + ")</span>" +
            '<span class="finished-toggle__icon' + (showFinished ? " is-open" : "") + '">' + ICON_CHEVRON + "</span>" +
          "</button>" +
          (showFinished
            ? '<div class="finished-list">' + finishedPlans.map(function (info) {
                return '<div class="installment-card installment-card--finished">' + planCard(info, true) + "</div>";
              }).join("") + "</div>"
            : "");
        var toggleBtn = $("btnToggleFinished");
        if (toggleBtn) {
          toggleBtn.addEventListener("click", function () {
            showFinished = !showFinished;
            render(ctx);
          });
        }
      }
    }

    /* ---- Abas segmentadas mobile (Etapa 06) ---- */
    var segFixas = $("recurSegFixas");
    if (segFixas) segFixas.textContent = "Fixas (" + moneyShort(fixedTotal) + ")";
    var segParcelas = $("recurSegParcelas");
    if (segParcelas) segParcelas.textContent = "Parcelas (" + moneyShort(installmentsMonthly) + ")";

    /* ---- Rodapé resumo ---- */
    var commitment = fixedTotal + installmentsMonthly;
    var commitmentTitle = $("commitmentTitle");
    if (commitmentTitle) {
      commitmentTitle.innerHTML =
        '<span class="hide-mobile">Compromisso Fixo Mensal Total: ' + S.escapeHtml(money(commitment)) + "/mês</span>" +
        '<span class="only-mobile">Compromisso mensal: ' + S.escapeHtml(money(commitment)) + "</span>";
    }
    var commitmentDetails = $("commitmentDetails");
    if (commitmentDetails) {
      var pausedTxt = paused.length
        ? paused.length + (paused.length === 1 ? " despesa pausada (" : " despesas pausadas (") + money(pausedTotal) + ")"
        : "Nenhuma despesa pausada";
      var pausedTxtMobile = paused.length
        ? " · " + paused.length + (paused.length === 1 ? " despesa pausada" : " despesas pausadas")
        : "";
      commitmentDetails.innerHTML =
        '<span class="hide-mobile">Contas Fixas: ' + S.escapeHtml(money(fixedTotal)) +
        "  ·  Parcelas: " + S.escapeHtml(money(installmentsMonthly)) +
        "  ·  " + S.escapeHtml(pausedTxt) + "</span>" +
        '<span class="only-mobile">Fixas: ' + S.escapeHtml(money(fixedTotal)) +
        " · Parcelas: " + S.escapeHtml(money(installmentsMonthly)) +
        S.escapeHtml(pausedTxtMobile) + "</span>";
    }
  }

  /* ================================================ MODAL: CONTA FIXA */
  function openFixedExpenseModal(template) {
    var data = db();
    var isCreate = !template;
    var t = template || {
      name: "", categoryId: "", amount: "", dayOfMonth: 10,
      active: true, startMonth: data.settings.activeMonth, notes: ""
    };
    var catOptions = '<option value="">Sem categoria</option>' + data.categories.map(function (c) {
      return '<option value="' + c.id + '"' + (t.categoryId === c.id ? " selected" : "") + ">" +
        S.escapeHtml(c.name) + "</option>";
    }).join("");

    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">' + (isCreate ? "Nova Conta Fixa" : "Editar Conta Fixa") + "</h2>" +
        '<p class="modal-card__sub">Despesas que se repetem automaticamente todo mês.</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      '<div class="form-error" id="fixError" hidden></div>' +
      '<form id="fixedExpenseForm" novalidate>' +
        '<div class="form-field"><label for="fixName">Nome da conta</label>' +
          '<input class="input" id="fixName" type="text" placeholder="Ex.: Aluguel & Condomínio" maxlength="60" value="' +
            S.escapeHtml(t.name) + '" /></div>' +
        '<div class="form-field"><label for="fixCategory">Categoria</label>' +
          '<div class="select-with-dot"><span class="dot" id="fixCatDot"></span>' +
          '<select class="input" id="fixCategory">' + catOptions + "</select></div></div>" +
        '<div class="form-row-2">' +
          '<div class="form-field"><label for="fixAmount">Valor (R$)</label>' +
            '<input class="input" id="fixAmount" type="text" inputmode="decimal" placeholder="R$ 0,00" value="' +
              (isCreate ? "" : S.fmtMoney(t.amount)) + '" /></div>' +
          '<div class="form-field"><label for="fixDay">Dia de vencimento (1–31)</label>' +
            '<input class="input" id="fixDay" type="number" min="1" max="31" step="1" value="' + (t.dayOfMonth || 10) + '" /></div>' +
        "</div>" +
        '<div class="form-row-2">' +
          '<div class="form-field"><label for="fixStartMonth">Repetir a partir de</label>' +
            '<input class="input" id="fixStartMonth" type="month" value="' + S.escapeHtml(t.startMonth || data.settings.activeMonth) + '" /></div>' +
          '<div class="form-field"><label>Ativa</label>' +
            '<div class="field-row" style="margin-top:2px;"><span>Repetir todo mês</span>' +
            '<label class="switch"><input type="checkbox" id="fixActive"' + (t.active !== false ? " checked" : "") +
            ' /><span class="switch__track"></span></label></div></div>' +
        "</div>" +
        '<div class="form-field"><label for="fixNotes">Observações</label>' +
          '<textarea class="input" id="fixNotes" rows="2" maxlength="300" placeholder="Observações...">' +
            S.escapeHtml(t.notes || "") + "</textarea></div>" +
        '<div class="modal-card__actions modal-card__actions--spread">' +
          (!isCreate
            ? '<button class="btn btn-danger-outline btn-sm" type="button" id="fixDeleteBtn">' + ICON_TRASH + " Excluir Conta Fixa</button>"
            : "<span></span>") +
          '<span class="modal-actions-right">' +
            '<button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>' +
            '<button class="btn btn-primary" type="submit">' + (isCreate ? "Criar conta fixa" : ICON_CHECK + " Salvar Alterações") + "</button>" +
          "</span>" +
        "</div>" +
      "</form>";

    ctx.openModal(html);

    var catEl = $("fixCategory");
    var dotEl = $("fixCatDot");
    function updateDot() {
      if (dotEl) dotEl.style.background = S.categoryById(db(), catEl.value || null).color;
    }
    catEl.addEventListener("change", updateDot);
    updateDot();

    $("fixedExpenseForm").addEventListener("submit", function (event) {
      event.preventDefault();
      var errorBox = $("fixError");
      var name = $("fixName").value.trim();
      var amount = S.parseMoneyInput($("fixAmount").value);
      var day = parseInt($("fixDay").value, 10);
      var startMonth = $("fixStartMonth").value;
      function showError(msg) { errorBox.textContent = msg; errorBox.hidden = false; }
      errorBox.hidden = true;
      if (!name) { showError("Digite o nome da conta."); return; }
      if (!isFinite(amount) || amount <= 0) { showError("Digite um valor válido maior que zero."); return; }
      if (!isFinite(day) || day < 1 || day > 31) { showError("O dia de vencimento deve estar entre 1 e 31."); return; }
      if (!S.isValidMonthKey(startMonth)) { showError("Escolha o mês de início."); return; }

      var entry = {
        name: name, categoryId: catEl.value || null, amount: amount,
        dayOfMonth: day, active: $("fixActive").checked,
        startMonth: startMonth, notes: $("fixNotes").value.trim()
      };

      if (isCreate) {
        var created = Object.assign({ id: S.uid("rec-exp") }, entry);
        db().recurringExpenses.push(created);
        ctx.toast("Conta fixa \"" + name + "\" criada.", "ok");
      } else {
        Object.assign(t, entry);
        // Remove instâncias lançadas antes do novo início (apenas meses abertos).
        Object.keys(db().months).forEach(function (key) {
          var m = db().months[key];
          if (!m || m.status !== "open" || key >= startMonth) return;
          m.expenses = m.expenses.filter(function (e) { return e.recurringId !== t.id; });
        });
        S.syncRecurringInstances(db(), t, null, false);
        ctx.toast("Conta fixa atualizada.", "ok");
      }
      S.generateAllRecurring(db(), db().settings.activeMonth);
      ctx.save();
      ctx.closeModal();
      ctx.refresh();
    });

    if (!isCreate) {
      var deleteBtn = $("fixDeleteBtn");
      if (deleteBtn) {
        deleteBtn.addEventListener("click", function () {
          ctx.confirm({
            title: "Excluir conta fixa",
            body: "Deseja excluir \"" + S.escapeHtml(t.name) + "\"? Os lançamentos deste mês e dos próximos meses abertos serão removidos. Meses já fechados são preservados.",
            confirmText: "Excluir conta fixa",
            danger: true
          }).then(function (ok) {
            if (!ok) return;
            var snapshot = clone(db());
            var removed = [];
            Object.keys(db().months).forEach(function (key) {
              var m = db().months[key];
              if (!m || m.status !== "open") return;
              m.expenses = m.expenses.filter(function (e) {
                if (e.recurringId === t.id) { removed.push(key); return false; }
                return true;
              });
            });
            db().recurringExpenses = db().recurringExpenses.filter(function (x) { return x.id !== t.id; });
            ctx.save();
            ctx.closeModal();
            ctx.toastUndo("Conta fixa excluída.", function () {
              ctx.replaceData(clone(snapshot));
            });
            ctx.refresh();
          });
        });
      }
    }
    /* Celular: sem foco automático (teclado só ao tocar num campo). */
    focusOnOpen("fixName", !isCreate);
  }

  /* ================================================ FORMULÁRIO: PARCELAMENTO */
  function buildInstallmentFormHTML(prefix, plan) {
    var isCreate = !plan;
    var p = plan || {
      name: "", categoryId: "", totalAmount: "",
      totalInstallments: 10, startMonth: db().settings.activeMonth,
      dueDay: 10, notes: ""
    };
    var catOptions = '<option value="">Sem categoria</option>' + db().categories.map(function (c) {
      return '<option value="' + c.id + '"' + (p.categoryId === c.id ? " selected" : "") + ">" +
        S.escapeHtml(c.name) + "</option>";
    }).join("");

    return '<div class="form-error" id="' + prefix + 'Error" hidden></div>' +
      '<form id="' + prefix + 'Form" novalidate>' +
        '<div class="form-field"><label for="' + prefix + 'Name">Nome da compra</label>' +
          '<input class="input" id="' + prefix + 'Name" type="text" placeholder="Ex.: Notebook Trabalho" maxlength="60" value="' +
            S.escapeHtml(p.name) + '" /></div>' +
        '<div class="form-field"><label for="' + prefix + 'Category">Categoria</label>' +
          '<div class="select-with-dot"><span class="dot" id="' + prefix + 'CatDot"></span>' +
          '<select class="input" id="' + prefix + 'Category">' + catOptions + "</select></div></div>" +
        '<div class="form-field"><label>Valor</label>' +
          '<div class="seg-group seg-group--2" id="' + prefix + 'ModeSeg">' +
            '<button type="button" class="seg-btn" data-mode="installment">Valor da parcela</button>' +
            '<button type="button" class="seg-btn is-selected" data-mode="total">Valor total da compra</button>' +
          "</div></div>" +
        '<div class="form-row-2">' +
          '<div class="form-field"><label for="' + prefix + 'Amount" id="' + prefix + 'AmountLabel">Valor total (R$)</label>' +
            '<input class="input" id="' + prefix + 'Amount" type="text" inputmode="decimal" placeholder="R$ 0,00" value="' +
              (isCreate ? "" : S.fmtMoney(p.totalAmount)) + '" /></div>' +
          '<div class="form-field"><label for="' + prefix + 'Count">Nº de parcelas (2–120)</label>' +
            '<input class="input" id="' + prefix + 'Count" type="number" min="2" max="120" step="1" value="' +
              (p.totalInstallments || 10) + '" /></div>' +
        "</div>" +
        '<p class="hint-text" id="' + prefix + 'Hint"></p>' +
        '<div class="form-row-2">' +
          '<div class="form-field"><label for="' + prefix + 'StartMonth">Mês da 1ª parcela</label>' +
            '<input class="input" id="' + prefix + 'StartMonth" type="month" value="' + S.escapeHtml(p.startMonth) + '" /></div>' +
          '<div class="form-field"><label for="' + prefix + 'DueDay">Dia de vencimento (1–31)</label>' +
            '<input class="input" id="' + prefix + 'DueDay" type="number" min="1" max="31" step="1" value="' + (p.dueDay || 10) + '" /></div>' +
        "</div>" +
        '<div class="form-field"><label for="' + prefix + 'Notes">Observações</label>' +
          '<textarea class="input" id="' + prefix + 'Notes" rows="2" maxlength="300" placeholder="Observações...">' +
            S.escapeHtml(p.notes || "") + "</textarea></div>" +
        '<div class="modal-card__actions modal-card__actions--spread">' +
          (!isCreate
            ? '<button class="btn btn-danger-outline btn-sm" type="button" id="' + prefix + 'DeleteBtn">' + ICON_TRASH + " Excluir Parcelamento</button>"
            : "<span></span>") +
          '<span class="modal-actions-right">' +
            '<button class="btn btn-secondary" type="button" data-modal-close>Cancelar</button>' +
            '<button class="btn btn-primary" type="submit">' +
              (isCreate ? "Criar parcelamento" : ICON_CHECK + " Salvar Alterações") + "</button>" +
          "</span>" +
        "</div>" +
      "</form>";
  }

  function mountInstallmentForm(prefix, handlers) {
    var form = $(prefix + "Form");
    if (!form) return;
    var errorBox = $(prefix + "Error");
    var catEl = $(prefix + "Category");
    var dotEl = $(prefix + "CatDot");
    var amountEl = $(prefix + "Amount");
    var countEl = $(prefix + "Count");
    var amountLabel = $(prefix + "AmountLabel");
    var hintEl = $(prefix + "Hint");
    var segWrap = $(prefix + "ModeSeg");
    var mode = "total";

    function updateDot() {
      if (dotEl) dotEl.style.background = S.categoryById(db(), catEl.value || null).color;
    }
    catEl.addEventListener("change", updateDot);
    updateDot();

    function currentMode() {
      var btn = segWrap.querySelector(".seg-btn.is-selected");
      return btn ? btn.getAttribute("data-mode") : "total";
    }
    function setMode(next) {
      mode = next;
      segWrap.querySelectorAll(".seg-btn").forEach(function (b) {
        b.classList.toggle("is-selected", b.getAttribute("data-mode") === next);
      });
      amountLabel.textContent = next === "total" ? "Valor total (R$)" : "Valor da parcela (R$)";
      updateHint();
    }
    segWrap.querySelectorAll(".seg-btn").forEach(function (btn) {
      btn.addEventListener("click", function () { setMode(btn.getAttribute("data-mode")); });
    });

    function round2(v) { return Math.round(v * 100) / 100; }

    function updateHint() {
      var value = S.parseMoneyInput(amountEl.value);
      var n = parseInt(countEl.value, 10);
      if (!isFinite(value) || value <= 0 || !isFinite(n) || n < 2) {
        hintEl.textContent = "Informe o valor e o número de parcelas para ver a conversão.";
        return;
      }
      if (mode === "total") {
        var probe = { totalAmount: value, totalInstallments: n };
        var first = S.installmentAmount(probe, 1);
        var last = S.installmentAmount(probe, n);
        hintEl.textContent = n + " parcelas de " + S.fmtMoneyShort(first) +
          (last !== first ? " (última de " + S.fmtMoneyShort(last) + ")" : "") +
          " · Total de " + S.fmtMoney(value);
      } else {
        hintEl.textContent = "Total da compra: " + S.fmtMoney(round2(value * n)) +
          " (" + n + " × " + S.fmtMoneyShort(value) + ")";
      }
    }
    amountEl.addEventListener("input", updateHint);
    countEl.addEventListener("input", updateHint);
    setMode("total");
    // Em edição, só recalcula o hint se o usuário mexer nos campos.
    updateHint();

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var error = $(prefix + "Error");
      var name = $(prefix + "Name").value.trim();
      var value = S.parseMoneyInput(amountEl.value);
      var n = parseInt(countEl.value, 10);
      var startMonth = $(prefix + "StartMonth").value;
      var dueDay = parseInt($(prefix + "DueDay").value, 10);
      function showError(msg) { error.textContent = msg; error.hidden = false; }
      error.hidden = true;
      if (!name) { showError("Digite o nome da compra."); return; }
      if (!isFinite(value) || value <= 0) { showError("Digite um valor válido maior que zero."); return; }
      if (!isFinite(n) || n < 2 || n > 120) { showError("O número de parcelas deve estar entre 2 e 120."); return; }
      if (!S.isValidMonthKey(startMonth)) { showError("Escolha o mês da 1ª parcela."); return; }
      if (!isFinite(dueDay) || dueDay < 1 || dueDay > 31) { showError("O dia de vencimento deve estar entre 1 e 31."); return; }

      var totalAmount = mode === "total" ? round2(value) : round2(value * n);
      handlers.onSave({
        name: name, categoryId: catEl.value || null, totalAmount: totalAmount,
        totalInstallments: n, startMonth: startMonth, dueDay: dueDay,
        notes: $(prefix + "Notes").value.trim()
      });
    });

    var deleteBtn = $(prefix + "DeleteBtn");
    if (deleteBtn && handlers.onDelete) {
      deleteBtn.addEventListener("click", handlers.onDelete);
    }
  }

  /** Cria o plano, gera a parcela do mês ativo (se vigente) e salva. */
  function createInstallmentPlan(entry) {
    var plan = Object.assign({ id: S.uid("plan") }, entry);
    db().installmentPlans.push(plan);
    S.generateAllRecurring(db(), db().settings.activeMonth);
    ctx.save();
    return plan;
  }

  /* ================================================ MODAL: PARCELAMENTO */
  function openInstallmentPlanModal(plan) {
    var isCreate = !plan;
    var html =
      '<div class="modal-card__head">' +
        '<div><h2 class="modal-card__title">' +
          (isCreate ? "Novo Parcelamento" : "Editar Parcelamento") + "</h2>" +
        '<p class="modal-card__sub">As parcelas são lançadas automaticamente, mês a mês.</p></div>' +
        '<button class="row-icon-btn" data-modal-close aria-label="Fechar">' + ICON_X + "</button>" +
      "</div>" +
      buildInstallmentFormHTML("plan", plan);

    ctx.openModal(html, { wide: true });

    mountInstallmentForm("plan", {
      onSave: function (entry) {
        if (isCreate) {
          createInstallmentPlan(entry);
          ctx.toast("Parcelamento \"" + entry.name + "\" criado.", "ok");
        } else {
          Object.assign(plan, entry);
          reconcilePlanInstances(plan);
          ctx.toast("Parcelamento atualizado.", "ok");
        }
        ctx.save();
        ctx.closeModal();
        ctx.refresh();
      },
      onDelete: function () {
        if (isCreate) return;
        ctx.confirm({
          title: "Excluir parcelamento",
          body: "Deseja excluir \"" + S.escapeHtml(plan.name) + "\"? As parcelas em meses abertos serão removidas; meses já fechados são preservados.",
          confirmText: "Excluir parcelamento",
          danger: true
        }).then(function (ok) {
          if (!ok) return;
          var snapshot = clone(db());
          Object.keys(db().months).forEach(function (key) {
            var m = db().months[key];
            if (!m || m.status !== "open") return;
            m.expenses = m.expenses.filter(function (e) { return e.installmentPlanId !== plan.id; });
          });
          db().installmentPlans = db().installmentPlans.filter(function (p) { return p.id !== plan.id; });
          ctx.save();
          ctx.closeModal();
          ctx.toastUndo("Parcelamento excluído.", function () {
            ctx.replaceData(clone(snapshot));
          });
          ctx.refresh();
        });
      }
    });
  }

  /** Após editar o plano: sincroniza/remove/cria parcelas em meses ABERTOS. */
  function reconcilePlanInstances(plan) {
    var total = plan.totalInstallments;
    Object.keys(db().months).sort().forEach(function (key) {
      var month = db().months[key];
      if (!month || month.status !== "open") return;
      // Remove parcelas fora da nova vigência.
      month.expenses = month.expenses.filter(function (exp) {
        if (exp.installmentPlanId !== plan.id) return true;
        return exp.installmentNumber >= 1 && exp.installmentNumber <= total &&
          S.monthDiff(plan.startMonth, key) + 1 === exp.installmentNumber;
      });
      // Atualiza ou cria a parcela deste mês.
      var number = S.monthDiff(plan.startMonth, key) + 1;
      if (number < 1 || number > total) return;
      if (plan.activeUntilNumber != null && number > plan.activeUntilNumber) return;
      if (!Array.isArray(month.skippedInstallmentNumbers)) month.skippedInstallmentNumbers = [];
      if (month.skippedInstallmentNumbers.indexOf(number) >= 0) return;
      var existing = month.expenses.filter(function (e) {
        return e.installmentPlanId === plan.id && e.installmentNumber === number;
      })[0];
      if (existing) {
        existing.name = plan.name;
        existing.categoryId = plan.categoryId || null;
        existing.amount = S.installmentAmount(plan, number);
        existing.dueDate = S.monthDateString(key, plan.dueDay || 10);
        existing.notes = plan.notes || "";
        existing.totalInstallments = total;
        existing.isOverridden = false;
        existing.recurringId = null;
      } else {
        month.expenses.push({
          id: S.uid("exp"), name: plan.name, categoryId: plan.categoryId || null,
          amount: S.installmentAmount(plan, number),
          dueDate: S.monthDateString(key, plan.dueDay || 10),
          status: "pending", paymentDate: null, notes: plan.notes || "",
          recurringId: null, installmentPlanId: plan.id, installmentNumber: number,
          totalInstallments: total, isOverridden: false
        });
      }
    });
  }

  /* ------------------------------------------------------------ Ligações */
  function bind(getContext) {
    ctx = getContext();

    // Abas segmentadas mobile: Fixas | Parcelas
    var segWrap = $("recurSegTabs");
    if (segWrap) {
      segWrap.addEventListener("click", function (event) {
        var btn = event.target.closest("[data-mseg]");
        if (!btn) return;
        var seg = btn.getAttribute("data-mseg");
        segWrap.querySelectorAll("[data-mseg]").forEach(function (b) {
          b.classList.toggle("is-active", b === btn);
        });
        var grid = document.querySelector(".recurring-grid");
        if (grid) grid.setAttribute("data-mseg", seg);
        /* Mobile (ref-mobile-recorrentes.png): as duas seções ficam visíveis —
           o segmentado atua como âncora e rola até a seção escolhida. */
        var isMobile = window.matchMedia && window.matchMedia("(max-width: 900px)").matches;
        if (isMobile) {
          var sect = document.querySelector('.recurring-grid [data-sect="' + seg + '"]');
          if (sect && typeof sect.scrollIntoView === "function") {
            sect.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
      });
    }

    var btnNewFixed = $("btnNewFixed");
    if (btnNewFixed) {
      btnNewFixed.addEventListener("click", function () { openFixedExpenseModal(null); });
    }
    var btnNewPlan = $("btnNewInstallmentTab");
    if (btnNewPlan) {
      btnNewPlan.addEventListener("click", function () { openInstallmentPlanModal(null); });
    }
    var btnConfig = $("btnConfigFromRecurring");
    if (btnConfig) {
      btnConfig.addEventListener("click", function () { ctx.switchTab("configuracoes"); });
    }

    var panel = document.querySelector('[data-panel="recorrentes"]');
    if (panel) {
      panel.addEventListener("change", function (event) {
        var fixedToggle = event.target.closest("[data-fixed-toggle]");
        if (fixedToggle) {
          var id = fixedToggle.getAttribute("data-fixed-toggle");
          db().recurringExpenses.forEach(function (t) {
            if (t.id === id) t.active = fixedToggle.checked;
          });
          if (fixedToggle.checked) {
            S.generateAllRecurring(db(), db().settings.activeMonth);
          }
          ctx.save();
          ctx.refresh();
          return;
        }
        var revToggle = event.target.closest("[data-fixed-rev-toggle]");
        if (revToggle) {
          var rid = revToggle.getAttribute("data-fixed-rev-toggle");
          db().recurringRevenues.forEach(function (r) {
            if (r.id === rid) r.active = revToggle.checked;
          });
          if (revToggle.checked) {
            S.generateAllRecurring(db(), db().settings.activeMonth);
          }
          ctx.save();
          ctx.refresh();
        }
      });

      panel.addEventListener("click", function (event) {
        var editFixed = event.target.closest("[data-fixed-edit]");
        if (editFixed) {
          var fid = editFixed.getAttribute("data-fixed-edit");
          var template = db().recurringExpenses.filter(function (t) { return t.id === fid; })[0];
          if (template) openFixedExpenseModal(template);
          return;
        }
        // Linha da conta fixa também edita (mobile não exibe o lápis — refs).
        var fixedRow = event.target.closest(".fixed-row");
        if (fixedRow && !event.target.closest(".switch, button, label")) {
          var toggleEl = fixedRow.querySelector("[data-fixed-toggle]");
          if (toggleEl) {
            var rid = toggleEl.getAttribute("data-fixed-toggle");
            var template2 = db().recurringExpenses.filter(function (t) { return t.id === rid; })[0];
            if (template2) openFixedExpenseModal(template2);
            return;
          }
        }
        var editPlan = event.target.closest("[data-plan-edit]");
        if (editPlan) {
          var pid = editPlan.getAttribute("data-plan-edit");
          var plan = db().installmentPlans.filter(function (p) { return p.id === pid; })[0];
          if (plan) openInstallmentPlanModal(plan);
        }
      });
    }
  }

  window.CashFlow = window.CashFlow || {};
  window.CashFlow.uiRecurring = {
    bind: bind,
    render: render,
    buildInstallmentFormHTML: buildInstallmentFormHTML,
    mountInstallmentForm: mountInstallmentForm,
    createInstallmentPlan: createInstallmentPlan,
    openFixedExpenseModal: openFixedExpenseModal,
    openInstallmentPlanModal: openInstallmentPlanModal
  };
})();
