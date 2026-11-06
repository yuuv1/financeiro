import React, { useState } from 'react';
import {
  CreditCard as CreditCardIcon,
  Plus,
  CheckCircle2,
  Clock,
  AlertCircle,
  Pencil,
  Trash2,
  Calendar,
  RotateCcw,
  Check,
  X,
  ArrowRight,
  Sparkles,
  CalendarCheck,
} from 'lucide-react';
import { CreditCard, CardInvoice } from '../types/finance';
import {
  formatCurrency,
  getDaysUntilDue,
  buildGoogleCalendarTemplateUrl,
} from '../utils/format';

interface CreditCardsSectionProps {
  creditCards: CreditCard[];
  cardInvoices: CardInvoice[];
  selectedMonth: string;
  currentBalance: number;
  hideValues: boolean;
  compact?: boolean;
  onSaveInvoice: (
    cardId: string,
    month: string,
    amount: number,
    notes: string,
    isPaid?: boolean
  ) => void;
  onToggleInvoicePaid: (cardId: string, month: string) => void;
  onAddCard: (card: Omit<CreditCard, 'id'>) => void;
  onUpdateCard: (card: CreditCard) => void;
  onDeleteCard: (cardId: string) => void;
  onScheduleInvoiceReminder?: (card: CreditCard, invoice: CardInvoice) => void;
}

const CARD_COLORS = [
  { label: 'Roxo (Nubank)', value: '#820ad1' },
  { label: 'Laranja (Itaú/Inter)', value: '#ea580c' },
  { label: 'Verde (Inter/Sicredi)', value: '#16a34a' },
  { label: 'Azul (Caixa/BB)', value: '#2563eb' },
  { label: 'Preto (Black/C6/XP)', value: '#1e293b' },
  { label: 'Vermelho (Santander/Bradesco)', value: '#dc2626' },
  { label: 'Dourado (Gold)', value: '#ca8a04' },
];

