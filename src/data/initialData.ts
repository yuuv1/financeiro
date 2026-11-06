import { FinanceState, Category, PlanningConfig } from '../types/finance';

export const DEFAULT_PLANNING_CONFIG: PlanningConfig = {
  planned_income: 0,
  essential_pct: 50,
  lifestyle_pct: 30,
  savings_pct: 20,
  emergency_months: 6,
  monthly_savings_target: 0,
};

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'cat-moradia',
    name: 'Moradia e Contas',
    icon: 'home',
    color: '#3b82f6',
    type: 'expense',
    monthly_limit: 0,
  },
  {
    id: 'cat-mercado',
    name: 'Supermercado',
    icon: 'shopping-cart',
    color: '#10b981',
    type: 'expense',
    monthly_limit: 0,
  },
  {
    id: 'cat-transporte',
    name: 'Transporte e Combustível',
    icon: 'car',
    color: '#f59e0b',
    type: 'expense',
    monthly_limit: 0,
  },
  {
    id: 'cat-lazer',
    name: 'Lazer e Restaurantes',
    icon: 'utensils',
    color: '#ec4899',
    type: 'expense',
    monthly_limit: 0,
  },
  {
    id: 'cat-saude',
    name: 'Saúde e Farmácia',
    icon: 'heart-pulse',
    color: '#ef4444',
    type: 'expense',
    monthly_limit: 0,
  },
  {
    id: 'cat-assinaturas',
    name: 'Assinaturas e Internet',
    icon: 'tv',
    color: '#8b5cf6',
    type: 'expense',
    monthly_limit: 0,
  },
  {
    id: 'cat-outros-gastos',
    name: 'Outros Gastos',
    icon: 'package',
    color: '#64748b',
    type: 'expense',
    monthly_limit: 0,
  },
  {
    id: 'cat-salario',
    name: 'Salário Principal',
    icon: 'wallet',
    color: '#059669',
    type: 'income',
    monthly_limit: 0,
  },
  {
    id: 'cat-extra',
    name: 'Renda Extra / Freela',
    icon: 'sparkles',
    color: '#0284c7',
    type: 'income',
    monthly_limit: 0,
  },
  {
    id: 'cat-ajuste',
    name: 'Ajuste de Saldo / Reserva',
    icon: 'SlidersHorizontal',
    color: '#475569',
    type: 'income',
    monthly_limit: 0,
  },
];

export function buildInitialData(): FinanceState {
  return {
    categories: DEFAULT_CATEGORIES,
    creditCards: [],
    cardInvoices: [],
    transactions: [],
    savingsGoals: [],
    calendarReminders: [],
    planningConfig: DEFAULT_PLANNING_CONFIG,
  };
}
