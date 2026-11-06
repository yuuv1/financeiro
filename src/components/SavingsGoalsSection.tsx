import React, { useState } from 'react';
import {
  PiggyBank,
  Plus,
  Check,
  X,
  Trash2,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react';
import { SavingsGoal } from '../types/finance';
import { CategoryIcon } from './CategoryIcon';
import { formatCurrency } from '../utils/format';

interface SavingsGoalsSectionProps {
  goals: SavingsGoal[];
  hideValues: boolean;
  onUpdateGoalAmount: (goalId: string, newAmount: number) => void;
  onAddGoal: (goal: Omit<SavingsGoal, 'id'>) => void;
  onDeleteGoal: (goalId: string) => void;
}

export const SavingsGoalsSection: React.FC<SavingsGoalsSectionProps> = ({
  goals,
  hideValues,
  onUpdateGoalAmount,
  onAddGoal,
  onDeleteGoal,
}) => {
  const [activeGoalId, setActiveGoalId] = useState<string | null>(null);
  const [deltaMode, setDeltaMode] = useState<'add' | 'remove'>('add');
  const [deltaValue, setDeltaValue] = useState('');

  const [showNewModal, setShowNewModal] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('5000');
  const [goalCurrent, setGoalCurrent] = useState('0');

  const totalSaved = goals.reduce((acc, g) => acc + g.current_amount, 0);

  const handleApplyDelta = (goal: SavingsGoal) => {
    const num = parseFloat(deltaValue.replace(',', '.'));
    if (isNaN(num) || num <= 0) {
      setActiveGoalId(null);
      return;
    }
    const nextAmount =
      deltaMode === 'add'
        ? goal.current_amount + num
        : Math.max(0, goal.current_amount - num);
    onUpdateGoalAmount(goal.id, nextAmount);
    setActiveGoalId(null);
    setDeltaValue('');
  };

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalName.trim()) return;
    onAddGoal({
      name: goalName.trim(),
      target_amount: Math.max(
        1,
        parseFloat(goalTarget.replace(',', '.')) || 1000
      ),
      current_amount: Math.max(
        0,
        parseFloat(goalCurrent.replace(',', '.')) || 0
      ),
      color: '#10b981',
      icon: 'piggy-bank',
    });
    setGoalName('');
    setShowNewModal(false);
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <PiggyBank className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Caixinhas / Reserva
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Guardado:{' '}
              <strong className="text-emerald-700 dark:text-emerald-400">
                {formatCurrency(totalSaved, hideValues)}
              </strong>
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 px-2.5 py-1.5 rounded-xl transition cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Caixinha</span>
        </button>
      </div>

      <div className="space-y-2">
        {goals.map((goal) => {
          const pct =
            goal.target_amount > 0
              ? Math.min(
                  100,
                  Math.round((goal.current_amount / goal.target_amount) * 100)
                )
              : 0;
          const isEditing = activeGoalId === goal.id;

          return (
            <div
              key={goal.id}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-2.5 sm:p-3 bg-slate-50/50 dark:bg-slate-800/40 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    style={{
                      backgroundColor: `${goal.color}22`,
                      color: goal.color,
                    }}
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                  >
                    <CategoryIcon name={goal.icon} className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {goal.name}
                    </h4>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      Meta: {formatCurrency(goal.target_amount, hideValues)} (
                      {pct}%)
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100">
                    {formatCurrency(goal.current_amount, hideValues)}
                  </span>
                  <button
                    onClick={() => {
                      setActiveGoalId(goal.id);
                      setDeltaMode('add');
                      setDeltaValue('');
                    }}
                    title="Guardar valor"
                    className="px-2 py-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <ArrowUpRight className="w-3 h-3" />
                    Guardar
                  </button>
                  <button
                    onClick={() => {
                      setActiveGoalId(goal.id);
                      setDeltaMode('remove');
                      setDeltaValue('');
                    }}
                    title="Resgatar valor"
                    className="px-2 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 rounded-lg inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <ArrowDownLeft className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => onDeleteGoal(goal.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {isEditing ? (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="number"
                    step="10"
                    min="0"
                    autoFocus
                    placeholder={
                      deltaMode === 'add'
                        ? 'Valor para guardar (R$)'
                        : 'Valor para resgatar (R$)'
                    }
                    value={deltaValue}
                    onChange={(e) => setDeltaValue(e.target.value)}
                    className="flex-1 px-2.5 py-1 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  />
                  <button
                    onClick={() => handleApplyDelta(goal)}
                    className="p-1.5 bg-emerald-600 text-white rounded-lg cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setActiveGoalId(null)}
                    className="p-1.5 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 rounded-lg cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="w-full h-1.5 bg-slate-200/70 dark:bg-slate-700 rounded-full overflow-hidden">
                  <div
                    style={{
                      width: `${pct}%`,
                      backgroundColor: goal.color,
                    }}
                    className="h-full rounded-full transition-all duration-500"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-sm w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Nova Caixinha / Meta
              </h3>
              <button
                onClick={() => setShowNewModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateGoal} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Caixinha
                </label>
                <input
                  type="text"
                  required
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  placeholder="Ex: Reserva de Emergência..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Meta Total (R$)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="10"
                    required
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Já Guardado (R$)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    required
                    value={goalCurrent}
                    onChange={(e) => setGoalCurrent(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded-xl cursor-pointer"
                >
                  Criar Caixinha
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
