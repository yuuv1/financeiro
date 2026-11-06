import React from 'react';
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  CreditCard as CreditCardIcon,
  SlidersHorizontal,
  Plus,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { formatCurrency } from '../utils/format';

interface SummaryCardsProps {
  currentBalance: number;
  monthIncomePaid: number;
  monthIncomePending: number;
  monthExpensePaid: number;
  monthExpensePending: number;
  monthInvoicesOpen: number;
  monthInvoicesPaid: number;
  projectedFreeBalance: number;
  hideValues: boolean;
  onOpenAdjustBalance: () => void;
  onQuickAddIncome: () => void;
  onQuickAddExpense: () => void;
  onGoToCards: () => void;
}

export const SummaryCards: React.FC<SummaryCardsProps> = ({
  currentBalance,
  monthIncomePaid,
  monthIncomePending,
  monthExpensePaid,
  monthExpensePending,
  monthInvoicesOpen,
  monthInvoicesPaid,
  projectedFreeBalance,
  hideValues,
  onOpenAdjustBalance,
  onQuickAddIncome,
  onQuickAddExpense,
  onGoToCards,
}) => {
  const totalMonthIncome = monthIncomePaid + monthIncomePending;
  const totalMonthExpense = monthExpensePaid + monthExpensePending;
  const totalMonthInvoices = monthInvoicesOpen + monthInvoicesPaid;
  const canCoverOpenInvoices = currentBalance >= monthInvoicesOpen;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3">
      {/* 1. CARD PRINCIPAL: SALDO DISPONÍVEL HOJE + SOBRA PREVISTA */}
      <div className="lg:col-span-4 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 dark:from-emerald-950/90 dark:via-slate-900 dark:to-slate-900 text-white p-3.5 sm:p-4 shadow-sm border border-slate-700/60 dark:border-emerald-800/40 flex flex-col justify-between">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              <Wallet className="w-3.5 h-3.5" />
              Saldo Disponível Hoje
            </span>
            <div className="text-2xl sm:text-2xl font-extrabold tracking-tight mt-0.5 leading-tight">
              {formatCurrency(currentBalance, hideValues)}
            </div>
          </div>

          <button
            onClick={onOpenAdjustBalance}
            title="Ajustar para bater com o saldo do banco"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-200 hover:text-white bg-white/10 hover:bg-white/15 px-2.5 py-1 rounded-lg transition cursor-pointer shrink-0"
          >
            <SlidersHorizontal className="w-3 h-3" />
            Ajustar
          </button>
        </div>

        <div className="mt-2.5 pt-2 border-t border-white/10 flex items-center justify-between text-[11px]">
          <span className="text-slate-300">
            Sobra livre no mês (após cartões/contas):
          </span>
          <span
            className={`font-bold px-2 py-0.5 rounded-md ${
              projectedFreeBalance >= 0
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-rose-500/20 text-rose-300'
            }`}
          >
            {formatCurrency(projectedFreeBalance, hideValues)}
          </span>
        </div>
      </div>

      {/* 2, 3 e 4: MINI-CARDS COMPACTOS (LADO A LADO NO CELULAR E DESKTOP) */}
      <div className="lg:col-span-8 grid grid-cols-3 gap-2 sm:gap-3">
        {/* ENTRADAS */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-2.5 sm:p-3.5 shadow-2xs border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                <TrendingUp className="w-3.5 h-3.5 hidden xs:inline text-emerald-600 dark:text-emerald-400 shrink-0" />
                Entradas
              </span>
              <button
                onClick={onQuickAddIncome}
                title="Nova Entrada"
                className="w-6 h-6 sm:w-auto sm:h-auto sm:px-2 sm:py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 inline-flex items-center justify-center gap-0.5 text-[11px] font-semibold transition cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Add</span>
              </button>
            </div>

            <div className="text-sm sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
              {formatCurrency(totalMonthIncome, hideValues)}
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 gap-0.5">
            <span className="truncate">
              Rec:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {formatCurrency(monthIncomePaid, hideValues)}
              </strong>
            </span>
            {monthIncomePending > 0 && (
              <span className="truncate text-slate-400 dark:text-slate-500">
                Falta: {formatCurrency(monthIncomePending, hideValues)}
              </span>
            )}
          </div>
        </div>

        {/* GASTOS DO MÊS */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-2.5 sm:p-3.5 shadow-2xs border border-slate-200/80 dark:border-slate-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                <TrendingDown className="w-3.5 h-3.5 hidden xs:inline text-rose-600 dark:text-rose-400 shrink-0" />
                Gastos
              </span>
              <button
                onClick={onQuickAddExpense}
                title="Novo Gasto"
                className="w-6 h-6 sm:w-auto sm:h-auto sm:px-2 sm:py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/70 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 inline-flex items-center justify-center gap-0.5 text-[11px] font-semibold transition cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Add</span>
              </button>
            </div>

            <div className="text-sm sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
              {formatCurrency(totalMonthExpense, hideValues)}
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 gap-0.5">
            <span className="truncate">
              Pago:{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                {formatCurrency(monthExpensePaid, hideValues)}
              </strong>
            </span>
            {monthExpensePending > 0 && (
              <span className="truncate text-amber-700 dark:text-amber-400 font-medium">
                Pend: {formatCurrency(monthExpensePending, hideValues)}
              </span>
            )}
          </div>
        </div>

        {/* FATURAS DE CARTÃO */}
        <div
          onClick={onGoToCards}
          className="rounded-2xl bg-white dark:bg-slate-900 p-2.5 sm:p-3.5 shadow-2xs border border-slate-200/80 dark:border-slate-800 hover:border-violet-300 dark:hover:border-violet-700 flex flex-col justify-between cursor-pointer transition"
        >
          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-violet-700 dark:text-violet-400">
                <CreditCardIcon className="w-3.5 h-3.5 hidden xs:inline text-violet-600 dark:text-violet-400 shrink-0" />
                Cartões
              </span>
              {monthInvoicesOpen === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : canCoverOpenInvoices ? (
                <span
                  title="Seu saldo hoje cobre as faturas abertas"
                  className="text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 rounded hidden sm:inline"
                >
                  Saldo cobre
                </span>
              ) : (
                <span title="Saldo atual menor que faturas abertas">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                </span>
              )}
            </div>

            <div className="text-sm sm:text-lg font-extrabold text-slate-900 dark:text-slate-100 truncate">
              {formatCurrency(totalMonthInvoices, hideValues)}
            </div>
          </div>

          <div className="mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 gap-0.5">
            <span className="truncate">
              Aberto:{' '}
              <strong className="text-violet-700 dark:text-violet-400">
                {formatCurrency(monthInvoicesOpen, hideValues)}
              </strong>
            </span>
            {monthInvoicesPaid > 0 && (
              <span className="truncate text-emerald-700 dark:text-emerald-400">
                Pago: {formatCurrency(monthInvoicesPaid, hideValues)}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
