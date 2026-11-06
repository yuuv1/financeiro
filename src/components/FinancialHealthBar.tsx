import React from 'react';
import { Activity, Bell, CheckCircle2 } from 'lucide-react';
import { formatCurrency } from '../utils/format';

interface UpcomingCardAlert {
  cardId: string;
  cardName: string;
  amount: number;
  dueDay: number;
  daysLeft: number;
}

interface FinancialHealthBarProps {
  monthIncomeTotal: number;
  monthExpenseTotal: number;
  monthInvoicesTotal: number;
  hideValues: boolean;
  upcomingAlerts: UpcomingCardAlert[];
  onPayInvoiceQuick: (cardId: string) => void;
}

export const FinancialHealthBar: React.FC<FinancialHealthBarProps> = ({
  monthIncomeTotal,
  monthExpenseTotal,
  monthInvoicesTotal,
  hideValues,
  upcomingAlerts,
  onPayInvoiceQuick,
}) => {
  const totalOutflow = monthExpenseTotal + monthInvoicesTotal;
  const baseReference = Math.max(monthIncomeTotal, totalOutflow, 1);

  const expensePct = Math.min(
    100,
    Math.round((monthExpenseTotal / baseReference) * 100)
  );
  const invoicePct = Math.min(
    100 - expensePct,
    Math.round((monthInvoicesTotal / baseReference) * 100)
  );
  const freeAmount = Math.max(0, monthIncomeTotal - totalOutflow);
  const freePct = Math.max(0, 100 - expensePct - invoicePct);

  const commitmentRate =
    monthIncomeTotal > 0 ? Math.round((totalOutflow / monthIncomeTotal) * 100) : 0;

  return (
    <div className="space-y-2.5">
      {/* Alerta compacto de vencimento próximo */}
      {upcomingAlerts.length > 0 && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/90 dark:border-amber-800/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-amber-950 dark:text-amber-200 min-w-0">
            <Bell className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">
              {upcomingAlerts.map((a, idx) => (
                <span key={a.cardId}>
                  {idx > 0 && ' • '}
                  <strong>{a.cardName}</strong> ({formatCurrency(a.amount, hideValues)}){' '}
                  {a.daysLeft < 0
                    ? `venceu dia ${a.dueDay}`
                    : a.daysLeft === 0
                    ? 'vence HOJE!'
                    : `vence dia ${a.dueDay} (${a.daysLeft}d)`}
                </span>
              ))}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {upcomingAlerts.slice(0, 2).map((a) => (
              <button
                key={a.cardId}
                onClick={() => onPayInvoiceQuick(a.cardId)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded-lg transition cursor-pointer"
              >
                <CheckCircle2 className="w-3 h-3" />
                Pagar {a.cardName.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Barra Compacta de Divisão da Renda */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 px-3.5 py-3 shadow-2xs border border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Divisão da Renda no Mês
            </span>
          </div>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Comprometido:{' '}
            <strong
              className={
                commitmentRate > 90
                  ? 'text-rose-600 dark:text-rose-400'
                  : commitmentRate > 75
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }
            >
              {commitmentRate}%
            </strong>
          </span>
        </div>

        {/* Barra empilhada fina */}
        <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden flex gap-0.5">
          {expensePct > 0 && (
            <div
              style={{ width: `${expensePct}%` }}
              className="h-full bg-rose-500 transition-all duration-500"
            />
          )}
          {invoicePct > 0 && (
            <div
              style={{ width: `${invoicePct}%` }}
              className="h-full bg-violet-500 transition-all duration-500"
            />
          )}
          {freePct > 0 && (
            <div
              style={{ width: `${freePct}%` }}
              className="h-full bg-emerald-500 transition-all duration-500"
            />
          )}
        </div>

        {/* Legenda inline super compacta */}
        <div className="grid grid-cols-3 gap-1.5 mt-2 text-[11px]">
          <div className="flex items-center gap-1.5 truncate">
            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 truncate">
              Gastos ({expensePct}%)
            </span>
          </div>
          <div className="flex items-center gap-1.5 justify-center truncate">
            <span className="w-2 h-2 rounded-full bg-violet-500 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 truncate">
              Cartões ({invoicePct}%)
            </span>
          </div>
          <div className="flex items-center gap-1.5 justify-end truncate">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold truncate">
              Livre: {formatCurrency(freeAmount, hideValues)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
