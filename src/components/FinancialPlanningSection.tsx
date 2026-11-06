import React, { useState, useMemo } from 'react';
import {
  Compass,
  Sparkles,
  ShieldCheck,
  TrendingUp,
  Sliders,
  CalendarRange,
  CheckCircle2,
  AlertTriangle,
  Flame,
  PiggyBank,
  ArrowRight,
  Wand2,
  Check,
} from 'lucide-react';
import {
  Category,
  CardInvoice,
  CreditCard,
  PlanningConfig,
  SavingsGoal,
  Transaction,
} from '../types/finance';
import {
  formatCurrency,
  formatMonthYear,
  getCurrentMonthStr,
  shiftMonth,
} from '../utils/format';
import { detectInstallment } from '../utils/nubankParser';

interface FinancialPlanningSectionProps {
  planningConfig: PlanningConfig;
  categories: Category[];
  transactions: Transaction[];
  monthTransactions: Transaction[];
  creditCards: CreditCard[];
  cardInvoices: CardInvoice[];
  savingsGoals: SavingsGoal[];
  selectedMonth: string;
  hideValues: boolean;
  onUpdatePlanningConfig: (nextConfig: PlanningConfig) => void;
  onAutoDistributeCategoryLimits: (newLimits: Record<string, number>) => void;
  onGoToBudgets: () => void;
  onGoToNubank: () => void;
}

const ESSENTIAL_CATEGORY_IDS = new Set([
  'cat-moradia',
  'cat-mercado',
  'cat-transporte',
  'cat-saude',
]);

export const FinancialPlanningSection: React.FC<
  FinancialPlanningSectionProps
