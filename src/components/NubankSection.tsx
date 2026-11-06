import React, { useState, useMemo, useRef } from 'react';
import {
  Upload,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  CreditCard as CreditCardIcon,
  PiggyBank,
  Check,
  X,
  HelpCircle,
  ClipboardPaste,
  Layers,
  Flame,
  Store,
  Repeat,
  ShieldCheck,
} from 'lucide-react';
import {
  Category,
  CreditCard,
  PaymentMethod,
  SavingsGoal,
  Transaction,
} from '../types/finance';
import {
  computeNubankInsights,
  extractTextFromPdfBuffer,
  NubankParseResult,
  ParsedNubankItem,
  parseNubankContent,
} from '../utils/nubankParser';
import { formatCurrency, formatDateBR, formatMonthYear } from '../utils/format';

interface NubankSectionProps {
  transactions: Transaction[];
  monthTransactions: Transaction[];
  categories: Category[];
  creditCards: CreditCard[];
  savingsGoals: SavingsGoal[];
  selectedMonth: string;
  hideValues: boolean;
  onImportNubankBatch: (payload: {
    newTransactions: Array<Omit<Transaction, 'id'>>;
    updateNubankCardInvoice?: {
      month: string;
      amount: number;
      isPaid: boolean;
    };
    addRdbToGoalAmount?: number;
  }) => void;
}

const METHOD_BADGE: Record<
  PaymentMethod,
  { label: string; classes: string }
