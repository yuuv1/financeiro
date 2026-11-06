import React, { useState } from 'react';
import {
  CalendarCheck,
  Bell,
  ExternalLink,
  Plus,
  CheckCircle2,
  Clock,
  AlertCircle,
  Trash2,
  RefreshCw,
  Download,
  X,
  BellRing,
} from 'lucide-react';
import { CalendarReminder } from '../types/finance';
import {
  formatCurrency,
  formatDateBR,
  getDaysUntilDate,
  buildGoogleCalendarTemplateUrl,
  getTodayDateStr,
} from '../utils/format';

interface CalendarRemindersSectionProps {
  reminders: CalendarReminder[];
  selectedMonth: string;
  hideValues: boolean;
  compact?: boolean;
  unscheduledCount: number;
  onSyncPendingFromMonth: () => void;
  onAddReminder: (rem: Omit<CalendarReminder, 'id'>) => void;
  onToggleReminderPaid: (remId: string) => void;
  onDeleteReminder: (remId: string) => void;
}

export const CalendarRemindersSection: React.FC<
  CalendarRemindersSectionProps
> = ({
  reminders,
  selectedMonth,
  hideValues,
  compact = false,
  unscheduledCount,
  onSyncPendingFromMonth,
  onAddReminder,
  onToggleReminderPaid,
  onDeleteReminder,
}) => {
  const [showNewModal, setShowNewModal] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(`${selectedMonth}-10`);
  const [reminderTime, setReminderTime] = useState('09:00');
  const [reminderMinutes, setReminderMinutes] = useState('1440');
  const [notes, setNotes] = useState('');
  const [browserNotifStatus, setBrowserNotifStatus] = useState<string | null>(
    null
  );

  // Filtra lembretes do mês selecionado (ou todos se não houver no mês)
  const monthReminders = reminders
    .filter((r) => r.due_date.startsWith(selectedMonth))
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  const visibleReminders = compact
    ? monthReminders.slice(0, 5)
    : monthReminders;

  const handleCreateCustomReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const numAmount = Math.max(0, parseFloat(amount.replace(',', '.')) || 0);
    const formattedTitle =
      numAmount > 0
        ? `🔔 ${title.trim()} — ${formatCurrency(numAmount)}`
        : `🔔 ${title.trim()}`;

    const gcalUrl = buildGoogleCalendarTemplateUrl({
      title: formattedTitle,
      dueDate,
      time: reminderTime,
      details: `Valor: ${formatCurrency(numAmount)}\n${notes.trim()}`,
    });

    onAddReminder({
      source_type: 'custom',
      source_id: null,
      title: formattedTitle,
      amount: numAmount,
      due_date: dueDate,
      reminder_time: reminderTime,
      reminder_minutes: parseInt(reminderMinutes, 10) || 1440,
      google_event_id: null,
      google_event_link: gcalUrl,
      is_paid: false,
      notes: notes.trim() || null,
    });

    setTitle('');
    setAmount('');
    setNotes('');
    setShowNewModal(false);
  };

  const handleRequestBrowserNotif = async () => {
    if (!('Notification' in window)) {
      setBrowserNotifStatus('Navegador não suporta alertas locais.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      const openCount = monthReminders.filter((r) => !r.is_paid).length;
      new Notification('Meu Financeiro — Alertas Ativos!', {
        body: `Você tem ${openCount} contas/faturas agendadas no Google Calendar para este mês.`,
      });
      setBrowserNotifStatus('Alertas ativados!');
    } else {
      setBrowserNotifStatus('Permissão de alerta negada no navegador.');
    }
    setTimeout(() => setBrowserNotifStatus(null), 4000);
  };

  const handleExportICS = () => {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Meu Financeiro//Contas a Pagar//PT-BR',
      'CALSCALE:GREGORIAN',
    ];

    monthReminders.forEach((rem) => {
      const cleanDate = rem.due_date.replace(/-/g, '');
      const [hh = '09', mm = '00'] = (rem.reminder_time || '09:00').split(':');
      const dtStart = `${cleanDate}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
      const dtEnd = `${cleanDate}T${String((parseInt(hh, 10) + 1) % 24).padStart(
        2,
        '0'
      )}${mm.padStart(2, '0')}00`;

      lines.push(
        'BEGIN:VEVENT',
        `UID:${rem.id}@meufinanceiro.app`,
        `DTSTAMP:${getTodayDateStr().replace(/-/g, '')}T120000Z`,
        `DTSTART;TZID=America/Sao_Paulo:${dtStart}`,
        `DTEND;TZID=America/Sao_Paulo:${dtEnd}`,
        `SUMMARY:${rem.title}`,
        `DESCRIPTION:Valor: ${formatCurrency(rem.amount)} - ${rem.notes || 'Conta a pagar'}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT1440M',
        'ACTION:DISPLAY',
        'DESCRIPTION:Lembrete de vencimento Meu Financeiro',
        'END:VALARM',
        'END:VEVENT'
      );
    });

    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], {
      type: 'text/calendar;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `contas-a-pagar-${selectedMonth}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 p-3.5 sm:p-4 border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-3">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                Google Calendar • Alertas de Contas
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/60 px-2 py-0.2 rounded-full shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Conectado
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Notificações automáticas de faturas e contas no seu calendário
            </p>
          </div>
        </div>

        {/* Botões de ação rápida */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {unscheduledCount > 0 && (
            <button
              onClick={onSyncPendingFromMonth}
              title="Agendar todas as contas/faturas abertas deste mês"
              className="inline-flex items-center gap-1 text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Agendar Pendentes ({unscheduledCount})</span>
            </button>
          )}

          {!compact && (
            <>
              <button
                onClick={handleRequestBrowserNotif}
                title="Testar alerta push no navegador"
                className="inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
              >
                <BellRing className="w-3 h-3" />
                <span className="hidden sm:inline">Testar Alerta</span>
              </button>

              <button
                onClick={handleExportICS}
                title="Baixar arquivo .ics para calendário"
                className="inline-flex items-center gap-1 text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span className="hidden sm:inline">.ICS</span>
              </button>
            </>
          )}

          <button
            onClick={() => {
              setDueDate(`${selectedMonth}-10`);
              setShowNewModal(true);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 rounded-xl transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Lembrete</span>
          </button>
        </div>
      </div>

      {browserNotifStatus && (
        <div className="text-xs bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 px-3 py-1.5 rounded-xl border border-blue-200 dark:border-blue-800">
          {browserNotifStatus}
        </div>
      )}

      {/* Lista de Lembretes do Mês */}
      {visibleReminders.length === 0 ? (
        <div className="py-6 text-center border-t border-slate-100 dark:border-slate-800">
          <Bell className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto mb-1.5" />
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Nenhum lembrete agendado para este mês.
          </p>
          {unscheduledCount > 0 && (
            <button
              onClick={onSyncPendingFromMonth}
              className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              Importar {unscheduledCount} contas/faturas abertas deste mês
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
          {visibleReminders.map((rem) => {
            const daysLeft = getDaysUntilDate(rem.due_date);
            const fallbackGcalUrl = buildGoogleCalendarTemplateUrl({
              title: rem.title,
              dueDate: rem.due_date,
              time: rem.reminder_time,
              details: `Valor: ${formatCurrency(rem.amount)}\n${
                rem.notes || 'Gerado pelo Meu Financeiro'
              }`,
            });
            const eventUrl = rem.google_event_link || fallbackGcalUrl;

            return (
              <div
                key={rem.id}
                className="py-2.5 flex items-center justify-between gap-2 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition"
              >
                {/* Esquerda: Data + Título + Status no Calendário */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div
                    className={`w-9 h-9 rounded-xl flex flex-col items-center justify-center shrink-0 text-[10px] font-bold border ${
                      rem.is_paid
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                        : daysLeft < 0
                        ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                        : daysLeft <= 3
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                        : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 border-blue-200/80 dark:border-blue-800'
                    }`}
                  >
                    <span className="leading-none text-xs font-extrabold">
                      {rem.due_date.split('-')[2]}
                    </span>
                    <span className="text-[9px] uppercase opacity-75">
                      /{rem.due_date.split('-')[1]}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`font-bold text-xs sm:text-sm truncate ${
                          rem.is_paid
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {rem.title}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      <span>
                        ⏰ {rem.reminder_time} •{' '}
                        {formatDateBR(rem.due_date)}
                      </span>
                      {rem.google_event_id ? (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.2 rounded">
                          ✓ No Google Calendar
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400">
                          • Lembrete pronto
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Direita: Valor + Botão Abrir Google Calendar + Dar Baixa */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="text-right mr-0.5">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-slate-100 block leading-tight">
                      {formatCurrency(rem.amount, hideValues)}
                    </span>
                    {rem.is_paid ? (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                        Pago
                      </span>
                    ) : daysLeft < 0 ? (
                      <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 inline-flex items-center gap-0.5">
                        <AlertCircle className="w-2.5 h-2.5" />
                        Vencido
                      </span>
                    ) : daysLeft === 0 ? (
                      <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                        Vence HOJE!
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">
                        em {daysLeft}d
                      </span>
                    )}
                  </div>

                  <a
                    href={eventUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={
                      rem.google_event_id
                        ? 'Abrir evento sincronizado no Google Calendar'
                        : 'Adicionar ao Google Calendar'
                    }
                    className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 text-blue-600 dark:text-blue-400 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <button
                    onClick={() => onToggleReminderPaid(rem.id)}
                    title={
                      rem.is_paid ? 'Reabrir conta' : 'Marcar conta como paga'
                    }
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      rem.is_paid
                        ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-400'
                        : 'bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 text-slate-500 dark:text-slate-400 hover:text-emerald-600'
                    }`}
                  >
                    {rem.is_paid ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    onClick={() => onDeleteReminder(rem.id)}
                    title="Remover lembrete"
                    className="p-1 text-slate-400 hover:text-rose-600 rounded-md cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Novo Lembrete no Calendário */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 shadow-xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-blue-600" />
                Novo Alerta de Conta a Pagar
              </h3>
              <button
                onClick={() => setShowNewModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustomReminder} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Qual conta ou pagamento?
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex: Pagar IPVA, Boleto Faculdade, Seguro..."
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Valor (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Data de Vencimento
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Horário do Alerta
                  </label>
                  <input
                    type="time"
                    value={reminderTime}
                    onChange={(e) => setReminderTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Notificar com antecedência
                  </label>
                  <select
                    value={reminderMinutes}
                    onChange={(e) => setReminderMinutes(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                  >
                    <option value="60">1 hora antes</option>
                    <option value="1440">1 dia antes (24h)</option>
                    <option value="2880">2 dias antes</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Código de barras, chave Pix..."
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-xl cursor-pointer"
                >
                  Criar Alerta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
