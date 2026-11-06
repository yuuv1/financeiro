export type TransactionType = 'income' | 'expense';

export type PaymentMethod =
  | 'pix'
  | 'debit'
  | 'credit'
  | 'boleto'
  | 'rdb'
  | 'invoice_payment'
  | 'transfer'
  | 'other';

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: TransactionType;
  monthly_limit: number;
}

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: TransactionType;
  category_id: string;
  date: string; // YYYY-MM-DD
  is_paid: boolean;
  is_recurring: boolean;
  notes?: string;
  calendar_event_id?: string | null;
  external_id?: string | null;
  payment_method?: PaymentMethod | null;
  merchant?: string | null;
}

export interface CreditCard {
  id: string;
  name: string;
  brand: 'Mastercard' | 'Visa' | 'Elo' | 'Amex' | 'Hipercard' | 'Outro';
  color: string;
  credit_limit: number;
  closing_day: number;
  due_day: number;
}

export interface CardInvoice {
  id: string;
  card_id: string;
  month: string; // YYYY-MM
  amount: number;
  is_paid: boolean;
  paid_at?: string | null;
  notes?: string | null;
  calendar_event_id?: string | null;
}

export interface SavingsGoal {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number;
  color: string;
  icon: string;
}

export interface CalendarReminder {
  id: string;
  source_type: 'transaction' | 'invoice' | 'custom';
  source_id?: string | null;
  title: string;
  amount: number;
  due_date: string; // YYYY-MM-DD
  reminder_time: string; // HH:mm
  reminder_minutes: number; // ex: 1440 = 1 dia antes
  google_event_id?: string | null;
  google_event_link?: string | null;
  is_paid: boolean;
  notes?: string | null;
}

export interface PlanningConfig {
  planned_income: number; // Renda mensal planejada (0 = usa as entradas do mês automaticamente)
  essential_pct: number; // % ideal para Essenciais/Fixos (ex: 50)
  lifestyle_pct: number; // % ideal para Estilo de Vida/Variáveis (ex: 30)
  savings_pct: number; // % ideal para Futuro/Reserva/Caixinhas (ex: 20)
  emergency_months: number; // Quantos meses de custo de vida quer ter de Reserva de Emergência (ex: 6)
  monthly_savings_target: number; // Meta de aporte mensal em R$ (0 = usa savings_pct da renda)
}

export interface FinanceState {
  categories: Category[];
  transactions: Transaction[];
  creditCards: CreditCard[];
  cardInvoices: CardInvoice[];
  savingsGoals: SavingsGoal[];
  calendarReminders: CalendarReminder[];
  planningConfig: PlanningConfig;
}

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  enabled: boolean;
}