> = {
  pix: {
    label: 'Pix',
    classes:
      'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  credit: {
    label: 'Crédito Nubank',
    classes:
      'bg-purple-50 dark:bg-purple-950/70 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  },
  debit: {
    label: 'Débito',
    classes:
      'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  },
  boleto: {
    label: 'Boleto',
    classes:
      'bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800',
  },
  invoice_payment: {
    label: 'Pgto Fatura',
    classes:
      'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  },
  rdb: {
    label: 'Caixinha RDB',
    classes:
      'bg-pink-50 dark:bg-pink-950/70 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800',
  },
  transfer: {
    label: 'Transferência',
    classes:
      'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
  },
  other: {
    label: 'Outro',
    classes:
      'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
  },
};

export const NubankSection: React.FC<NubankSectionProps> = ({
  transactions,
  monthTransactions,
  categories,
  selectedMonth,
  hideValues,
  onImportNubankBatch,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [parseResult, setParseResult] = useState<NubankParseResult | null>(null);
  const [items, setItems] = useState<ParsedNubankItem[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [showPasteBox, setShowPasteBox] = useState<boolean>(false);
  const [pastedText, setPastedText] = useState<string>('');
  const [showHowTo, setShowHowTo] = useState<boolean>(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  // Opções inteligentes ao importar
  const [syncCardInvoice, setSyncCardInvoice] = useState<boolean>(true);
  const [syncRdbToCaixinha, setSyncRdbToCaixinha] = useState<boolean>(true);

  const processRawContent = (raw: string, sourceLabel: string) => {
    setParseError(null);
    setImportSuccessMsg(null);
    const result = parseNubankContent(raw, categories, transactions);

    if (result.items.length === 0) {
      setParseError(
        'Não encontramos linhas de extrato válidas neste arquivo/texto. Verifique se é um arquivo CSV, OFX ou PDF exportado do Nubank.'
      );
      return;
    }

    setFileName(sourceLabel);
    setParseResult(result);
    setItems(result.items);
  };

  const handleFileUpload = async (file: File) => {
    setParseError(null);
    setImportSuccessMsg(null);

    try {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith('.pdf')) {
        const buf = await file.arrayBuffer();
        const extractedText = await extractTextFromPdfBuffer(buf);
        processRawContent(extractedText, file.name);
      } else {
        const text = await file.text();
        processRawContent(text, file.name);
      }
    } catch {
      setParseError('Erro ao ler o arquivo. Tente novamente com CSV ou OFX.');
    }
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pastedText.trim()) return;
    processRawContent(pastedText, 'Texto colado do Nubank');
    setShowPasteBox(false);
  };

  const toggleItemSelection = (id: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, selected: !item.selected } : item
      )
    );
  };

  const updateItemCategory = (id: string, category_id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, category_id } : item))
    );
  };

  const toggleSelectAllNew = (selectAll: boolean) => {
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        selected: selectAll ? !item.isDuplicate && !item.isRdbMovement : false,
      }))
    );
  };

  const selectedItems = useMemo(
    () => items.filter((i) => i.selected),
    [items]
  );

  const netRdbSavedInFile = useMemo(() => {
    if (!parseResult) return 0;
    return Math.max(
      0,
      parseResult.summary.totalRdbDeposited -
        parseResult.summary.totalRdbWithdrawn
    );
  }, [parseResult]);

  const detectedCardInvoiceAmount = useMemo(() => {
    if (!parseResult) return 0;
    if (parseResult.summary.totalCardPurchases > 0) {
      return parseResult.summary.totalCardPurchases;
    }
    return parseResult.summary.totalInvoicePayments;
  }, [parseResult]);

  const handleConfirmImport = () => {
    if (selectedItems.length === 0 && !syncCardInvoice && !syncRdbToCaixinha) {
      return;
    }

    const newTransactions: Array<Omit<Transaction, 'id'>> = selectedItems.map(
      (item) => ({
        description: item.cleanDescription,
        amount: item.amount,
        type: item.type,
        category_id: item.category_id,
        date: item.date,
        is_paid: true,
        is_recurring: item.is_recurring,
        notes:
          item.sourceKind === 'nucard'
            ? 'Importado da Fatura Nubank'
            : 'Importado do Extrato Conta Nubank',
        external_id: item.external_id,
        payment_method: item.payment_method,
        merchant: item.merchant,
      })
    );

    const targetMonth = parseResult?.detectedMonth || selectedMonth;

    onImportNubankBatch({
      newTransactions,
      updateNubankCardInvoice:
        syncCardInvoice && detectedCardInvoiceAmount > 0
          ? {
              month: targetMonth,
              amount: detectedCardInvoiceAmount,
              isPaid:
                parseResult?.detectedFormat === 'nuconta_csv' &&
                parseResult.summary.totalInvoicePayments > 0,
            }
          : undefined,
      addRdbToGoalAmount:
        syncRdbToCaixinha && netRdbSavedInFile > 0
          ? netRdbSavedInFile
          : undefined,
    });

    setImportSuccessMsg(
      `${newTransactions.length} lançamento(s) do Nubank importados e sincronizados com sucesso!`
    );
    setParseResult(null);
    setItems([]);
    setPastedText('');
  };

  // Inteligência útil: se houver um arquivo aberto para revisão, analisa os itens do arquivo;
  // caso contrário, analisa todas as transações registradas no mês selecionado!
  const insightsSource = useMemo(() => {
    if (items.length > 0) {
      return items.map((i) => ({
        description: i.cleanDescription,
        amount: i.amount,
        type: i.type,
        date: i.date,
        payment_method: i.payment_method,
        merchant: i.merchant,
      }));
    }
    return monthTransactions.map((t) => ({
      description: t.description,
      amount: t.amount,
      type: t.type,
      date: t.date,
      payment_method: t.payment_method,
      merchant: t.merchant,
    }));
  }, [items, monthTransactions]);

  const insights = useMemo(
    () => computeNubankInsights(insightsSource),
    [insightsSource]
  );

  return (
    <div className="space-y-3">
      {/* HEADER ROXO NUBANK + BOTÕES DE IMPORTAÇÃO */}
      <div className="rounded-2xl bg-gradient-to-br from-[#820ad1] via-[#6b07ad] to-[#4c057d] text-white p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-bold tracking-wide">
              <Sparkles className="w-3.5 h-3.5 text-purple-200" />
              Leitor Inteligente Nubank (Conta & Cartão)
            </div>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
              Central Nubank — Extratos, Faturas e Raio-X
            </h2>
            <p className="text-xs text-purple-100/90 max-w-2xl leading-relaxed">
              Suba o extrato da sua <strong>Conta do Nubank</strong> ou a{' '}
              <strong>Fatura do Roxinho</strong> (CSV, OFX, PDF ou texto). O
              sistema categoriza tudo sozinho, evita duplicações e revela para
              onde seu dinheiro está indo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.ofx,.pdf,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleFileUpload(file);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-[#820ad1] hover:bg-purple-50 text-xs font-extrabold shadow-xs transition cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Enviar Extrato (.CSV / .OFX / .PDF)
            </button>

            <button
              type="button"
              onClick={() => setShowPasteBox(!showPasteBox)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition cursor-pointer"
            >
              <ClipboardPaste className="w-4 h-4" />
              Colar Texto
            </button>

            <button
              type="button"
              onClick={() => setShowHowTo(!showHowTo)}
              title="Como exportar o extrato no app do Nubank"
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Guia rápido de como exportar do Nubank */}
        {showHowTo && (
          <div className="mt-3.5 pt-3.5 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-purple-100">
            <div className="bg-black/20 p-3 rounded-xl space-y-1">
              <p className="font-bold text-white">
                📱 1. Extrato da Conta Nubank (Pix, Débito e Boletos):
              </p>
              <p className="text-[11px] leading-relaxed">
                No app do Nubank, toque em <strong>Conta</strong> → role até o
                final e toque em <strong>Pedir extrato</strong> → selecione o
                mês e escolha <strong>Exportar em CSV ou OFX</strong>.
              </p>
            </div>
            <div className="bg-black/20 p-3 rounded-xl space-y-1">
              <p className="font-bold text-white">
                💳 2. Fatura do Cartão de Crédito Nubank:
              </p>
              <p className="text-[11px] leading-relaxed">
                No app do Nubank, toque em <strong>Cartão de crédito</strong> →{' '}
                <strong>Resumo de faturas</strong> → escolha a fatura e toque em{' '}
                <strong>Enviar por e-mail (CSV / PDF)</strong> ou cole o texto
                aqui.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* CAIXA PARA COLAR TEXTO DO EXTRATO */}
      {showPasteBox && (
        <form
          onSubmit={handlePasteSubmit}
          className="rounded-2xl bg-white dark:bg-slate-900 p-4 border border-purple-200 dark:border-purple-900 shadow-2xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#820ad1]" />
              Colar linhas do Extrato ou CSV do Nubank
            </h3>
            <button
              type="button"
              onClick={() => setShowPasteBox(false)}
              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <textarea
            rows={5}
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder={`Cole aqui o conteúdo do CSV ou linhas copiadas do PDF/App do Nubank.\nExemplo:\n05/11/2026,-48.90,id-1,Transferência enviada pelo Pix - Supermercado Central\n06/11/2026,-24.90,id-2,Compra no débito - Uber *Trip`}
            className="w-full p-3 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#820ad1]"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPasteBox(false)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-bold bg-[#820ad1] hover:bg-[#6b07ad] text-white rounded-xl cursor-pointer"
            >
              Analisar Extrato
            </button>
          </div>
        </form>
      )}

      {/* MENSAGENS DE SUCESSO OU ERRO */}
      {importSuccessMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{importSuccessMsg}</span>
          </div>
          <button
            onClick={() => setImportSuccessMsg(null)}
            className="p-1 text-emerald-600 hover:text-emerald-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {parseError && (
        <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{parseError}</span>
          </div>
          <button
            onClick={() => setParseError(null)}
            className="p-1 text-rose-600 hover:text-rose-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* =====================================================================
          PAINEL DE REVISÃO E IMPORTAÇÃO QUANDO UM EXTRATO É CARREGADO
      ===================================================================== */}
      {parseResult && items.length > 0 && (
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-4 border-2 border-[#820ad1]/40 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-950 text-[#820ad1] dark:text-purple-300 text-[10px] font-extrabold uppercase">
                  {parseResult.detectedFormat === 'nuconta_csv'
                    ? 'Extrato Conta Nubank (CSV)'
                    : parseResult.detectedFormat === 'nucard_csv'
                    ? 'Fatura Cartão Nubank (CSV)'
                    : parseResult.detectedFormat === 'ofx'
                    ? 'Extrato Nubank (OFX)'
                    : 'Extrato Nubank (Texto/PDF)'}
                </span>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {fileName}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mt-1">
                {items.length} movimentações lidas •{' '}
                <span className="text-[#820ad1] dark:text-purple-400">
                  {selectedItems.length} selecionadas para importar
                </span>
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setParseResult(null);
                  setItems([]);
                }}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl cursor-pointer"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-extrabold bg-[#820ad1] hover:bg-[#6b07ad] text-white rounded-xl shadow-xs transition cursor-pointer"
              >
                <Check className="w-4 h-4" />
                Confirmar Importação ({selectedItems.length})
              </button>
            </div>
          </div>

          {/* Cards de Resumo do Arquivo Lido */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900">
              <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 block">
                Entradas (Pix / Salário)
              </span>
              <strong className="text-sm sm:text-base font-extrabold text-emerald-700 dark:text-emerald-300">
                {formatCurrency(parseResult.summary.totalIncomes, hideValues)}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-900">
              <span className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400 block">
                Saídas Conta (Pix / Débito)
              </span>
              <strong className="text-sm sm:text-base font-extrabold text-rose-700 dark:text-rose-300">
                {formatCurrency(
                  parseResult.summary.totalRegularExpenses,
                  hideValues
                )}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-purple-50/70 dark:bg-purple-950/40 border border-purple-200/70 dark:border-purple-900">
              <span className="text-[10px] font-bold uppercase text-purple-700 dark:text-purple-400 block">
                Cartão / Fatura Nubank
              </span>
              <strong className="text-sm sm:text-base font-extrabold text-purple-700 dark:text-purple-300">
                {formatCurrency(detectedCardInvoiceAmount, hideValues)}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-pink-50/70 dark:bg-pink-950/40 border border-pink-200/70 dark:border-pink-900">
              <span className="text-[10px] font-bold uppercase text-pink-700 dark:text-pink-400 block">
                Guardado Caixinha RDB
              </span>
              <strong className="text-sm sm:text-base font-extrabold text-pink-700 dark:text-pink-300">
                {formatCurrency(netRdbSavedInFile, hideValues)}
              </strong>
            </div>
          </div>

          {/* Automações Inteligentes de Cartão e Caixinha */}
          {(detectedCardInvoiceAmount > 0 || netRdbSavedInFile > 0) && (
            <div className="p-3 rounded-xl bg-purple-50/60 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-800/80 space-y-2">
              <span className="text-[11px] font-extrabold text-[#820ad1] dark:text-purple-300 uppercase tracking-wider block">
                Ações Automáticas Inteligentes
              </span>

              {detectedCardInvoiceAmount > 0 && (
                <label className="flex items-center gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncCardInvoice}
                    onChange={(e) => setSyncCardInvoice(e.target.checked)}
                    className="w-4 h-4 rounded text-[#820ad1]"
                  />
                  <span className="flex items-center gap-1.5">
                    <CreditCardIcon className="w-3.5 h-3.5 text-[#820ad1]" />
                    Atualizar a fatura do{' '}
                    <strong>
                      Cartão Nubank ({formatMonthYear(parseResult.detectedMonth)})
                    </strong>{' '}
                    com{' '}
                    <strong>
                      {formatCurrency(detectedCardInvoiceAmount, hideValues)}
                    </strong>{' '}
                    (cria o cartão Nubank automaticamente se não existir)
                  </span>
                </label>
              )}

              {netRdbSavedInFile > 0 && (
                <label className="flex items-center gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncRdbToCaixinha}
                    onChange={(e) => setSyncRdbToCaixinha(e.target.checked)}
                    className="w-4 h-4 rounded text-pink-600"
                  />
                  <span className="flex items-center gap-1.5">
                    <PiggyBank className="w-3.5 h-3.5 text-pink-600" />
                    Somar{' '}
                    <strong>
                      {formatCurrency(netRdbSavedInFile, hideValues)}
                    </strong>{' '}
                    guardados no RDB direto na sua{' '}
                    <strong>Caixinha / Reserva Nubank</strong>
                  </span>
                </label>
              )}
            </div>
          )}

          {/* Lista Revisável de Transações Lidas */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 dark:text-slate-300">
                Revise as categorias sugeridas antes de salvar:
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleSelectAllNew(true)}
                  className="text-[11px] font-semibold text-[#820ad1] dark:text-purple-400 hover:underline cursor-pointer"
                >
                  Marcar novos
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => toggleSelectAllNew(false)}
                  className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                >
                  Desmarcar todos
                </button>
              </div>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {items.map((item) => {
                const badge = METHOD_BADGE[item.payment_method];
                const matchingCats = categories.filter(
                  (c) => c.type === item.type
                );

                return (
                  <div
                    key={item.id}
                    className={`p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs transition ${
                      item.selected
                        ? 'bg-white dark:bg-slate-900'
                        : 'bg-slate-50/70 dark:bg-slate-900/40 opacity-60'
                    }`}
                  >
                    <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={() => toggleItemSelection(item.id)}
                        className="mt-1 sm:mt-0 w-4 h-4 rounded text-[#820ad1] cursor-pointer shrink-0"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
                            {item.cleanDescription}
                          </span>

                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.2 rounded border ${badge.classes}`}
                          >
                            {badge.label}
                          </span>

                          {item.installmentCurrent && item.installmentTotal && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-purple-100 dark:bg-purple-950 text-[#820ad1] dark:text-purple-300">
                              Parcela {item.installmentCurrent}/
                              {item.installmentTotal}
                            </span>
                          )}

                          {item.isDuplicate && (
                            <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                              Já importado
                            </span>
                          )}
                        </div>

                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          {formatDateBR(item.date)} • {item.rawDescription}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 pl-6 sm:pl-0 shrink-0">
                      <select
                        value={item.category_id}
                        onChange={(e) =>
                          updateItemCategory(item.id, e.target.value)
                        }
                        className="px-2 py-1 text-[11px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 max-w-[150px]"
                      >
                        {matchingCats.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>

                      <span
                        className={`font-extrabold text-xs sm:text-sm whitespace-nowrap ${
                          item.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {item.type === 'income' ? '+' : '-'}
                        {formatCurrency(item.amount, hideValues)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          PAINEL DE INTELIGÊNCIA ÚTIL DO NUBANK (RAIO-X DO MÊS OU DO ARQUIVO)
      ===================================================================== */}
      {insightsSource.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 p-6 border border-slate-200/80 dark:border-slate-800 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-purple-100 dark:bg-purple-950/80 text-[#820ad1] dark:text-purple-400 flex items-center justify-center mx-auto">
            <Sparkles className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Pronto para analisar seu Nubank
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Envie um arquivo <strong>.CSV</strong>, <strong>.OFX</strong> ou{' '}
            <strong>.PDF</strong> do seu Nubank acima (ou cole o texto do
            extrato) para ver instantaneamente seus maiores destinatários de
            Pix, gastos formiguinha, previsão de parcelas e importar tudo
            categorizado.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Dicas e Descobertas Automáticas */}
          {insights.smartTips.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {insights.smartTips.map((tip, idx) => {
                const toneClasses = {
                  emerald:
                    'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/80 text-emerald-900 dark:text-emerald-200',
                  amber:
                    'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/80 text-amber-900 dark:text-amber-200',
                  rose:
                    'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/80 text-rose-900 dark:text-rose-200',
                  violet:
                    'bg-purple-50 dark:bg-purple-950/50 border-purple-200 dark:border-purple-800/80 text-purple-900 dark:text-purple-200',
                  blue:
                    'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/80 text-blue-900 dark:text-blue-200',
                }[tip.tone];

                return (
                  <div
                    key={idx}
                    className={`p-3.5 rounded-2xl border ${toneClasses} flex items-start gap-2.5`}
                  >
                    <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <h4 className="text-xs font-extrabold">{tip.title}</h4>
                      <p className="text-[11px] opacity-90 leading-relaxed">
                        {tip.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Grid Principal de Inteligência: 3 Cards Analíticos */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            {/* 1. Para onde foi seu dinheiro (Top Destinatários Pix & Lojas) */}
            <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-purple-50 dark:bg-purple-950/70 text-[#820ad1] dark:text-purple-400 flex items-center justify-center">
                    <Store className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      Maiores Destinos do Seu Dinheiro
                    </h3>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Pessoas (Pix) e estabelecimentos que mais somaram saídas
                    </p>
                  </div>
                </div>
              </div>

              {insights.topMerchants.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  Nenhuma saída registrada neste período.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {insights.topMerchants.map((m, i) => (
                    <div key={i} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-4 h-4 rounded-full bg-purple-100 dark:bg-purple-950 text-[#820ad1] dark:text-purple-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                            {i + 1}
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-200 truncate">
                            {m.name}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            ({m.count}x)
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <strong className="text-slate-900 dark:text-white">
                            {formatCurrency(m.total, hideValues)}
                          </strong>
                          <span className="text-[10px] text-slate-400 ml-1">
                            ({m.percentage}%)
                          </span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, m.percentage)}%` }}
                          className="h-full bg-[#820ad1] rounded-full"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Divisão por Modalidade Nubank (Pix vs Cartão vs Débito vs Boleto) + Gastos Formiguinha */}
            <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3.5">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    Como Você Mais Paga no Nubank
                  </h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Pix vs. Roxinho (Crédito) vs. Débito vs. Boleto
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                {insights.byMethod.map((bm) => (
                  <div key={bm.method} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {bm.label}{' '}
                        <span className="text-[10px] text-slate-400">
                          ({bm.count}x)
                        </span>
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {formatCurrency(bm.total, hideValues)}{' '}
                        <span className="text-[10px] text-slate-400">
                          ({bm.percentage}%)
                        </span>
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        style={{
                          width: `${Math.min(100, bm.percentage)}%`,
                          backgroundColor: bm.color,
                        }}
                        className="h-full rounded-full"
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Detector de Gastos Formiguinha (<= R$ 50) */}
              <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/40 border border-amber-200/70 dark:border-amber-800/70 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-amber-600" />
                    Gastos Formiguinha (≤ R$ 50)
                  </span>
                  <span className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                    {formatCurrency(insights.smallExpenses.total, hideValues)}
                  </span>
                </div>
                <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                  Foram <strong>{insights.smallExpenses.count}</strong> pequenos
                  gastos (média de{' '}
                  {formatCurrency(insights.smallExpenses.average, hideValues)}),
                  representando{' '}
                  <strong>{insights.smallExpenses.percentageOfTotal}%</strong> de
                  tudo que saiu.
                </p>
              </div>
            </div>

            {/* 3. Radar de Parcelas do Roxinho & Assinaturas */}
            <div className="lg:col-span-3 rounded-2xl bg-white dark:bg-slate-900 p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                  <Repeat className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    Parcelas & Recorrências
                  </h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Comprometimento das próximas faturas
                  </p>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">
                    Próxima fatura já tem:
                  </span>
                  <strong className="text-[#820ad1] dark:text-purple-400">
                    {formatCurrency(
                      insights.installments.nextMonthCommitted,
                      hideValues
                    )}
                  </strong>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 dark:text-slate-400">
                    Total futuro restante:
                  </span>
                  <strong className="text-slate-700 dark:text-slate-200">
                    {formatCurrency(
                      insights.installments.remainingTotalFuture,
                      hideValues
                    )}
                  </strong>
                </div>
              </div>

              {insights.installments.items.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {insights.installments.items.map((inst, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between text-[11px] py-1 border-b border-slate-100 dark:border-slate-800 last:border-0"
                    >
                      <div className="min-w-0 pr-2">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 block truncate">
                          {inst.description}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Faltam {inst.remainingMonths}x
                        </span>
                      </div>
                      <strong className="text-slate-900 dark:text-white shrink-0">
                        {formatCurrency(inst.monthlyAmount, hideValues)}
                      </strong>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5 py-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>Nenhum parcelamento pendente detectado.</span>
                </div>
              )}

              {insights.subscriptions.length > 0 && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Assinaturas / Fixos ({insights.subscriptions.length})
                  </span>
                  {insights.subscriptions.slice(0, 4).map((sub, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between text-[11px]"
                    >
                      <span className="text-slate-600 dark:text-slate-300 truncate pr-2">
                        {sub.name}
                      </span>
                      <strong className="text-slate-900 dark:text-white shrink-0">
                        {formatCurrency(sub.amount, hideValues)}
                      </strong>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
