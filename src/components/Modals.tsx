import React, { useState, useEffect } from 'react';
import {
  X,
  TrendingUp,
  TrendingDown,
  SlidersHorizontal,
  Database,
  Check,
  Copy,
  Download,
  Upload,
  Trash2,
  RotateCcw,
  CloudUpload,
  CheckCircle2,
  AlertCircle,
  CalendarCheck,
  Smartphone,
  Monitor,
  Share2,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import {
  Category,
  Transaction,
  TransactionType,
  SupabaseConfig,
} from '../types/finance';
import { formatCurrency, getTodayDateStr } from '../utils/format';

// ============================================================================
// 1. MODAL DE NOVO / EDITAR LANÇAMENTO (ENTRADA OU SAÍDA)
// ============================================================================
interface TransactionModalProps {
  isOpen: boolean;
  initialType: TransactionType;
  initialCategoryId?: string;
  editingTransaction: Transaction | null;
  categories: Category[];
  selectedMonth: string;
  onClose: () => void;
  onSave: (
    txData: Omit<Transaction, 'id'>,
    existingId?: string,
    createCalendarAlert?: boolean
  ) => void;
  onDelete?: (txId: string) => void;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  initialType,
  initialCategoryId,
  editingTransaction,
  categories,
  selectedMonth,
  onClose,
  onSave,
  onDelete,
}) => {
  const [type, setType] = useState<TransactionType>(initialType);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(getTodayDateStr());
  const [isPaid, setIsPaid] = useState(true);
  const [isRecurring, setIsRecurring] = useState(false);
  const [createCalendarAlert, setCreateCalendarAlert] = useState(true);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingTransaction) {
      setType(editingTransaction.type);
      setDescription(editingTransaction.description);
      setAmount(String(editingTransaction.amount));
      setCategoryId(editingTransaction.category_id);
      setDate(editingTransaction.date);
      setIsPaid(editingTransaction.is_paid);
      setIsRecurring(editingTransaction.is_recurring);
      setCreateCalendarAlert(Boolean(editingTransaction.calendar_event_id));
      setNotes(editingTransaction.notes || '');
    } else {
      setType(initialType);
      setDescription('');
      setAmount('');
      const matchingCats = categories.filter((c) => c.type === initialType);
      setCategoryId(
        initialCategoryId || matchingCats[0]?.id || categories[0]?.id || ''
      );
      const today = getTodayDateStr();
      const defaultDate = today.startsWith(selectedMonth)
        ? today
        : `${selectedMonth}-05`;
      setDate(defaultDate);
      setIsPaid(true);
      setIsRecurring(false);
      setCreateCalendarAlert(true);
      setNotes('');
    }
  }, [
    isOpen,
    editingTransaction,
    initialType,
    initialCategoryId,
    categories,
    selectedMonth,
  ]);

  if (!isOpen) return null;

  const filteredCategories = categories.filter((c) => c.type === type);

  const handleTypeSwitch = (newType: TransactionType) => {
    setType(newType);
    const firstCat = categories.find((c) => c.type === newType);
    if (firstCat) setCategoryId(firstCat.id);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount.replace(',', '.'));
    if (!description.trim() || isNaN(numAmount) || numAmount <= 0) return;

    onSave(
      {
        description: description.trim(),
        amount: numAmount,
        type,
        category_id: categoryId || filteredCategories[0]?.id || '',
        date,
        is_paid: isPaid,
        is_recurring: isRecurring,
        notes: notes.trim() || undefined,
      },
      editingTransaction?.id,
      type === 'expense' && !isPaid && createCalendarAlert
    );
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            {editingTransaction
              ? 'Editar Lançamento'
              : type === 'income'
              ? 'Nova Entrada (Receita)'
              : 'Novo Gasto (Saída)'}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Seletor Entrada vs Saída */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-3.5">
          <button
            type="button"
            onClick={() => handleTypeSwitch('expense')}
            className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              type === 'expense'
                ? 'bg-rose-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TrendingDown className="w-3.5 h-3.5" />
            Saída / Gasto
          </button>
          <button
            type="button"
            onClick={() => handleTypeSwitch('income')}
            className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              type === 'income'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Entrada / Renda
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Descrição
            </label>
            <input
              type="text"
              required
              autoFocus
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                type === 'income'
                  ? 'Ex: Salário, Freela, Pix recebido...'
                  : 'Ex: Supermercado, Energia, Gasolina...'
              }
              className="w-full px-3 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Valor (R$)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0,00"
                className="w-full px-3 py-2.5 text-sm font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Data / Vencimento
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-2.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Categoria
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2.5 text-xs sm:text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {filteredCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Observação (opcional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Pix, referência..."
                className="w-full px-3 py-2.5 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Checkboxes de Status, Recorrência e Google Calendar */}
          <div className="bg-slate-50 dark:bg-slate-800/70 p-3 rounded-xl border border-slate-200/80 dark:border-slate-700 space-y-2.5">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isPaid}
                onChange={(e) => setIsPaid(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {type === 'income'
                  ? 'Já recebi (soma no Saldo Hoje)'
                  : 'Já paguei (desconta do Saldo Hoje)'}
              </span>
            </label>

            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Repetir todo mês (Fixo mensal)
              </span>
            </label>

            {type === 'expense' && !isPaid && (
              <label className="flex items-center gap-2.5 cursor-pointer pt-1.5 border-t border-slate-200/70 dark:border-slate-700">
                <input
                  type="checkbox"
                  checked={createCalendarAlert}
                  onChange={(e) => setCreateCalendarAlert(e.target.checked)}
                  className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs font-semibold text-blue-700 dark:text-blue-400 flex items-center gap-1">
                  <CalendarCheck className="w-3.5 h-3.5" />
                  Criar alerta de vencimento na Agenda
                </span>
              </label>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
            {editingTransaction && onDelete ? (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingTransaction.id);
                  onClose();
                }}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 rounded-xl cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Excluir
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={`px-4 py-2 text-xs font-semibold text-white rounded-xl shadow-2xs transition cursor-pointer ${
                  type === 'income'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {editingTransaction ? 'Salvar' : 'Confirmar'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 2. MODAL DE AJUSTE RÁPIDO DE SALDO
// ============================================================================
interface AdjustBalanceModalProps {
  isOpen: boolean;
  currentBalance: number;
  onClose: () => void;
  onConfirmAdjust: (targetBalance: number) => void;
}

export const AdjustBalanceModal: React.FC<AdjustBalanceModalProps> = ({
  isOpen,
  currentBalance,
  onClose,
  onConfirmAdjust,
}) => {
  const [realBalanceInput, setRealBalanceInput] = useState('');

  useEffect(() => {
    if (isOpen) {
      setRealBalanceInput(
        currentBalance === 0 ? '' : String(currentBalance.toFixed(2))
      );
    }
  }, [isOpen, currentBalance]);

  if (!isOpen) return null;

  const parsedTarget = parseFloat(realBalanceInput.replace(',', '.'));
  const isValid = !isNaN(parsedTarget);
  const difference = isValid ? parsedTarget - currentBalance : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    onConfirmAdjust(parsedTarget);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
            Definir / Ajustar Saldo Atual
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 mb-3">
          Digite quanto você tem disponível hoje somando suas contas/carteira:
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="bg-slate-50 dark:bg-slate-800 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Saldo registrado no app:
            </span>
            <strong className="text-slate-900 dark:text-slate-100">
              {formatCurrency(currentBalance)}
            </strong>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Novo saldo real hoje (R$)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              required
              autoFocus
              placeholder="0,00"
              value={realBalanceInput}
              onChange={(e) => setRealBalanceInput(e.target.value)}
              className="w-full px-3 py-2.5 text-base font-bold bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          {isValid && Math.abs(difference) >= 0.01 && (
            <div className="text-xs bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800">
              Será lançado um ajuste de{' '}
              <strong>
                {difference > 0 ? '+' : ''}
                {formatCurrency(difference)}
              </strong>{' '}
              e sincronizado automaticamente entre PC e Celular.
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl cursor-pointer"
            >
              Salvar Saldo
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 3. MODAL DE INSTALAÇÃO DO APP PWA (PC & CELULAR)
// ============================================================================
interface InstallPwaModalProps {
  isOpen: boolean;
  canInstallNative: boolean;
  isStandalone: boolean;
  onClose: () => void;
  onTriggerNativeInstall: () => void;
}

export const InstallPwaModal: React.FC<InstallPwaModalProps> = ({
  isOpen,
  canInstallNative,
  isStandalone,
  onClose,
  onTriggerNativeInstall,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!isOpen) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = () => {
    if (!appUrl) return;
    navigator.clipboard.writeText(appUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2500);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-lg w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-xs">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                Instalar App (PC e Celular)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sincronização em tempo real via Supabase Nuvem
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3.5">
          {/* Status ou Botão Direto de Instalação Nativa */}
          {isStandalone ? (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                <strong>App já instalado neste dispositivo!</strong> Tudo o que
                você alterar aqui sincroniza automaticamente com seus outros
                aparelhos.
              </span>
            </div>
          ) : canInstallNative ? (
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  Instalação Direta Disponível!
                </p>
                <p className="text-[11px] text-emerald-50 mt-0.5">
                  Clique abaixo para instalar o aplicativo agora mesmo neste
                  dispositivo.
                </p>
              </div>
              <button
                type="button"
                onClick={onTriggerNativeInstall}
                className="px-4 py-2 bg-white text-emerald-700 hover:bg-emerald-50 font-bold text-xs rounded-xl shadow-xs shrink-0 cursor-pointer transition"
              >
                Instalar Agora
              </button>
            </div>
          ) : null}

          {/* Guia Passo a Passo: PC e Celular */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Card 1: No Computador */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Monitor className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                1. Instalar aqui no PC
              </div>
              <ol className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>
                  No <strong>Chrome</strong> ou <strong>Edge</strong>, olhe no
                  canto direito da barra de endereço (ícone de{' '}
                  <strong>computador com seta ⬇️</strong>).
                </li>
                <li>
                  Clique em <strong>Instalar Meu Financeiro</strong>.
                </li>
                <li>
                  Ele ficará salvo na sua Área de Trabalho e Barra de Tarefas
                  como um programa nativo.
                </li>
              </ol>
            </div>

            {/* Card 2: No Celular */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
                <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                2. Instalar no Celular
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1.5 leading-relaxed">
                <p>
                  <strong>No Android (Chrome):</strong> Abra o link abaixo,
                  toque nos <strong>3 pontinhos (⋮)</strong> e em{' '}
                  <strong>"Instalar aplicativo"</strong> ou{' '}
                  <strong>"Adicionar à tela inicial"</strong>.
                </p>
                <p>
                  <strong>No iPhone (Safari):</strong> Abra o link no Safari,
                  toque em <strong>Compartilhar</strong>{' '}
                  <Share2 className="w-3 h-3 inline" /> e escolha{' '}
                  <strong>"Adicionar à Tela de Início"</strong>.
                </p>
              </div>
            </div>
          </div>

          {/* Link para enviar ao celular */}
          <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2">
            <span className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
              Link do seu Sistema (para abrir no celular):
            </span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={appUrl}
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 font-mono"
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shrink-0 cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Link
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
            <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1">
              <RefreshCw className="w-3 h-3" />
              Sincronização automática PC ↔ Celular ativa
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-slate-700 text-white rounded-xl cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 4. MODAL DE BANCO DE DADOS (SUPABASE CLOUD + BACKUP)
// ============================================================================
interface DatabaseSettingsModalProps {
  isOpen: boolean;
  supabaseConfig: SupabaseConfig;
  syncStatus: string | null;
  onClose: () => void;
  onSaveSupabaseConfig: (config: SupabaseConfig) => void;
  onSyncNow: () => void;
  onPullFromCloud: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onResetToEmpty: () => void;
}

const SUPABASE_SQL_SNIPPET = `-- Tabelas sincronizadas em tempo real no seu Supabase (prefixo fin_):
-- fin_categories, fin_transactions, fin_credit_cards, fin_card_invoices, fin_savings_goals, fin_calendar_reminders`;

export const DatabaseSettingsModal: React.FC<DatabaseSettingsModalProps> = ({
  isOpen,
  supabaseConfig,
  syncStatus,
  onClose,
  onSaveSupabaseConfig,
  onSyncNow,
  onPullFromCloud,
  onExportBackup,
  onImportBackup,
  onResetToEmpty,
}) => {
  const [url, setUrl] = useState(supabaseConfig.url);
  const [anonKey, setAnonKey] = useState(supabaseConfig.anonKey);
  const [enabled, setEnabled] = useState(supabaseConfig.enabled);
  const [copiedSql, setCopiedSql] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setUrl(supabaseConfig.url);
      setAnonKey(supabaseConfig.anonKey);
      setEnabled(supabaseConfig.enabled);
      setConfirmReset(false);
    }
  }, [isOpen, supabaseConfig]);

  if (!isOpen) return null;

  const handleCopySql = () => {
    navigator.clipboard.writeText(SUPABASE_SQL_SNIPPET);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSupabaseConfig({
      url: url.trim(),
      anonKey: anonKey.trim(),
      enabled: Boolean(enabled && url.trim() && anonKey.trim()),
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-lg w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-600" />
            Sincronização Nuvem (PC & Celular)
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <form
            onSubmit={handleSave}
            className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Conexão Supabase Realtime (Ativa)
              </span>
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-950 px-2 py-1 rounded-lg cursor-pointer"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-3 h-3" /> Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> Info Tabelas
                  </>
                )}
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                Project URL
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://seu-projeto.supabase.co"
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5">
                Anon / Publishable Key
              </label>
              <input
                type="password"
                value={anonKey}
                onChange={(e) => setAnonKey(e.target.value)}
                placeholder="eyJhbGciOiJIUzI1Ni..."
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => setEnabled(e.target.checked)}
                className="w-4 h-4 rounded text-emerald-600"
              />
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Sincronizar automaticamente entre PC e Celular
              </span>
            </label>

            {syncStatus && (
              <div className="text-[11px] flex items-center gap-1.5 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                {syncStatus.includes('Erro') ? (
                  <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                )}
                <span>{syncStatus}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {supabaseConfig.enabled && (
                <>
                  <button
                    type="button"
                    onClick={onPullFromCloud}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Buscar da Nuvem
                  </button>
                  <button
                    type="button"
                    onClick={onSyncNow}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-lg cursor-pointer"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    Enviar p/ Nuvem
                  </button>
                </>
              )}
              <button
                type="submit"
                className="px-3.5 py-1.5 text-xs font-semibold bg-slate-900 dark:bg-emerald-600 text-white rounded-lg cursor-pointer"
              >
                Salvar Conexão
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Backup e Limpeza
            </h4>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onExportBackup}
                className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                Baixar Backup
              </button>

              <label className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 rounded-xl text-slate-700 dark:text-slate-200 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-slate-500" />
                Importar Backup
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onImportBackup(file);
                  }}
                />
              </label>
            </div>

            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 hover:bg-rose-100 rounded-xl text-rose-700 dark:text-rose-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                Zerar Todos os Dados (Local e Nuvem)
              </button>
            ) : (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/80 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-rose-800 dark:text-rose-200">
                  Tem certeza? Isso apagará tudo para começar do 0.
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetToEmpty();
                      setConfirmReset(false);
                    }}
                    className="px-2.5 py-1 text-xs font-bold bg-rose-600 text-white rounded-lg cursor-pointer"
                  >
                    Sim, Zerar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