> = ({
  planningConfig,
  categories,
  transactions,
  monthTransactions,
  cardInvoices,
  savingsGoals,
  selectedMonth,
  hideValues,
  onUpdatePlanningConfig,
  onAutoDistributeCategoryLimits,
  onGoToBudgets,
  onGoToNubank,
}) => {
  const [editingPlan, setEditingPlan] = useState(false);
  const [incomeInput, setIncomeInput] = useState(
    planningConfig.planned_income > 0
      ? String(planningConfig.planned_income)
      : ''
  );
  const [essentialPct, setEssentialPct] = useState(
    planningConfig.essential_pct
  );
  const [lifestylePct, setLifestylePct] = useState(
    planningConfig.lifestyle_pct
  );
  const [savingsPct, setSavingsPct] = useState(planningConfig.savings_pct);
  const [emergencyMonths, setEmergencyMonths] = useState(
    planningConfig.emergency_months
  );
  const [autoDistributedFeedback, setAutoDistributedFeedback] = useState(false);

  // Entradas e saídas reais do mês selecionado
  const monthActualIncomes = useMemo(
    () =>
      monthTransactions
        .filter((t) => t.type === 'income')
        .reduce((acc, t) => acc + t.amount, 0),
    [monthTransactions]
  );

  const monthInvoicesTotal = useMemo(
    () =>
      cardInvoices
        .filter((inv) => inv.month === selectedMonth)
        .reduce((acc, inv) => acc + inv.amount, 0),
    [cardInvoices, selectedMonth]
  );

  // Renda base para o planejamento (usa a planejada ou, se 0, as entradas reais do mês)
  const effectiveIncome =
    planningConfig.planned_income > 0
      ? planningConfig.planned_income
      : monthActualIncomes;

  // Divisão real dos gastos entre Essenciais (Fixos/Necessidades) e Estilo de Vida (Variáveis/Desejos)
  const { essentialSpent, lifestyleSpent, totalSpentMonth } = useMemo(() => {
    let ess = 0;
    let life = 0;

    monthTransactions
      .filter((t) => t.type === 'expense')
      .forEach((tx) => {
        if (ESSENTIAL_CATEGORY_IDS.has(tx.category_id) || tx.is_recurring) {
          ess += tx.amount;
        } else {
          life += tx.amount;
        }
      });

    // Se houver faturas de cartão avulsas que não estão detalhadas como transações
    const creditTxSum = monthTransactions
      .filter((t) => t.type === 'expense' && t.payment_method === 'credit')
      .reduce((acc, t) => acc + t.amount, 0);

    const extraInvoiceUnlisted = Math.max(0, monthInvoicesTotal - creditTxSum);
    life += extraInvoiceUnlisted;

    return {
      essentialSpent: ess,
      lifestyleSpent: life,
      totalSpentMonth: ess + life,
    };
  }, [monthTransactions, monthInvoicesTotal]);

  // Valores planejados pela regra (ex: 50 / 30 / 20)
  const essentialTargetAmount =
    (effectiveIncome * planningConfig.essential_pct) / 100;
  const lifestyleTargetAmount =
    (effectiveIncome * planningConfig.lifestyle_pct) / 100;
  const savingsTargetAmount =
    planningConfig.monthly_savings_target > 0
      ? planningConfig.monthly_savings_target
      : (effectiveIncome * planningConfig.savings_pct) / 100;

  // Orçamento máximo de gastos para respeitar a meta de economia
  const maxSpendableInMonth = Math.max(
    0,
    effectiveIncome - savingsTargetAmount
  );
  const remainingSpendable = maxSpendableInMonth - totalSpentMonth;

  // Cálculo dos dias restantes no mês para o "Ritmo Diário Seguro"
  const daysInfo = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const totalDaysInMonth = new Date(y, m, 0).getDate();
    const currentMonthStr = getCurrentMonthStr();

    if (selectedMonth === currentMonthStr) {
      const todayDay = new Date().getDate();
      const remainingDays = Math.max(1, totalDaysInMonth - todayDay + 1);
      return { totalDaysInMonth, remainingDays, isCurrentMonth: true };
    }
    return {
      totalDaysInMonth,
      remainingDays: totalDaysInMonth,
      isCurrentMonth: false,
    };
  }, [selectedMonth]);

  const safeDailyAllowance =
    remainingSpendable > 0
      ? remainingSpendable / daysInfo.remainingDays
      : 0;

  // Soma atual das Caixinhas / Reserva
  const totalSavedInGoals = useMemo(
    () => savingsGoals.reduce((acc, g) => acc + g.current_amount, 0),
    [savingsGoals]
  );

  // Soma dos tetos definidos por categoria
  const expenseCategories = useMemo(
    () => categories.filter((c) => c.type === 'expense'),
    [categories]
  );
  const totalCategoryBudgets = useMemo(
    () =>
      expenseCategories.reduce((acc, c) => acc + (c.monthly_limit || 0), 0),
    [expenseCategories]
  );

  // Custo de vida mensal estimado para Reserva de Emergência
  const estimatedMonthlyCostOfLiving = useMemo(() => {
    if (totalSpentMonth > 0) return totalSpentMonth;
    if (totalCategoryBudgets > 0) return totalCategoryBudgets;
    if (effectiveIncome > 0) {
      return (
        (effectiveIncome *
          (planningConfig.essential_pct + planningConfig.lifestyle_pct)) /
        100
      );
    }
    return 2500;
  }, [
    totalSpentMonth,
    totalCategoryBudgets,
    effectiveIncome,
    planningConfig.essential_pct,
    planningConfig.lifestyle_pct,
  ]);

  const emergencyTargetTotal =
    estimatedMonthlyCostOfLiving * planningConfig.emergency_months;
  const emergencyProgressPct =
    emergencyTargetTotal > 0
      ? Math.min(100, Math.round((totalSavedInGoals / emergencyTargetTotal) * 100))
      : 0;
  const monthsCoveredCurrently =
    estimatedMonthlyCostOfLiving > 0
      ? totalSavedInGoals / estimatedMonthlyCostOfLiving
      : 0;

  // Simulador de Juros Compostos (100% CDI ~ 0.85% ao mês líquido)
  const monthlySaveForProjection =
    savingsTargetAmount > 0 ? savingsTargetAmount : 300;
  const projections = useMemo(() => {
    const rate = 0.0085; // ~10.7% a.a. (Caixinha RDB 100% CDI)
    const calcMonths = (n: number) => {
      let balance = totalSavedInGoals;
      for (let i = 0; i < n; i++) {
        balance = balance * (1 + rate) + monthlySaveForProjection;
      }
      return balance;
    };
    return [
      { label: 'Em 6 meses', months: 6, amount: calcMonths(6) },
      { label: 'Em 1 ano', months: 12, amount: calcMonths(12) },
      { label: 'Em 3 anos', months: 36, amount: calcMonths(36) },
      { label: 'Em 5 anos', months: 60, amount: calcMonths(60) },
    ];
  }, [totalSavedInGoals, monthlySaveForProjection]);

  // Projeção de Fluxo de Caixa para os Próximos 3 Meses
  const next3MonthsForecast = useMemo(() => {
    const m0 = selectedMonth;
    const m1 = shiftMonth(selectedMonth, 1);
    const m2 = shiftMonth(selectedMonth, 2);

    // Gastos fixos recorrentes cadastrados
    const recurringExpenses = transactions
      .filter((t) => t.date.startsWith(selectedMonth) && t.type === 'expense' && t.is_recurring)
      .reduce((acc, t) => acc + t.amount, 0);

    // Parcelas de cartão que continuam nos próximos meses
    const getInstallmentsForOffset = (offset: number) => {
      return monthTransactions
        .filter((t) => t.type === 'expense')
        .reduce((acc, tx) => {
          const inst = detectInstallment(tx.description);
          if (inst && inst.current + offset <= inst.total) {
            return acc + tx.amount;
          }
          return acc;
        }, 0);
    };

    return [
      {
        month: m0,
        label: 'Este Mês',
        income: effectiveIncome,
        committed: totalSpentMonth,
        free: effectiveIncome - totalSpentMonth,
      },
      {
        month: m1,
        label: 'Próximo Mês',
        income: effectiveIncome,
        committed:
          recurringExpenses +
          Math.max(
            cardInvoices
              .filter((i) => i.month === m1)
              .reduce((a, b) => a + b.amount, 0),
            getInstallmentsForOffset(1)
          ),
        free:
          effectiveIncome -
          (recurringExpenses +
            Math.max(
              cardInvoices
                .filter((i) => i.month === m1)
                .reduce((a, b) => a + b.amount, 0),
              getInstallmentsForOffset(1)
            )),
      },
      {
        month: m2,
        label: 'Daqui a 2 Meses',
        income: effectiveIncome,
        committed:
          recurringExpenses +
          Math.max(
            cardInvoices
              .filter((i) => i.month === m2)
              .reduce((a, b) => a + b.amount, 0),
            getInstallmentsForOffset(2)
          ),
        free:
          effectiveIncome -
          (recurringExpenses +
            Math.max(
              cardInvoices
                .filter((i) => i.month === m2)
                .reduce((a, b) => a + b.amount, 0),
              getInstallmentsForOffset(2)
            )),
      },
    ];
  }, [
    selectedMonth,
    effectiveIncome,
    totalSpentMonth,
    transactions,
    monthTransactions,
    cardInvoices,
  ]);

  const handleSavePlanConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedIncome =
      parseFloat(String(incomeInput).replace(',', '.')) || 0;
    onUpdatePlanningConfig({
      ...planningConfig,
      planned_income: Math.max(0, parsedIncome),
      essential_pct: essentialPct,
      lifestyle_pct: lifestylePct,
      savings_pct: savingsPct,
      emergency_months: emergencyMonths,
    });
    setEditingPlan(false);
  };

  const applyPresetRule = (ess: number, life: number, sav: number) => {
    setEssentialPct(ess);
    setLifestylePct(life);
    setSavingsPct(sav);
  };

  const handleAutoDistributeLimits = () => {
    const baseIncome = effectiveIncome > 0 ? effectiveIncome : 4000;
    const spendableFactor = (100 - planningConfig.savings_pct) / 100;
    const totalToAllocate = baseIncome * spendableFactor;

    // Pesos inteligentes para distribuir os tetos entre as categorias de despesa
    const weights: Record<string, number> = {
      'cat-moradia': 0.34,
      'cat-mercado': 0.22,
      'cat-transporte': 0.12,
      'cat-lazer': 0.12,
      'cat-saude': 0.08,
      'cat-assinaturas': 0.06,
      'cat-outros-gastos': 0.06,
    };

    const newLimits: Record<string, number> = {};
    expenseCategories.forEach((cat) => {
      const w = weights[cat.id] ?? 1 / Math.max(1, expenseCategories.length);
      newLimits[cat.id] = Math.round((totalToAllocate * w) / 10) * 10;
    });

    onAutoDistributeCategoryLimits(newLimits);
    setAutoDistributedFeedback(true);
    setTimeout(() => setAutoDistributedFeedback(false), 3000);
  };

  return (
    <div className="space-y-3">
      {/* =====================================================================
          1. BÚSSOLA DE PLANEJAMENTO MENSAL & RITMO DIÁRIO SEGURO
      ===================================================================== */}
      <div className="rounded-2xl bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white p-4 sm:p-5 shadow-sm border border-emerald-800/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[11px] font-bold">
              <Compass className="w-3.5 h-3.5" />
              Planejamento Financeiro • {formatMonthYear(selectedMonth)}
            </div>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
              Sua Bússola de Orçamento, Metas e Futuro
            </h2>
            <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
              Planeje quanto quer ganhar, quanto pode gastar por dia sem sair da
              linha e acompanhe a construção da sua Reserva de Emergência.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setIncomeInput(
                  planningConfig.planned_income > 0
                    ? String(planningConfig.planned_income)
                    : effectiveIncome > 0
                    ? String(effectiveIncome)
                    : ''
                );
                setEditingPlan(!editingPlan);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              {effectiveIncome > 0
                ? 'Ajustar Meu Plano Mensal'
                : 'Definir Renda & Metas'}
            </button>

            <button
              type="button"
              onClick={onGoToNubank}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-purple-300" />
              Ler Extrato Nubank
            </button>
          </div>
        </div>

        {/* 4 Indicadores Estratégicos do Plano Mensal */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mt-4">
          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">
              Renda Base do Plano
            </span>
            <strong className="text-sm sm:text-base font-extrabold text-white block mt-0.5">
              {formatCurrency(effectiveIncome, hideValues)}
            </strong>
            <span className="text-[10px] text-emerald-300">
              {planningConfig.planned_income > 0
                ? 'Meta mensal definida'
                : 'Baseada nas entradas do mês'}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">
              Meta Pague-se Primeiro ({planningConfig.savings_pct}%)
            </span>
            <strong className="text-sm sm:text-base font-extrabold text-emerald-400 block mt-0.5">
              {formatCurrency(savingsTargetAmount, hideValues)}
            </strong>
            <span className="text-[10px] text-slate-300">
              Para guardar na Caixinha / Reserva
            </span>
          </div>

          <div className="p-3 rounded-xl bg-white/5 border border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block">
              Teto Seguro de Gastos
            </span>
            <strong className="text-sm sm:text-base font-extrabold text-white block mt-0.5">
              {formatCurrency(maxSpendableInMonth, hideValues)}
            </strong>
            <span className="text-[10px] text-slate-300">
              Já gasto: {formatCurrency(totalSpentMonth, hideValues)}
            </span>
          </div>

          <div
            className={`p-3 rounded-xl border ${
              remainingSpendable >= 0
                ? 'bg-emerald-500/20 border-emerald-400/40'
                : 'bg-rose-500/20 border-rose-400/40'
            }`}
          >
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-200 block">
              Ritmo Seguro Até Fim do Mês
            </span>
            <strong className="text-sm sm:text-base font-extrabold text-white block mt-0.5">
              {remainingSpendable >= 0
                ? `${formatCurrency(safeDailyAllowance, hideValues)} / dia`
                : 'Orçamento Estourado'}
            </strong>
            <span className="text-[10px] text-emerald-100">
              {remainingSpendable >= 0
                ? `Livre: ${formatCurrency(
                    remainingSpendable,
                    hideValues
                  )} (${daysInfo.remainingDays} dias)`
                : `Passou ${formatCurrency(
                    Math.abs(remainingSpendable),
                    hideValues
                  )} do plano`}
            </span>
          </div>
        </div>

        {/* Formulário Rápido para Configurar Renda Planejada e Regra 50/30/20 */}
        {editingPlan && (
          <form
            onSubmit={handleSavePlanConfig}
            className="mt-4 pt-4 border-t border-white/15 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-emerald-200 mb-1">
                  Sua Renda Mensal Planejada (R$)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="50"
                  min="0"
                  placeholder="Ex: 5000"
                  value={incomeInput}
                  onChange={(e) => setIncomeInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-bold bg-slate-900/90 border border-white/20 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-emerald-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-emerald-200 mb-1">
                  Meta de Reserva de Emergência
                </label>
                <select
                  value={emergencyMonths}
                  onChange={(e) => setEmergencyMonths(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-bold bg-slate-900/90 border border-white/20 rounded-xl text-white"
                >
                  <option value={3}>3 meses do meu custo de vida</option>
                  <option value={6}>6 meses do meu custo de vida (Ideal)</option>
                  <option value={12}>12 meses do meu custo de vida</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-emerald-200 mb-1">
                  Modelo de Divisão da Renda
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyPresetRule(50, 30, 20)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                      essentialPct === 50 &&
                      lifestylePct === 30 &&
                      savingsPct === 20
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900/60 text-slate-200 border-white/15'
                    }`}
                  >
                    50 / 30 / 20
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPresetRule(60, 20, 20)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                      essentialPct === 60 &&
                      lifestylePct === 20 &&
                      savingsPct === 20
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900/60 text-slate-200 border-white/15'
                    }`}
                  >
                    60 / 20 / 20
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPresetRule(50, 20, 30)}
                    className={`py-2 px-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                      essentialPct === 50 &&
                      lifestylePct === 20 &&
                      savingsPct === 30
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-900/60 text-slate-200 border-white/15'
                    }`}
                  >
                    50 / 20 / 30
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPlan(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl cursor-pointer"
              >
                Salvar Meu Plano
              </button>
            </div>
          </form>
        )}
      </div>

      {/* =====================================================================
          2. REGRA DE ALOCAÇÃO (ESSENCIAIS vs ESTILO DE VIDA vs FUTURO)
      ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Pilar 1: Custos Essenciais */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              1. Essenciais & Fixos ({planningConfig.essential_pct}%)
            </span>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Meta: {formatCurrency(essentialTargetAmount, hideValues)}
            </span>
          </div>

          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-[11px] text-slate-400 block">
                Realizado no mês:
              </span>
              <strong className="text-base font-extrabold text-slate-900 dark:text-white">
                {formatCurrency(essentialSpent, hideValues)}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block">
                {essentialSpent <= essentialTargetAmount
                  ? 'Margem livre:'
                  : 'Acima da meta:'}
              </span>
              <strong
                className={`text-xs font-bold ${
                  essentialSpent <= essentialTargetAmount
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatCurrency(
                  Math.abs(essentialTargetAmount - essentialSpent),
                  hideValues
                )}
              </strong>
            </div>
          </div>

          <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              style={{
                width: `${
                  essentialTargetAmount > 0
                    ? Math.min(
                        100,
                        Math.round((essentialSpent / essentialTargetAmount) * 100)
                      )
                    : 0
                }%`,
              }}
              className={`h-full rounded-full ${
                essentialSpent > essentialTargetAmount
                  ? 'bg-rose-500'
                  : 'bg-blue-500'
              }`}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Moradia, contas fixas, supermercado, transporte e saúde.
          </p>
        </div>

        {/* Pilar 2: Estilo de Vida & Cartão */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400 uppercase tracking-wider">
              2. Estilo de Vida & Lazer ({planningConfig.lifestyle_pct}%)
            </span>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Meta: {formatCurrency(lifestyleTargetAmount, hideValues)}
            </span>
          </div>

          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-[11px] text-slate-400 block">
                Realizado (Variáveis + Cartão):
              </span>
              <strong className="text-base font-extrabold text-slate-900 dark:text-white">
                {formatCurrency(lifestyleSpent, hideValues)}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block">
                {lifestyleSpent <= lifestyleTargetAmount
                  ? 'Pode gastar:'
                  : 'Acima da meta:'}
              </span>
              <strong
                className={`text-xs font-bold ${
                  lifestyleSpent <= lifestyleTargetAmount
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatCurrency(
                  Math.abs(lifestyleTargetAmount - lifestyleSpent),
                  hideValues
                )}
              </strong>
            </div>
          </div>

          <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              style={{
                width: `${
                  lifestyleTargetAmount > 0
                    ? Math.min(
                        100,
                        Math.round((lifestyleSpent / lifestyleTargetAmount) * 100)
                      )
                    : 0
                }%`,
              }}
              className={`h-full rounded-full ${
                lifestyleSpent > lifestyleTargetAmount
                  ? 'bg-rose-500'
                  : 'bg-amber-500'
              }`}
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Restaurantes, delivery, compras no cartão, assinaturas e lazer.
          </p>
        </div>

        {/* Pilar 3: Futuro, Reserva & Metas */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
              3. Reserva & Futuro ({planningConfig.savings_pct}%)
            </span>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Meta/mês: {formatCurrency(savingsTargetAmount, hideValues)}
            </span>
          </div>

          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-[11px] text-slate-400 block">
                Total Acumulado nas Caixinhas:
              </span>
              <strong className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatCurrency(totalSavedInGoals, hideValues)}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-slate-400 block">
                Cobertura atual:
              </span>
              <strong className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {monthsCoveredCurrently.toFixed(1)} meses
              </strong>
            </div>
          </div>

          <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              style={{ width: `${emergencyProgressPct}%` }}
              className="h-full bg-emerald-500 rounded-full"
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Sua Reserva de Emergência e objetivos nas Caixinhas.
          </p>
        </div>
      </div>

      {/* =====================================================================
          3. DISTRIBUIDOR AUTOMÁTICO DE TETOS + RESERVA DE EMERGÊNCIA + PROJEÇÃO
      ===================================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Coluna Esquerda (7 cols): Reserva de Emergência & Simulador CDI */}
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  Plano de Reserva de Emergência & Projeção CDI
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Custo de vida base:{' '}
                  <strong>
                    {formatCurrency(estimatedMonthlyCostOfLiving, hideValues)}
                    /mês
                  </strong>
                </p>
              </div>
            </div>

            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold">
              {emergencyProgressPct}% da Meta ({planningConfig.emergency_months}{' '}
              meses)
            </span>
          </div>

          {/* 3 Degraus da Reserva de Emergência */}
          <div className="grid grid-cols-3 gap-2">
            {[
              {
                months: 3,
                title: '3 Meses (Básico)',
                amount: estimatedMonthlyCostOfLiving * 3,
              },
              {
                months: 6,
                title: '6 Meses (Ideal)',
                amount: estimatedMonthlyCostOfLiving * 6,
              },
              {
                months: 12,
                title: '12 Meses (Blindado)',
                amount: estimatedMonthlyCostOfLiving * 12,
              },
            ].map((step) => {
              const reached = totalSavedInGoals >= step.amount && step.amount > 0;
              return (
                <div
                  key={step.months}
                  className={`p-2.5 rounded-xl border text-xs ${
                    reached
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/70 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                      {step.title}
                    </span>
                    {reached && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    )}
                  </div>
                  <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white block mt-0.5">
                    {formatCurrency(step.amount, hideValues)}
                  </strong>
                </div>
              );
            })}
          </div>

          {/* Simulador de Patrimônio Futuro guardando todo mês na Caixinha (100% CDI) */}
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                Se você guardar{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {formatCurrency(monthlySaveForProjection, hideValues)}/mês
                </strong>{' '}
                na Caixinha (100% CDI):
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {projections.map((p) => (
                <div
                  key={p.months}
                  className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800"
                >
                  <span className="text-[10px] text-slate-400 block">
                    {p.label}
                  </span>
                  <strong className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(p.amount, hideValues)}
                  </strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Coluna Direita (5 cols): Projeção Próximos 3 Meses + Alocador de Tetos */}
        <div className="lg:col-span-5 space-y-3">
          {/* Projeção de Caixa para os Próximos 3 Meses */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <CalendarRange className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                  Projeção para os Próximos 3 Meses
                </h3>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Considerando seus gastos fixos, faturas e parcelas
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {next3MonthsForecast.map((f) => (
                <div
                  key={f.month}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900 dark:text-white block">
                      {f.label} ({formatMonthYear(f.month)})
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Comprometido: {formatCurrency(f.committed, hideValues)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block">
                      Sobra prevista:
                    </span>
                    <strong
                      className={`font-extrabold ${
                        f.free >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatCurrency(f.free, hideValues)}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Assistente Automático de Tetos por Categoria */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Wand2 className="w-4 h-4 text-emerald-600" />
                Tetos Mensais por Categoria
              </span>
              <span className="text-[11px] text-slate-500">
                Soma atual: {formatCurrency(totalCategoryBudgets, hideValues)}
              </span>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Quer distribuir automaticamente seu teto de gastos entre Moradia,
              Supermercado, Transporte, Lazer e Saúde com base na sua renda?
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleAutoDistributeLimits}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
              >
                {autoDistributedFeedback ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Tetos Distribuídos!
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3.5 h-3.5" />
                    Sugerir Tetos Automaticamente
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onGoToBudgets}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                <span>Ajustar Categorias</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