export const CreditCardsSection: React.FC<CreditCardsSectionProps> = ({
  creditCards,
  cardInvoices,
  selectedMonth,
  currentBalance,
  hideValues,
  compact = false,
  onSaveInvoice,
  onToggleInvoicePaid,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onScheduleInvoiceReminder,
}) => {
  const [editingInvoiceCardId, setEditingInvoiceCardId] = useState<string | null>(
    null
  );
  const [invoiceAmountInput, setInvoiceAmountInput] = useState<string>('');
  const [invoiceNotesInput, setInvoiceNotesInput] = useState<string>('');

  const [showCardModal, setShowCardModal] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [cardName, setCardName] = useState('');
  const [cardBrand, setCardBrand] = useState<CreditCard['brand']>('Mastercard');
  const [cardColor, setCardColor] = useState('#820ad1');
  const [cardLimit, setCardLimit] = useState('5000');
  const [cardClosingDay, setCardClosingDay] = useState('3');
  const [cardDueDay, setCardDueDay] = useState('10');

  const sortedCards = [...creditCards].sort((a, b) => a.due_day - b.due_day);

  const getInvoiceForCard = (cardId: string): CardInvoice | undefined => {
    return cardInvoices.find(
      (inv) => inv.card_id === cardId && inv.month === selectedMonth
    );
  };

  const startEditInvoice = (card: CreditCard) => {
    const existing = getInvoiceForCard(card.id);
    setEditingInvoiceCardId(card.id);
    setInvoiceAmountInput(existing ? String(existing.amount) : '');
    setInvoiceNotesInput(existing?.notes || '');
  };

  const handleConfirmInvoiceEdit = (cardId: string) => {
    const parsed = parseFloat(invoiceAmountInput.replace(',', '.'));
    const safeAmount = isNaN(parsed) || parsed < 0 ? 0 : parsed;
    const existing = getInvoiceForCard(cardId);
    onSaveInvoice(
      cardId,
      selectedMonth,
      safeAmount,
      invoiceNotesInput.trim(),
      existing?.is_paid ?? false
    );
    setEditingInvoiceCardId(null);
  };

  const openNewCardModal = () => {
    setEditingCard(null);
    setCardName('');
    setCardBrand('Mastercard');
    setCardColor('#820ad1');
    setCardLimit('5000');
    setCardClosingDay('3');
    setCardDueDay('10');
    setShowCardModal(true);
  };

  const openEditCardModal = (card: CreditCard) => {
    setEditingCard(card);
    setCardName(card.name);
    setCardBrand(card.brand);
    setCardColor(card.color);
    setCardLimit(String(card.credit_limit));
    setCardClosingDay(String(card.closing_day));
    setCardDueDay(String(card.due_day));
    setShowCardModal(true);
  };

  const handleSaveCardForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardName.trim()) return;
    const limitNum = Math.max(0, parseFloat(cardLimit.replace(',', '.')) || 0);
    const closingNum = Math.min(31, Math.max(1, parseInt(cardClosingDay, 10) || 3));
    const dueNum = Math.min(31, Math.max(1, parseInt(cardDueDay, 10) || 10));

    if (editingCard) {
      onUpdateCard({
        ...editingCard,
        name: cardName.trim(),
        brand: cardBrand,
        color: cardColor,
        credit_limit: limitNum,
        closing_day: closingNum,
        due_day: dueNum,
      });
    } else {
      onAddCard({
        name: cardName.trim(),
        brand: cardBrand,
        color: cardColor,
        credit_limit: limitNum,
        closing_day: closingNum,
        due_day: dueNum,
      });
    }
    setShowCardModal(false);
  };

  let runningBalance = currentBalance;
  const openSchedule = sortedCards
    .map((card) => {
      const inv = getInvoiceForCard(card.id);
      const amount = inv?.amount || 0;
      const isPaid = inv?.is_paid || false;
      if (amount <= 0 || isPaid) return null;
      runningBalance -= amount;
      return {
        card,
        amount,
        balanceAfter: runningBalance,
      };
    })
    .filter(Boolean) as Array<{
    card: CreditCard;
    amount: number;
    balanceAfter: number;
  }>;

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
      {/* Cabeçalho compacto */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
            <CreditCardIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Cartões de Crédito e Faturas
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Toque no valor para editar a fatura do mês
            </p>
          </div>
        </div>

        <button
          onClick={openNewCardModal}
          className="inline-flex items-center gap-1 text-xs font-semibold bg-violet-50 dark:bg-violet-950/70 hover:bg-violet-100 dark:hover:bg-violet-900/60 text-violet-700 dark:text-violet-300 px-2.5 py-1.5 rounded-xl transition cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Cartão</span>
        </button>
      </div>

      {/* Lista / Grid Compacto de Cartões */}
      {sortedCards.length === 0 ? (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 p-6 text-center">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
            Nenhum cartão cadastrado.
          </p>
          <button
            onClick={openNewCardModal}
            className="inline-flex items-center gap-1 text-xs font-semibold bg-violet-600 text-white px-3 py-1.5 rounded-lg"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar Cartão
          </button>
        </div>
      ) : (
        <div
          className={`grid grid-cols-1 ${
            compact ? 'md:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3'
          } gap-2.5`}
        >
          {sortedCards.map((card) => {
            const invoice = getInvoiceForCard(card.id);
            const amount = invoice?.amount || 0;
            const isPaid = invoice?.is_paid || false;
            const notes = invoice?.notes || '';
            const daysUntil = getDaysUntilDue(selectedMonth, card.due_day);
            const limitUsedPct =
              card.credit_limit > 0
                ? Math.min(100, Math.round((amount / card.credit_limit) * 100))
                : 0;
            const availableLimit = Math.max(0, card.credit_limit - amount);
            const isEditingThis = editingInvoiceCardId === card.id;
            const dueDateStr = `${selectedMonth}-${String(card.due_day).padStart(
              2,
              '0'
            )}`;

            const gcalUrl = buildGoogleCalendarTemplateUrl({
              title: `💳 Pagar Fatura ${card.name} — ${formatCurrency(amount)}`,
              dueDate: dueDateStr,
              time: '09:00',
              details: `Fatura do cartão ${card.name}\nValor: ${formatCurrency(
                amount
              )}\n${notes}`,
            });

            return (
              <div
                key={card.id}
                className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800/70 transition overflow-hidden flex flex-col justify-between"
              >
                <div className="p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        style={{ backgroundColor: card.color }}
                        className="w-3 h-7 rounded-full shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                            {card.name}
                          </h3>
                          <span className="text-[10px] text-slate-400 font-medium shrink-0">
                            ({card.brand})
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                          Fecha dia {card.closing_day} •{' '}
                          <strong className="text-slate-700 dark:text-slate-200">
                            Vence dia {card.due_day}
                          </strong>
                        </span>
                      </div>
                    </div>

                    {/* Ações e Status no Topo Direito */}
                    <div className="flex items-center gap-1 shrink-0">
                      {amount > 0 && (
                        <>
                          {isPaid ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              Paga
                            </span>
                          ) : daysUntil < 0 ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 px-2 py-0.5 rounded-full">
                              <AlertCircle className="w-2.5 h-2.5" />
                              Vencida
                            </span>
                          ) : daysUntil <= 5 ? (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded-full">
                              <Clock className="w-2.5 h-2.5" />
                              {daysUntil === 0 ? 'Hoje!' : `${daysUntil}d`}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium bg-violet-50 dark:bg-violet-950/80 text-violet-700 dark:text-violet-300 px-2 py-0.5 rounded-full">
                              <Calendar className="w-2.5 h-2.5" />
                              Dia {card.due_day}
                            </span>
                          )}
                        </>
                      )}

                      <button
                        onClick={() => openEditCardModal(card)}
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md cursor-pointer"
                        title="Configurar cartão"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => onDeleteCard(card.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                        title="Excluir cartão"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Valor da Fatura + Botão Pagar na Mesma Linha */}
                  {isEditingThis ? (
                    <div className="bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-violet-200 dark:border-violet-800 space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            Valor da Fatura (R$)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            autoFocus
                            value={invoiceAmountInput}
                            onChange={(e) => setInvoiceAmountInput(e.target.value)}
                            placeholder="0,00"
                            className="w-full px-2.5 py-1 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            Observação
                          </label>
                          <input
                            type="text"
                            value={invoiceNotesInput}
                            onChange={(e) => setInvoiceNotesInput(e.target.value)}
                            placeholder="Ex: Parcela 2/6..."
                            className="w-full px-2.5 py-1 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingInvoiceCardId(null)}
                          className="px-2 py-1 text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleConfirmInvoiceEdit(card.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-violet-600 text-white rounded-lg cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Salvar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div
                        onClick={() => startEditInvoice(card)}
                        className="cursor-pointer group min-w-0"
                        title="Clique para editar o valor da fatura"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-slate-100 group-hover:text-violet-700 dark:group-hover:text-violet-400 transition">
                            {formatCurrency(amount, hideValues)}
                          </span>
                          <span className="text-[10px] font-medium text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/60 px-1.5 py-0.5 rounded">
                            editar
                          </span>
                        </div>
                        {notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[190px]">
                            {notes}
                          </p>
                        )}
                      </div>

                      {/* Ação Rápida Google Calendar + Pagar / Reabrir */}
                      <div className="flex items-center gap-1 shrink-0">
                        {amount > 0 && !isPaid && (
                          <a
                            href={gcalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              if (invoice && onScheduleInvoiceReminder) {
                                onScheduleInvoiceReminder(card, invoice);
                              }
                            }}
                            title={
                              invoice?.calendar_event_id
                                ? 'Sincronizado no Google Calendar (clique para abrir)'
                                : 'Notificar fatura no Google Calendar'
                            }
                            className={`p-1.5 rounded-lg transition ${
                              invoice?.calendar_event_id
                                ? 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-400'
                                : 'bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 text-slate-500 dark:text-slate-400 hover:text-blue-600'
                            }`}
                          >
                            <CalendarCheck className="w-3.5 h-3.5" />
                          </a>
                        )}

                        {amount <= 0 ? (
                          <button
                            onClick={() => startEditInvoice(card)}
                            className="px-2.5 py-1.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 hover:bg-violet-100 rounded-lg transition cursor-pointer"
                          >
                            + Lançar
                          </button>
                        ) : isPaid ? (
                          <button
                            onClick={() =>
                              onToggleInvoicePaid(card.id, selectedMonth)
                            }
                            title="Desfazer pagamento da fatura"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 rounded-lg transition cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Reabrir
                          </button>
                        ) : (
                          <button
                            onClick={() =>
                              onToggleInvoicePaid(card.id, selectedMonth)
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Pagar
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Barra de Limite fina */}
                  <div className="pt-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                      <span>Uso: {limitUsedPct}%</span>
                      <span>
                        Livre: {formatCurrency(availableLimit, hideValues)}
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-200/70 dark:bg-slate-700 rounded-full overflow-hidden">
                      <div
                        style={{
                          width: `${limitUsedPct}%`,
                          backgroundColor:
                            limitUsedPct >= 90
                              ? '#ef4444'
                              : limitUsedPct >= 75
                              ? '#f59e0b'
                              : card.color,
                        }}
                        className="h-full rounded-full transition-all duration-300"
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cronograma de Pagamento Super Compacto */}
      {openSchedule.length > 0 && (
        <div className="rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/50 p-2.5 sm:p-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 mb-2">
            <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
            <span>Ordem de pagamento vs. seu Saldo Hoje:</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {openSchedule.map((item, idx) => {
              const isEnough = item.balanceAfter >= 0;
              return (
                <div
                  key={item.card.id}
                  className="bg-white dark:bg-slate-900 rounded-lg px-2.5 py-2 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 block">
                      {idx + 1}º • Dia {item.card.due_day}
                    </span>
                    <span className="font-bold text-slate-800 dark:text-slate-100 truncate block">
                      {item.card.name}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[11px] font-semibold text-violet-700 dark:text-violet-400 block">
                      -{formatCurrency(item.amount, hideValues)}
                    </span>
                    <span
                      className={`text-[10px] font-bold flex items-center justify-end gap-0.5 ${
                        isEnough
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      <ArrowRight className="w-2.5 h-2.5" />
                      {formatCurrency(item.balanceAfter, hideValues)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Adicionar / Editar Cartão */}
      {showCardModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingCard ? 'Editar Cartão' : 'Novo Cartão de Crédito'}
              </h3>
              <button
                onClick={() => setShowCardModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCardForm} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Nome do Cartão
                </label>
                <input
                  type="text"
                  required
                  value={cardName}
                  onChange={(e) => setCardName(e.target.value)}
                  placeholder="Ex: Nubank, Itaú, Inter..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Bandeira
                  </label>
                  <select
                    value={cardBrand}
                    onChange={(e) =>
                      setCardBrand(e.target.value as CreditCard['brand'])
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Mastercard">Mastercard</option>
                    <option value="Visa">Visa</option>
                    <option value="Elo">Elo</option>
                    <option value="Amex">Amex</option>
                    <option value="Hipercard">Hipercard</option>
                    <option value="Outro">Outro</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Limite Total (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={cardLimit}
                    onChange={(e) => setCardLimit(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Dia Fechamento
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={cardClosingDay}
                    onChange={(e) => setCardClosingDay(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Dia Vencimento
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    required
                    value={cardDueDay}
                    onChange={(e) => setCardDueDay(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Cor
                </label>
                <div className="flex flex-wrap gap-2">
                  {CARD_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setCardColor(c.value)}
                      style={{ backgroundColor: c.value }}
                      className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer ${
                        cardColor === c.value
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white'
                          : 'opacity-80'
                      }`}
                    >
                      {cardColor === c.value && (
                        <Check className="w-3.5 h-3.5 text-white" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCardModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-violet-600 text-white rounded-xl cursor-pointer"
                >
                  {editingCard ? 'Salvar' : 'Criar Cartão'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
