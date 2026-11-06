export function formatCurrency(value: number, hideValues = false): string {
  if (hideValues) {
    return 'R$ ••••';
  }
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value || 0);
}

export function formatMonthYear(monthStr: string): string {
  const [year, month] = monthStr.split('-').map(Number);
  if (!year || !month) return monthStr;
  const date = new Date(year, month - 1, 1);
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    month: 'long',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatShortMonth(monthStr: string): string {
  const [year, month] = monthStr.split('-').map(Number);
  if (!year || !month) return monthStr;
  const date = new Date(year, month - 1, 1);
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    month: 'short',
    year: '2-digit',
  }).format(date);
  return formatted.replace('.', '').toUpperCase();
}

export function formatDateBR(dateStr: string): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function shiftMonth(monthStr: string, delta: number): string {
  const [year, month] = monthStr.split('-').map(Number);
  const d = new Date(year, month - 1 + delta, 1);
  const ny = d.getFullYear();
  const nm = String(d.getMonth() + 1).padStart(2, '0');
  return `${ny}-${nm}`;
}

export function getCurrentMonthStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDaysUntilDue(monthStr: string, dueDay: number): number {
  const [year, month] = monthStr.split('-').map(Number);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const maxDayInMonth = new Date(year, month, 0).getDate();
  const safeDueDay = Math.min(dueDay, maxDayInMonth);
  const dueDate = new Date(year, month - 1, safeDueDay);
  const diffMs = dueDate.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function getDaysUntilDate(dateStr: string): number {
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return 0;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(year, month - 1, day);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function buildGoogleCalendarTemplateUrl(params: {
  title: string;
  dueDate: string; // YYYY-MM-DD
  time?: string; // HH:mm
  details?: string;
}): string {
  const cleanDate = params.dueDate.replace(/-/g, '');
  const [hh = '09', mm = '00'] = (params.time || '09:00').split(':');
  const startStr = `${cleanDate}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
  const endHour = String((parseInt(hh, 10) + 1) % 24).padStart(2, '0');
  const endStr = `${cleanDate}T${endHour}${mm.padStart(2, '0')}00`;

  const url = new URL('https://calendar.google.com/calendar/render');
  url.searchParams.set('action', 'TEMPLATE');
  url.searchParams.set('text', params.title);
  url.searchParams.set('dates', `${startStr}/${endStr}`);
  url.searchParams.set(
    'details',
    params.details || 'Lembrete de conta a pagar gerado pelo Meu Financeiro.'
  );
  url.searchParams.set('ctz', 'America/Sao_Paulo');
  return url.toString();
}
