import React, { useState } from 'react';
import {
  ReceiptText,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Repeat,
  Pencil,
  Trash2,
  CopyPlus,
  ChevronRight,
  CalendarCheck,
  Sparkles,
} from 'lucide-react';
import { Category, Transaction } from '../types/finance';
import { CategoryIcon } from './CategoryIcon';
import {
  formatCurrency,
  formatDateBR,
  buildGoogleCalendarTemplateUrl,
} from '../utils/format';

interface TransactionsSectionProps {
  transactions: Transaction[];
  categories: Category[];
  selectedMonth: string;
  hideValues: boolean;
  hasRecurringToImport: boolean;
  compactLimit?: number;
  onViewAll?: () => void;
  onAddIncome: () => void;
  onAddExpense: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (txId: string) => void;
  onTogglePaid: (txId: string) => void;
  onImportRecurring: () => void;
  onScheduleTxReminder?: (tx: Transaction) => void;
  onOpenNubankImporter?: () => void;
}

export const TransactionsSection: React.FC<TransactionsSectionProps> = ({
  transactions,
  categories,
  hideValues,
  hasRecurringToImport,
  compactLimit,
  onViewAll,
  onAddIncome,
  onAddExpense,
  onEditTransaction,
  onDeleteTransaction,
  onTogglePaid,
  onImportRecurring,
  onScheduleTxReminder,
  onOpenNubankImporter,
}) => {
  const [filterType, setFilterType] = useState<
    'all' | 'expense' | 'income' | 'pending' | 'recurring'
  >('all');
  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const categoryMap = new Map<string, Category>(
    categories.map((c) => [c.id, c])
  );

  const filteredTransactions = transactions
    .filter((t) => {
      if (filterType === 'expense' && t.type !== 'expense') return false;
      if (filterType === 'income' && t.type !== 'income') return false;
      if (filterType === 'pending' && t.is_paid) return false;
      if (filterType === 'recurring' && !t.is_recurring) return false;
      if (selectedCatId !== 'all' && t.category_id !== selectedCatId) return false;
      if (
        searchQuery.trim() &&
        !t.description.toLowerCase().includes(searchQuery.trim().toLowerCase()) &&
        !(t.notes || '').toLowerCase().includes(searchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const visibleTransactions = compactLimit
    ? filteredTransactions.slice(0, compactLimit)
    : filteredTransactions;

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
      {/* Cabeçalho Compacto */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
            <ReceiptText className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Lançamentos do Mês ({transactions.length})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Toque em Pago/Pendente para dar baixa
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenNubankImporter && (
            <button
              onClick={onOpenNubankImporter}
              title="Ler e analisar extrato ou fatura do Nubank"
              className="inline-flex items-center gap-1 text-xs font-bold bg-purple-50 dark:bg-purple-950/70 hover:bg-purple-100 text-[#820ad1] dark:text-purple-300 border border-purple-200 dark:border-purple-800 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ler Nubank</span>
            </button>
          )}
          {hasRecurringToImport && (
            <button
              onClick={onImportRecurring}
              title="Gerar fixos do mês anterior"
              className="inline-flex items-center gap-1 text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
            >
              <CopyPlus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Gerar Fixos</span>
            </button>
          )}
          <button
            onClick={onAddIncome}
            className="inline-flex items-center gap-1 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Entrada</span>
          </button>
          <button
            onClick={onAddExpense}
            className="inline-flex items-center gap-1 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1.5 rounded-xl transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Gasto</span>
          </button>
        </div>
      </div>

      {/* Filtros horizontais compactos */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'expense', label: 'Saídas' },
            { id: 'income', label: 'Entradas' },
            { id: 'pending', label: 'Pendentes' },
            { id: 'recurring', label: 'Fixos' },
          ].map((pill) => (
            <button
              key={pill.id}
              onClick={() => setFilterType(pill.id as typeof filterType)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition cursor-pointer ${
                filterType === pill.id
                  ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        {!compactLimit && (
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar..."
                className="w-full sm:w-40 pl-8 pr-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-slate-900 focus:bg-white"
              />
            </div>

            <select
              value={selectedCatId}
              onChange={(e) => setSelectedCatId(e.target.value)}
              className="px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 max-w-[140px]"
            >
              <option value="all">Categorias</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Lista Compacta (1 Linha por Lançamento) */}
      {visibleTransactions.length === 0 ? (
        <div className="py-6 text-center border-t border-slate-100 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Nenhum lançamento para este filtro.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
          {visibleTransactions.map((tx) => {
            const cat = categoryMap.get(tx.category_id);
            const isIncome = tx.type === 'income';
            const shortDate = formatDateBR(tx.date).slice(0, 5);
            const gcalUrl = buildGoogleCalendarTemplateUrl({
              title: `📌 Pagar ${tx.description} — ${formatCurrency(tx.amount)}`,
              dueDate: tx.date,
              time: '09:00',
              details: `Conta a Pagar: ${tx.description}\nCategoria: ${
                cat?.name || 'Geral'
              }\nValor: ${formatCurrency(tx.amount)}`,
            });

            return (
              <div
                key={tx.id}
                className="py-2 flex items-center justify-between gap-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
              >
                <div
                  onClick={() => onEditTransaction(tx)}
                  className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                >
                  <div
                    style={{
                      backgroundColor: cat ? `${cat.color}22` : '#f1f5f9',
                      color: cat ? cat.color : '#475569',
                    }}
                    className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  >
                    <CategoryIcon
                      name={cat?.icon || (isIncome ? 'wallet' : 'package')}
                      className="w-4 h-4"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                        {tx.description}
                      </span>
                      {tx.is_recurring && (
                        <span title="Fixo mensal" className="shrink-0">
                          <Repeat className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
                        </span>
                      )}
                      {tx.calendar_event_id && (
                        <span
                          title="Agendado no Google Calendar"
                          className="shrink-0"
                        >
                          <CalendarCheck className="w-3 h-3 text-blue-500" />
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] sm:text-[11px] text-slate-400 truncate">
                      {shortDate} • {cat?.name || 'Geral'}
                      {tx.notes ? ` • ${tx.notes}` : ''}
                    </div>
                  </div>
                </div>

                {/* Direita: Valor + Status + Google Calendar + Ações */}
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {!isIncome && !tx.is_paid && (
                    <a
                      href={gcalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        onScheduleTxReminder && onScheduleTxReminder(tx)
                      }
                      title="Notificar vencimento no Google Calendar"
                      className={`p-1.5 rounded-lg transition ${
                        tx.calendar_event_id
                          ? 'bg-blue-100 dark:bg-blue-950/80 text-blue-600 dark:text-blue-400'
                          : 'bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-400 hover:text-blue-600'
                      }`}
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <div className="text-right">
                    <span
                      className={`text-xs sm:text-sm font-extrabold block leading-tight ${
                        isIncome
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {isIncome ? '+' : '-'}
                      {formatCurrency(tx.amount, hideValues)}
                    </span>

                    <button
                      onClick={() => onTogglePaid(tx.id)}
                      className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.2 rounded transition cursor-pointer ${
                        tx.is_paid
                          ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100'
                          : 'text-amber-800 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-950/80 hover:bg-amber-200/70'
                      }`}
                    >
                      {tx.is_paid ? (
                        <>
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          {isIncome ? 'Recebido' : 'Pago'}
                        </>
                      ) : (
                        <>
                          <Clock className="w-2.5 h-2.5" />
                          {isIncome ? 'A receber' : 'A pagar'}
                        </>
                      )}
                    </button>
                  </div>

                  <div className="hidden sm:flex items-center gap-0.5">
                    <button
                      onClick={() => onEditTransaction(tx)}
                      className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md cursor-pointer"
                      title="Editar"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => onDeleteTransaction(tx.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                      title="Excluir"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {compactLimit &&
        filteredTransactions.length > compactLimit &&
        onViewAll && (
          <button
            onClick={onViewAll}
            className="w-full py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl flex items-center justify-center gap-1 transition cursor-pointer"
          >
            <span>
              Ver todos os {filteredTransactions.length} lançamentos do mês
            </span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}
    </div>
  );
};
