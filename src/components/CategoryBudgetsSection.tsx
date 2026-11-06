import React, { useState } from 'react';
import {
  Target,
  Plus,
  Pencil,
  Check,
  X,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { Category, Transaction } from '../types/finance';
import { CategoryIcon, AVAILABLE_ICONS } from './CategoryIcon';
import { formatCurrency } from '../utils/format';

interface CategoryBudgetsSectionProps {
  categories: Category[];
  monthTransactions: Transaction[];
  hideValues: boolean;
  onUpdateCategoryLimit: (categoryId: string, newLimit: number) => void;
  onAddCategory: (cat: Omit<Category, 'id'>) => void;
  onDeleteCategory: (categoryId: string) => void;
  onQuickExpenseInCategory: (categoryId: string) => void;
}

const CATEGORY_COLORS = [
  '#10b981',
  '#3b82f6',
  '#f59e0b',
  '#ec4899',
  '#ef4444',
  '#8b5cf6',
  '#06b6d4',
  '#64748b',
];

export const CategoryBudgetsSection: React.FC<CategoryBudgetsSectionProps> = ({
  categories,
  monthTransactions,
  hideValues,
  onUpdateCategoryLimit,
  onAddCategory,
  onDeleteCategory,
  onQuickExpenseInCategory,
}) => {
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [limitInput, setLimitInput] = useState<string>('');

  const [showNewCatModal, setShowNewCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<'expense' | 'income'>('expense');
  const [newCatLimit, setNewCatLimit] = useState('400');
  const [newCatIcon, setNewCatIcon] = useState('shopping-bag');
  const [newCatColor, setNewCatColor] = useState('#10b981');

  const expenseCategories = categories.filter((c) => c.type === 'expense');

  const spentByCategory: Record<string, { total: number; count: number }> = {};
  monthTransactions
    .filter((t) => t.type === 'expense')
    .forEach((t) => {
      if (!spentByCategory[t.category_id]) {
        spentByCategory[t.category_id] = { total: 0, count: 0 };
      }
      spentByCategory[t.category_id].total += t.amount;
      spentByCategory[t.category_id].count += 1;
    });

  const totalBudgeted = expenseCategories.reduce(
    (acc, c) => acc + (c.monthly_limit || 0),
    0
  );
  const totalSpentInBudgeted = expenseCategories.reduce(
    (acc, c) => acc + (spentByCategory[c.id]?.total || 0),
    0
  );
  const overallPct =
    totalBudgeted > 0
      ? Math.min(100, Math.round((totalSpentInBudgeted / totalBudgeted) * 100))
      : 0;

  const startEditLimit = (cat: Category) => {
    setEditingCatId(cat.id);
    setLimitInput(String(cat.monthly_limit || 0));
  };

  const saveEditLimit = (categoryId: string) => {
    const parsed = parseFloat(limitInput.replace(',', '.'));
    const safeLimit = isNaN(parsed) || parsed < 0 ? 0 : parsed;
    onUpdateCategoryLimit(categoryId, safeLimit);
    setEditingCatId(null);
  };

  const handleCreateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const limitNum =
      newCatType === 'expense'
        ? Math.max(0, parseFloat(newCatLimit.replace(',', '.')) || 0)
        : 0;

    onAddCategory({
      name: newCatName.trim(),
      type: newCatType,
      monthly_limit: limitNum,
      icon: newCatIcon,
      color: newCatColor,
    });
    setNewCatName('');
    setShowNewCatModal(false);
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
      {/* Cabeçalho compacto */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Target className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Limites por Categoria
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {formatCurrency(totalSpentInBudgeted, hideValues)} de{' '}
              {formatCurrency(totalBudgeted, hideValues)} ({overallPct}%)
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowNewCatModal(true)}
          className="inline-flex items-center gap-1 text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 px-2.5 py-1.5 rounded-xl transition cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Categoria</span>
        </button>
      </div>

      {/* Lista Compacta de Categorias */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {expenseCategories.map((cat) => {
          const spent = spentByCategory[cat.id]?.total || 0;
          const count = spentByCategory[cat.id]?.count || 0;
          const limit = cat.monthly_limit || 0;
          const rawPct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
          const barPct = limit > 0 ? Math.min(100, rawPct) : 0;
          const diff = limit - spent;
          const isOver = limit > 0 && spent > limit;
          const isWarn = limit > 0 && !isOver && rawPct >= 75;
          const isEditing = editingCatId === cat.id;

          return (
            <div key={cat.id} className="py-2.5 first:pt-1 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    style={{
                      backgroundColor: `${cat.color}22`,
                      color: cat.color,
                    }}
                    className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  >
                    <CategoryIcon name={cat.icon} className="w-4 h-4" />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                        {cat.name}
                      </span>
                      {limit > 0 && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                            isOver
                              ? 'bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400'
                              : isWarn
                              ? 'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {rawPct}%
                        </span>
                      )}
                    </div>

                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {limit === 0 ? (
                        <button
                          onClick={() => startEditLimit(cat)}
                          className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium cursor-pointer"
                        >
                          + Definir teto
                        </button>
                      ) : isOver ? (
                        <span className="text-rose-600 dark:text-rose-400 font-medium inline-flex items-center gap-0.5">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          Passou {formatCurrency(Math.abs(diff), hideValues)}
                        </span>
                      ) : (
                        <span>
                          Livre:{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            {formatCurrency(diff, hideValues)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div
                    onClick={() => startEditLimit(cat)}
                    className="text-right cursor-pointer mr-1"
                    title="Toque para editar o teto mensal"
                  >
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 block leading-tight">
                      {formatCurrency(spent, hideValues)}
                    </span>
                    {limit > 0 && (
                      <span className="text-[10px] text-slate-400 block leading-tight">
                        de {formatCurrency(limit, hideValues)}
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => onQuickExpenseInCategory(cat.id)}
                    title="Lançar gasto nesta categoria"
                    className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>

                  <button
                    onClick={() => startEditLimit(cat)}
                    title="Editar teto mensal"
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>

                  {count === 0 && (
                    <button
                      onClick={() => onDeleteCategory(cat.id)}
                      title="Excluir categoria"
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {isEditing ? (
                <div className="mt-2 p-2 bg-slate-50 dark:bg-slate-800 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center gap-2">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
                    Teto (R$):
                  </span>
                  <input
                    type="number"
                    step="10"
                    min="0"
                    autoFocus
                    value={limitInput}
                    onChange={(e) => setLimitInput(e.target.value)}
                    className="flex-1 px-2.5 py-1 text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <button
                    onClick={() => saveEditLimit(cat.id)}
                    className="p-1.5 bg-emerald-600 text-white rounded-lg cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => setEditingCatId(null)}
                    className="p-1.5 bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-200 rounded-lg cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-1.5">
                  <div
                    style={{ width: `${barPct}%` }}
                    className={`h-full rounded-full transition-all duration-500 ${
                      isOver
                        ? 'bg-rose-500'
                        : isWarn
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Modal Nova Categoria */}
      {showNewCatModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Nova Categoria
              </h3>
              <button
                onClick={() => setShowNewCatModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCategory} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome da Categoria
                </label>
                <input
                  type="text"
                  required
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Ex: Pets, Educação, Academia..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tipo
                  </label>
                  <select
                    value={newCatType}
                    onChange={(e) =>
                      setNewCatType(e.target.value as 'expense' | 'income')
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="expense">Gasto (Saída)</option>
                    <option value="income">Receita (Entrada)</option>
                  </select>
                </div>

                {newCatType === 'expense' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Teto Mensal (R$)
                    </label>
                    <input
                      type="number"
                      step="10"
                      min="0"
                      value={newCatLimit}
                      onChange={(e) => setNewCatLimit(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ícone
                </label>
                <div className="grid grid-cols-6 gap-1.5 max-h-28 overflow-y-auto p-1">
                  {AVAILABLE_ICONS.map((ic) => (
                    <button
                      key={ic.id}
                      type="button"
                      onClick={() => setNewCatIcon(ic.id)}
                      title={ic.label}
                      className={`p-2 rounded-xl border flex items-center justify-center cursor-pointer ${
                        newCatIcon === ic.id
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <CategoryIcon name={ic.id} className="w-4 h-4" />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Cor
                </label>
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewCatColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
                        newCatColor === c
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white'
                          : 'opacity-80'
                      }`}
                    >
                      {newCatColor === c && (
                        <Check className="w-3.5 h-3.5 text-white" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewCatModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-xl cursor-pointer"
                >
                  Criar Categoria
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
