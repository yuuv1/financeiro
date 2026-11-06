import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Wallet,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Database,
  Plus,
  LayoutDashboard,
  CreditCard as CreditCardIcon,
  Compass,
  ReceiptText,
  CalendarCheck,
  Moon,
  Sun,
  Download,
  RefreshCw,
  SlidersHorizontal,
  TrendingDown,
  Sparkles,
} from 'lucide-react';
import {
  FinanceState,
  Transaction,
  TransactionType,
  CreditCard,
  CardInvoice,
  Category,
  SavingsGoal,
  CalendarReminder,
  PlanningConfig,
  SupabaseConfig,
} from './types/finance';
import {
  formatCurrency,
  formatMonthYear,
  formatShortMonth,
  getCurrentMonthStr,
  getDaysUntilDue,
  getTodayDateStr,
  shiftMonth,
  buildGoogleCalendarTemplateUrl,
} from './utils/format';
import {
  loadLocalState,
  saveLocalState,
  loadSupabaseConfig,
  saveSupabaseConfig,
  getSupabaseClient,
  fetchFromSupabase,
  pushStateToSupabase,
  subscribeToRealtimeSync,
} from './services/storageService';
import { DEFAULT_CATEGORIES, DEFAULT_PLANNING_CONFIG } from './data/initialData';
import { SummaryCards } from './components/SummaryCards';
import { FinancialHealthBar } from './components/FinancialHealthBar';
import { CreditCardsSection } from './components/CreditCardsSection';
import { CategoryBudgetsSection } from './components/CategoryBudgetsSection';
import { TransactionsSection } from './components/TransactionsSection';
import { SavingsGoalsSection } from './components/SavingsGoalsSection';
import { CalendarRemindersSection } from './components/CalendarRemindersSection';
import { FinancialPlanningSection } from './components/FinancialPlanningSection';
import { NubankSection } from './components/NubankSection';
import {
  TransactionModal,
  AdjustBalanceModal,
  DatabaseSettingsModal,
  InstallPwaModal,
} from './components/Modals';

type ActiveTab =
  | 'dashboard'
  | 'planning'
  | 'cards'
  | 'calendar'
  | 'transactions'
  | 'nubank';

const DARK_MODE_KEY = 'meu_financeiro_dark_mode';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function App() {
  const [state, setState] = useState<FinanceState>(() => loadLocalState());
  const [selectedMonth, setSelectedMonth] = useState<string>(() =>
    getCurrentMonthStr()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [hideValues, setHideValues] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DARK_MODE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Modais
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalType, setTxModalType] = useState<TransactionType>('expense');
  const [txModalCategoryId, setTxModalCategoryId] = useState<string | undefined>(
    undefined
  );
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const [adjustBalanceOpen, setAdjustBalanceOpen] = useState(false);
  const [dbSettingsOpen, setDbSettingsOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  // PWA Install state
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone)
    );
  });

  // Supabase Config (já pré-configurado com o banco ativo)
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseConfig>(() =>
    loadSupabaseConfig()
  );
  const [syncStatus, setSyncStatus] = useState<string | null>(
    'Sincronizado • Nuvem'
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Captura o evento nativo de instalação PWA (Chrome / Edge / Android)
  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    // Atalhos do manifest PWA
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const tab = params.get('tab');
    if (action === 'expense') {
      setTxModalType('expense');
      setTxModalOpen(true);
      window.history.replaceState({}, '', '/');
    } else if (action === 'income') {
      setTxModalType('income');
      setTxModalOpen(true);
      window.history.replaceState({}, '', '/');
    } else if (
      tab === 'planning' ||
      tab === 'nubank' ||
      tab === 'cards' ||
      tab === 'calendar' ||
      tab === 'transactions'
    ) {
      setActiveTab(tab);
      window.history.replaceState({}, '', '/');
    }

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleTriggerNativeInstall = async () => {
    if (!deferredPrompt) {
      setInstallModalOpen(true);
      return;
    }
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
      setInstallModalOpen(false);
    }
  };

  // Aplica a classe .dark no HTML
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(DARK_MODE_KEY, String(darkMode));
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    saveLocalState(state);
  }, [state]);

  // Busca dados atualizados da nuvem (usado na abertura, foco de tela e Realtime)
  const pullLatestFromSupabase = useCallback(async () => {
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    setIsSyncing(true);
    const { data, error } = await fetchFromSupabase(client);
    setIsSyncing(false);

    if (error) {
      setSyncStatus(`Erro Supabase: ${error}`);
    } else if (data) {
      setState(data);
      saveLocalState(data);
      setSyncStatus('Sincronizado (PC & Celular)');
    }
  }, [supabaseConfig]);

  // Sincronização em tempo real (Realtime + Focus + Visibility) entre PC e Celular
  useEffect(() => {
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;

    pullLatestFromSupabase();

    const unsubscribeRealtime = subscribeToRealtimeSync(client, () => {
      pullLatestFromSupabase();
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        pullLatestFromSupabase();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      unsubscribeRealtime();
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [pullLatestFromSupabase, supabaseConfig]);

  const syncWithCloudIfEnabled = (nextState: FinanceState) => {
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;
    setIsSyncing(true);
    pushStateToSupabase(client, nextState).then((res) => {
      setIsSyncing(false);
      setSyncStatus(
        res.ok
          ? 'Salvo na nuvem (PC & Celular)'
          : `Erro ao sincronizar: ${res.error}`
      );
    });
  };

  // ==========================================================================
  // CÁLCULOS FINANCEIROS
  // ==========================================================================
  const currentBalance = useMemo(() => {
    const paidIncomes = state.transactions
      .filter((t) => t.type === 'income' && t.is_paid)
      .reduce((acc, t) => acc + t.amount, 0);

    const paidExpenses = state.transactions
      .filter((t) => t.type === 'expense' && t.is_paid)
      .reduce((acc, t) => acc + t.amount, 0);

    const paidInvoices = state.cardInvoices
      .filter((inv) => inv.is_paid)
      .reduce((acc, inv) => acc + inv.amount, 0);

    return paidIncomes - paidExpenses - paidInvoices;
  }, [state.transactions, state.cardInvoices]);

  const monthTransactions = useMemo(() => {
    return state.transactions.filter((t) => t.date.startsWith(selectedMonth));
  }, [state.transactions, selectedMonth]);

  const monthInvoices = useMemo(() => {
    return state.cardInvoices.filter((inv) => inv.month === selectedMonth);
  }, [state.cardInvoices, selectedMonth]);

  const monthIncomePaid = useMemo(
    () =>
      monthTransactions
        .filter((t) => t.type === 'income' && t.is_paid)
        .reduce((acc, t) => acc + t.amount, 0),
    [monthTransactions]
  );

  const monthIncomePending = useMemo(
    () =>
      monthTransactions
        .filter((t) => t.type === 'income' && !t.is_paid)
        .reduce((acc, t) => acc + t.amount, 0),
    [monthTransactions]
  );

  const monthExpensePaid = useMemo(
    () =>
      monthTransactions
        .filter((t) => t.type === 'expense' && t.is_paid)
        .reduce((acc, t) => acc + t.amount, 0),
    [monthTransactions]
  );

  const monthExpensePending = useMemo(
    () =>
      monthTransactions
        .filter((t) => t.type === 'expense' && !t.is_paid)
        .reduce((acc, t) => acc + t.amount, 0),
    [monthTransactions]
  );

  const monthInvoicesOpen = useMemo(
    () =>
      monthInvoices
        .filter((inv) => !inv.is_paid)
        .reduce((acc, inv) => acc + inv.amount, 0),
    [monthInvoices]
  );

  const monthInvoicesPaid = useMemo(
    () =>
      monthInvoices
        .filter((inv) => inv.is_paid)
        .reduce((acc, inv) => acc + inv.amount, 0),
    [monthInvoices]
  );

  const projectedFreeBalance =
    currentBalance +
    monthIncomePending -
    monthExpensePending -
    monthInvoicesOpen;

  const remainingDaysInMonth = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const totalDays = new Date(y, m, 0).getDate();
    if (selectedMonth === getCurrentMonthStr()) {
      return Math.max(1, totalDays - new Date().getDate() + 1);
    }
    return totalDays;
  }, [selectedMonth]);

  const upcomingCardAlerts = useMemo(() => {
    return state.creditCards
      .map((card) => {
        const inv = monthInvoices.find((i) => i.card_id === card.id);
        if (!inv || inv.is_paid || inv.amount <= 0) return null;
        const daysLeft = getDaysUntilDue(selectedMonth, card.due_day);
        if (daysLeft <= 7) {
          return {
            cardId: card.id,
            cardName: card.name,
            amount: inv.amount,
            dueDay: card.due_day,
            daysLeft,
          };
        }
        return null;
      })
      .filter(Boolean) as Array<{
      cardId: string;
      cardName: string;
      amount: number;
      dueDay: number;
      daysLeft: number;
    }>;
  }, [state.creditCards, monthInvoices, selectedMonth]);

  const prevMonthStr = shiftMonth(selectedMonth, -1);
  const recurringFromPrevMonth = useMemo(() => {
    const prevRecurring = state.transactions.filter(
      (t) => t.date.startsWith(prevMonthStr) && t.is_recurring
    );
    return prevRecurring.filter(
      (prevTx) =>
        !monthTransactions.some(
          (currTx) =>
            currTx.description.toLowerCase() ===
              prevTx.description.toLowerCase() && currTx.type === prevTx.type
        )
    );
  }, [state.transactions, prevMonthStr, monthTransactions]);

  const unscheduledBillsCount = useMemo(() => {
    const pendingTxWithoutRem = monthTransactions.filter(
      (t) =>
        t.type === 'expense' &&
        !t.is_paid &&
        !state.calendarReminders.some((r) => r.source_id === t.id)
    ).length;

    const openInvWithoutRem = monthInvoices.filter(
      (inv) =>
        !inv.is_paid &&
        inv.amount > 0 &&
        !state.calendarReminders.some((r) => r.source_id === inv.id)
    ).length;

    return pendingTxWithoutRem + openInvWithoutRem;
  }, [monthTransactions, monthInvoices, state.calendarReminders]);

  const isFreshStart =
    state.transactions.length === 0 &&
    state.creditCards.length === 0 &&
    state.savingsGoals.length === 0;

  // ==========================================================================
  // HANDLERS
  // ==========================================================================
  const handleUpdatePlanningConfig = (nextConfig: PlanningConfig) => {
    setState((prev) => {
      const next = {
        ...prev,
        planningConfig: nextConfig,
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleAutoDistributeCategoryLimits = (
    newLimits: Record<string, number>
  ) => {
    setState((prev) => {
      const next = {
        ...prev,
        categories: prev.categories.map((c) =>
          newLimits[c.id] !== undefined
            ? { ...c, monthly_limit: newLimits[c.id] }
            : c
        ),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleImportNubankBatch = (payload: {
    newTransactions: Array<Omit<Transaction, 'id'>>;
    updateNubankCardInvoice?: {
      month: string;
      amount: number;
      isPaid: boolean;
    };
    addRdbToGoalAmount?: number;
  }) => {
    setState((prev) => {
      const now = Date.now();
      const createdTxs: Transaction[] = payload.newTransactions.map(
        (t, idx) => ({
          ...t,
          id: `tx-nb-${now}-${idx}`,
        })
      );

      let nextCards = [...prev.creditCards];
      let nextInvoices = [...prev.cardInvoices];

      if (
        payload.updateNubankCardInvoice &&
        payload.updateNubankCardInvoice.amount > 0
      ) {
        let nubankCard = nextCards.find((c) =>
          c.name.toLowerCase().includes('nubank')
        );
        if (!nubankCard) {
          nubankCard = {
            id: `card-nubank-${now}`,
            name: 'Nubank',
            brand: 'Mastercard',
            color: '#820ad1',
            credit_limit: Math.max(
              3000,
              Math.ceil(payload.updateNubankCardInvoice.amount / 500) * 500
            ),
            closing_day: 3,
            due_day: 10,
          };
          nextCards.push(nubankCard);
        }

        const invMonth = payload.updateNubankCardInvoice.month;
        const existingInv = nextInvoices.find(
          (i) => i.card_id === nubankCard!.id && i.month === invMonth
        );

        if (existingInv) {
          nextInvoices = nextInvoices.map((i) =>
            i.id === existingInv.id
              ? {
                  ...i,
                  amount: payload.updateNubankCardInvoice!.amount,
                  is_paid:
                    payload.updateNubankCardInvoice!.isPaid || i.is_paid,
                }
              : i
          );
        } else {
          nextInvoices.push({
            id: `inv-nb-${now}`,
            card_id: nubankCard.id,
            month: invMonth,
            amount: payload.updateNubankCardInvoice.amount,
            is_paid: payload.updateNubankCardInvoice.isPaid,
            paid_at: payload.updateNubankCardInvoice.isPaid
              ? getTodayDateStr()
              : null,
            notes: 'Sincronizada via Extrato/Fatura Nubank',
          });
        }
      }

      let nextGoals = [...prev.savingsGoals];
      if (payload.addRdbToGoalAmount && payload.addRdbToGoalAmount > 0) {
        const existingGoal =
          nextGoals.find((g) => g.name.toLowerCase().includes('nubank')) ||
          nextGoals[0];

        if (existingGoal) {
          nextGoals = nextGoals.map((g) =>
            g.id === existingGoal.id
              ? {
                  ...g,
                  current_amount:
                    g.current_amount + payload.addRdbToGoalAmount!,
                }
              : g
          );
        } else {
          nextGoals.push({
            id: `goal-nb-${now}`,
            name: 'Caixinha Nubank (RDB)',
            current_amount: payload.addRdbToGoalAmount,
            target_amount: Math.max(5000, payload.addRdbToGoalAmount * 3),
            color: '#820ad1',
            icon: 'shield-check',
          });
        }
      }

      const next: FinanceState = {
        ...prev,
        transactions: [...createdTxs, ...prev.transactions],
        creditCards: nextCards,
        cardInvoices: nextInvoices,
        savingsGoals: nextGoals,
      };

      if (createdTxs.length > 0) {
        const importedMonth = createdTxs[0].date.slice(0, 7);
        if (importedMonth) {
          setSelectedMonth(importedMonth);
        }
      }

      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleSaveTransaction = (
    txData: Omit<Transaction, 'id'>,
    existingId?: string,
    createCalendarAlert?: boolean
  ) => {
    setState((prev) => {
      const txId =
        existingId ||
        `tx-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      let nextReminders = [...prev.calendarReminders];

      if (createCalendarAlert && txData.type === 'expense' && !txData.is_paid) {
        const title = `📌 Pagar ${txData.description} — ${formatCurrency(
          txData.amount
        )}`;
        const gcalLink = buildGoogleCalendarTemplateUrl({
          title,
          dueDate: txData.date,
          time: '09:00',
          details: `Conta a Pagar: ${txData.description}\nValor: ${formatCurrency(
            txData.amount
          )}`,
        });

        const existingRem = nextReminders.find((r) => r.source_id === txId);
        if (!existingRem) {
          nextReminders.push({
            id: `rem-${Date.now()}`,
            source_type: 'transaction',
            source_id: txId,
            title,
            amount: txData.amount,
            due_date: txData.date,
            reminder_time: '09:00',
            reminder_minutes: 1440,
            google_event_id: null,
            google_event_link: gcalLink,
            is_paid: false,
            notes: txData.notes || null,
          });
        }
      }

      let nextTransactions: Transaction[];
      if (existingId) {
        nextTransactions = prev.transactions.map((t) =>
          t.id === existingId ? { ...txData, id: existingId } : t
        );
      } else {
        const newTx: Transaction = {
          ...txData,
          id: txId,
        };
        nextTransactions = [newTx, ...prev.transactions];
      }

      const next = {
        ...prev,
        transactions: nextTransactions,
        calendarReminders: nextReminders,
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleDeleteTransaction = (txId: string) => {
    setState((prev) => {
      const next = {
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== txId),
        calendarReminders: prev.calendarReminders.filter(
          (r) => r.source_id !== txId
        ),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleToggleTransactionPaid = (txId: string) => {
    setState((prev) => {
      const target = prev.transactions.find((t) => t.id === txId);
      const nextPaid = target ? !target.is_paid : true;
      const next = {
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, is_paid: nextPaid } : t
        ),
        calendarReminders: prev.calendarReminders.map((r) =>
          r.source_id === txId ? { ...r, is_paid: nextPaid } : r
        ),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleImportRecurring = () => {
    if (recurringFromPrevMonth.length === 0) return;
    setState((prev) => {
      const imported: Transaction[] = recurringFromPrevMonth.map((item, idx) => {
        const dayPart = item.date.split('-')[2] || '05';
        return {
          ...item,
          id: `tx-rec-${Date.now()}-${idx}`,
          date: `${selectedMonth}-${dayPart}`,
          is_paid: false,
          calendar_event_id: null,
        };
      });
      const next = {
        ...prev,
        transactions: [...imported, ...prev.transactions],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleAdjustBalance = (targetBalance: number) => {
    const diff = targetBalance - currentBalance;
    if (Math.abs(diff) < 0.01) return;

    const isPositive = diff > 0;
    const newTx: Transaction = {
      id: `tx-adj-${Date.now()}`,
      description: 'Saldo Inicial / Ajuste de Conta',
      amount: Math.abs(diff),
      type: isPositive ? 'income' : 'expense',
      category_id: isPositive ? 'cat-ajuste' : 'cat-outros-gastos',
      date: getTodayDateStr(),
      is_paid: true,
      is_recurring: false,
      notes: `Saldo definido em R$ ${targetBalance.toFixed(2)}`,
    };

    setState((prev) => {
      const next = {
        ...prev,
        transactions: [newTx, ...prev.transactions],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleSaveInvoice = (
    cardId: string,
    month: string,
    amount: number,
    notes: string,
    isPaid = false
  ) => {
    setState((prev) => {
      const existing = prev.cardInvoices.find(
        (i) => i.card_id === cardId && i.month === month
      );
      let nextInvoices;
      if (existing) {
        nextInvoices = prev.cardInvoices.map((i) =>
          i.id === existing.id ? { ...i, amount, notes, is_paid: isPaid } : i
        );
      } else {
        nextInvoices = [
          ...prev.cardInvoices,
          {
            id: `inv-${Date.now()}`,
            card_id: cardId,
            month,
            amount,
            is_paid: isPaid,
            paid_at: isPaid ? getTodayDateStr() : null,
            notes,
          },
        ];
      }
      const next = { ...prev, cardInvoices: nextInvoices };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleToggleInvoicePaid = (cardId: string, month: string) => {
    setState((prev) => {
      const existing = prev.cardInvoices.find(
        (i) => i.card_id === cardId && i.month === month
      );
      if (!existing) return prev;
      const nextPaid = !existing.is_paid;
      const next = {
        ...prev,
        cardInvoices: prev.cardInvoices.map((i) =>
          i.id === existing.id
            ? {
                ...i,
                is_paid: nextPaid,
                paid_at: nextPaid ? getTodayDateStr() : null,
              }
            : i
        ),
        calendarReminders: prev.calendarReminders.map((r) =>
          r.source_id === existing.id ? { ...r, is_paid: nextPaid } : r
        ),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleAddCard = (cardData: Omit<CreditCard, 'id'>) => {
    setState((prev) => {
      const next = {
        ...prev,
        creditCards: [
          ...prev.creditCards,
          { ...cardData, id: `card-${Date.now()}` },
        ],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleUpdateCard = (updatedCard: CreditCard) => {
    setState((prev) => {
      const next = {
        ...prev,
        creditCards: prev.creditCards.map((c) =>
          c.id === updatedCard.id ? updatedCard : c
        ),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleDeleteCard = (cardId: string) => {
    setState((prev) => {
      const removedInvoiceIds = new Set(
        prev.cardInvoices
          .filter((i) => i.card_id === cardId)
          .map((i) => i.id)
      );
      const next = {
        ...prev,
        creditCards: prev.creditCards.filter((c) => c.id !== cardId),
        cardInvoices: prev.cardInvoices.filter((i) => i.card_id !== cardId),
        calendarReminders: prev.calendarReminders.filter(
          (r) => !r.source_id || !removedInvoiceIds.has(r.source_id)
        ),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  // Handlers de Lembretes do Google Calendar
  const handleSyncPendingToCalendar = () => {
    setState((prev) => {
      const newReminders: CalendarReminder[] = [];

      monthTransactions
        .filter(
          (t) =>
            t.type === 'expense' &&
            !t.is_paid &&
            !prev.calendarReminders.some((r) => r.source_id === t.id)
        )
        .forEach((tx, idx) => {
          const title = `📌 Pagar ${tx.description} — ${formatCurrency(
            tx.amount
          )}`;
          newReminders.push({
            id: `rem-tx-${Date.now()}-${idx}`,
            source_type: 'transaction',
            source_id: tx.id,
            title,
            amount: tx.amount,
            due_date: tx.date,
            reminder_time: '09:00',
            reminder_minutes: 1440,
            google_event_id: tx.calendar_event_id || null,
            google_event_link: buildGoogleCalendarTemplateUrl({
              title,
              dueDate: tx.date,
              time: '09:00',
              details: `Conta a Pagar: ${tx.description}\nValor: ${formatCurrency(
                tx.amount
              )}`,
            }),
            is_paid: false,
            notes: tx.notes || null,
          });
        });

      monthInvoices
        .filter(
          (inv) =>
            !inv.is_paid &&
            inv.amount > 0 &&
            !prev.calendarReminders.some((r) => r.source_id === inv.id)
        )
        .forEach((inv, idx) => {
          const card = prev.creditCards.find((c) => c.id === inv.card_id);
          const dueDay = String(card?.due_day || 10).padStart(2, '0');
          const dueDate = `${inv.month}-${dueDay}`;
          const title = `💳 Pagar Fatura ${
            card?.name || 'Cartão'
          } — ${formatCurrency(inv.amount)}`;

          newReminders.push({
            id: `rem-inv-${Date.now()}-${idx}`,
            source_type: 'invoice',
            source_id: inv.id,
            title,
            amount: inv.amount,
            due_date: dueDate,
            reminder_time: '09:00',
            reminder_minutes: 1440,
            google_event_id: inv.calendar_event_id || null,
            google_event_link: buildGoogleCalendarTemplateUrl({
              title,
              dueDate,
              time: '09:00',
              details: `Fatura do cartão ${
                card?.name || ''
              }\nValor: ${formatCurrency(inv.amount)}`,
            }),
            is_paid: false,
            notes: inv.notes || null,
          });
        });

      const next = {
        ...prev,
        calendarReminders: [...prev.calendarReminders, ...newReminders],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleAddCustomReminder = (remData: Omit<CalendarReminder, 'id'>) => {
    setState((prev) => {
      const next = {
        ...prev,
        calendarReminders: [
          ...prev.calendarReminders,
          { ...remData, id: `rem-${Date.now()}` },
        ],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleToggleReminderPaid = (remId: string) => {
    setState((prev) => {
      const target = prev.calendarReminders.find((r) => r.id === remId);
      if (!target) return prev;
      const nextPaid = !target.is_paid;

      const next = {
        ...prev,
        calendarReminders: prev.calendarReminders.map((r) =>
          r.id === remId ? { ...r, is_paid: nextPaid } : r
        ),
        transactions:
          target.source_type === 'transaction' && target.source_id
            ? prev.transactions.map((t) =>
                t.id === target.source_id ? { ...t, is_paid: nextPaid } : t
              )
            : prev.transactions,
        cardInvoices:
          target.source_type === 'invoice' && target.source_id
            ? prev.cardInvoices.map((inv) =>
                inv.id === target.source_id
                  ? {
                      ...inv,
                      is_paid: nextPaid,
                      paid_at: nextPaid ? getTodayDateStr() : null,
                    }
                  : inv
              )
            : prev.cardInvoices,
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleDeleteReminder = (remId: string) => {
    setState((prev) => {
      const next = {
        ...prev,
        calendarReminders: prev.calendarReminders.filter((r) => r.id !== remId),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleScheduleTxReminder = (tx: Transaction) => {
    setState((prev) => {
      if (prev.calendarReminders.some((r) => r.source_id === tx.id)) {
        return prev;
      }
      const title = `📌 Pagar ${tx.description} — ${formatCurrency(tx.amount)}`;
      const next = {
        ...prev,
        calendarReminders: [
          ...prev.calendarReminders,
          {
            id: `rem-tx-${Date.now()}`,
            source_type: 'transaction' as const,
            source_id: tx.id,
            title,
            amount: tx.amount,
            due_date: tx.date,
            reminder_time: '09:00',
            reminder_minutes: 1440,
            google_event_id: tx.calendar_event_id || null,
            google_event_link: buildGoogleCalendarTemplateUrl({
              title,
              dueDate: tx.date,
              time: '09:00',
            }),
            is_paid: tx.is_paid,
            notes: tx.notes || null,
          },
        ],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleScheduleInvoiceReminder = (
    card: CreditCard,
    invoice: CardInvoice
  ) => {
    setState((prev) => {
      if (prev.calendarReminders.some((r) => r.source_id === invoice.id)) {
        return prev;
      }
      const dueDate = `${invoice.month}-${String(card.due_day).padStart(
        2,
        '0'
      )}`;
      const title = `💳 Pagar Fatura ${card.name} — ${formatCurrency(
        invoice.amount
      )}`;
      const next = {
        ...prev,
        calendarReminders: [
          ...prev.calendarReminders,
          {
            id: `rem-inv-${Date.now()}`,
            source_type: 'invoice' as const,
            source_id: invoice.id,
            title,
            amount: invoice.amount,
            due_date: dueDate,
            reminder_time: '09:00',
            reminder_minutes: 1440,
            google_event_id: invoice.calendar_event_id || null,
            google_event_link: buildGoogleCalendarTemplateUrl({
              title,
              dueDate,
              time: '09:00',
            }),
            is_paid: invoice.is_paid,
            notes: invoice.notes || null,
          },
        ],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  // Categorias e Caixinhas
  const handleUpdateCategoryLimit = (categoryId: string, newLimit: number) => {
    setState((prev) => {
      const next = {
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === categoryId ? { ...c, monthly_limit: newLimit } : c
        ),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleAddCategory = (catData: Omit<Category, 'id'>) => {
    setState((prev) => {
      const next = {
        ...prev,
        categories: [
          ...prev.categories,
          { ...catData, id: `cat-${Date.now()}` },
        ],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleDeleteCategory = (categoryId: string) => {
    setState((prev) => {
      const next = {
        ...prev,
        categories: prev.categories.filter((c) => c.id !== categoryId),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleUpdateGoalAmount = (goalId: string, newAmount: number) => {
    setState((prev) => {
      const next = {
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === goalId ? { ...g, current_amount: newAmount } : g
        ),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleAddGoal = (goalData: Omit<SavingsGoal, 'id'>) => {
    setState((prev) => {
      const next = {
        ...prev,
        savingsGoals: [
          ...prev.savingsGoals,
          { ...goalData, id: `goal-${Date.now()}` },
        ],
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleDeleteGoal = (goalId: string) => {
    setState((prev) => {
      const next = {
        ...prev,
        savingsGoals: prev.savingsGoals.filter((g) => g.id !== goalId),
      };
      syncWithCloudIfEnabled(next);
      return next;
    });
  };

  const handleSaveSupabaseConfig = (cfg: SupabaseConfig) => {
    saveSupabaseConfig(cfg);
    setSupabaseConfig(cfg);
    if (!cfg.enabled) {
      setSyncStatus('Modo local ativo');
    }
  };

  const handleManualSync = async () => {
    const client = getSupabaseClient(supabaseConfig);
    if (!client) return;
    setIsSyncing(true);
    setSyncStatus('Sincronizando...');
    const res = await pushStateToSupabase(client, state);
    setIsSyncing(false);
    setSyncStatus(
      res.ok ? 'Salvo na nuvem (PC & Celular)!' : `Erro: ${res.error}`
    );
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meu-financeiro-backup-${getTodayDateStr()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as FinanceState;
        if (parsed.categories && parsed.transactions) {
          setState(parsed);
          syncWithCloudIfEnabled(parsed);
          setDbSettingsOpen(false);
        }
      } catch {
        alert('Arquivo de backup inválido.');
      }
    };
    reader.readAsText(file);
  };

  const handleResetToEmpty = () => {
    const emptyState: FinanceState = {
      categories: DEFAULT_CATEGORIES,
      transactions: [],
      creditCards: [],
      cardInvoices: [],
      savingsGoals: [],
      calendarReminders: [],
      planningConfig: DEFAULT_PLANNING_CONFIG,
    };
    setState(emptyState);
    syncWithCloudIfEnabled(emptyState);
    setDbSettingsOpen(false);
  };

  const openNewIncome = () => {
    setEditingTx(null);
    setTxModalType('income');
    setTxModalCategoryId(undefined);
    setTxModalOpen(true);
  };

  const openNewExpense = (categoryId?: string) => {
    setEditingTx(null);
    setTxModalType('expense');
    setTxModalCategoryId(categoryId);
    setTxModalOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxModalType(tx.type);
    setTxModalCategoryId(tx.category_id);
    setTxModalOpen(true);
  };

  const currentMonthStr = getCurrentMonthStr();

  return (
    <div className="min-h-screen bg-slate-100/80 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24 md:pb-10 transition-colors duration-200">
      {/* HEADER SUPER COMPACTO (OTIMIZADO PARA CELULAR E PC) */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-5 h-13 flex items-center justify-between gap-1.5 sm:gap-2">
          {/* Logo Compacta + Indicador de Sync ao Vivo */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-2xs shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <span className="text-xs sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white block truncate leading-tight">
                Financeiro
              </span>
              <button
                onClick={pullLatestFromSupabase}
                title="Toque para atualizar dados da nuvem agora"
                className="flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-medium cursor-pointer"
              >
                <RefreshCw
                  className={`w-2.5 h-2.5 ${isSyncing ? 'animate-spin' : ''}`}
                />
                <span className="truncate max-w-[95px] sm:max-w-none">
                  {isSyncing ? 'Sincronizando...' : 'Nuvem Ativa'}
                </span>
              </button>
            </div>
          </div>

          {/* Seletor de Mês Compacto */}
          <div className="flex items-center gap-0.5 sm:gap-1 bg-slate-100 dark:bg-slate-800 px-1 sm:px-1.5 py-1 rounded-xl border border-slate-200/60 dark:border-slate-700 shrink-0">
            <button
              onClick={() => setSelectedMonth(shiftMonth(selectedMonth, -1))}
              className="p-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 transition cursor-pointer"
              title="Mês anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setSelectedMonth(currentMonthStr)}
              title="Voltar ao mês atual"
              className="px-1.5 sm:px-2 text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer whitespace-nowrap"
            >
              <span className="sm:hidden">{formatShortMonth(selectedMonth)}</span>
              <span className="hidden sm:inline">
                {formatMonthYear(selectedMonth)}
              </span>
            </button>

            <button
              onClick={() => setSelectedMonth(shiftMonth(selectedMonth, 1))}
              className="p-1 rounded-lg hover:bg-white dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 transition cursor-pointer"
              title="Próximo mês"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Abas Desktop + Ações Rápidas + Instalar PWA + Dark Mode */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <nav className="hidden md:flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mr-1">
              {[
                { id: 'dashboard', label: 'Início', icon: LayoutDashboard },
                { id: 'planning', label: 'Planejar', icon: Compass },
                { id: 'cards', label: 'Cartões', icon: CreditCardIcon },
                { id: 'calendar', label: 'Agenda', icon: CalendarCheck },
                { id: 'transactions', label: 'Extrato', icon: ReceiptText },
                { id: 'nubank', label: 'Ler Nubank', icon: Sparkles },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                const isNubank = tab.id === 'nubank';
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as ActiveTab)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      isActive
                        ? isNubank
                          ? 'bg-[#820ad1] text-white shadow-2xs'
                          : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : isNubank
                        ? 'text-[#820ad1] dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {/* Atalho rápido no celular para Ler Extrato Nubank */}
            <button
              onClick={() => setActiveTab('nubank')}
              title="Ler e Analisar Extrato do Nubank"
              className={`md:hidden inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                activeTab === 'nubank'
                  ? 'bg-[#820ad1] text-white'
                  : 'bg-purple-50 dark:bg-purple-950/70 text-[#820ad1] dark:text-purple-300 border border-purple-200 dark:border-purple-800'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Nubank</span>
            </button>

            <button
              onClick={openNewIncome}
              className="hidden lg:inline-flex items-center gap-1 text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 px-2.5 py-1.5 rounded-xl transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Entrada
            </button>

            <button
              onClick={() => openNewExpense()}
              className="hidden sm:inline-flex items-center gap-1 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1.5 rounded-xl shadow-2xs transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Gasto
            </button>

            {/* Botão Instalar App PWA (PC & Celular) */}
            {!isStandalone && (
              <button
                onClick={() => setInstallModalOpen(true)}
                title="Instalar Aplicativo no PC e no Celular"
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold shadow-2xs transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Instalar App</span>
              </button>
            )}

            {/* Botão Modo Dark / Light */}
            <button
              onClick={() => setDarkMode(!darkMode)}
              title={darkMode ? 'Mudar para Modo Claro' : 'Mudar para Modo Escuro'}
              className="p-1.5 rounded-xl text-slate-500 dark:text-amber-400 hover:text-slate-800 dark:hover:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              {darkMode ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* Botão Ocultar/Mostrar Valores */}
            <button
              onClick={() => setHideValues(!hideValues)}
              title={hideValues ? 'Mostrar valores' : 'Ocultar valores'}
              className="p-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              {hideValues ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>

            {/* Botão Supabase / Nuvem */}
            <button
              onClick={() => setDbSettingsOpen(true)}
              title="Sincronização Supabase e Backups"
              className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1 transition cursor-pointer ${
                supabaseConfig.enabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Nuvem</span>
            </button>
          </div>
        </div>
      </header>

      {/* CONTEÚDO PRINCIPAL COMPACTO (MOBILE-FIRST) */}
      <main className="max-w-7xl mx-auto px-2.5 sm:px-5 pt-2.5 sm:pt-4 space-y-3">
        {/* Card Guia Rápido quando o sistema está 100% zerado */}
        {isFreshStart && activeTab === 'dashboard' && (
          <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-emerald-900 to-teal-800 text-white p-3.5 sm:p-4 shadow-sm border border-emerald-700/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  <Compass className="w-3.5 h-3.5" />
                  Planejamento Financeiro Pessoal • Começando do Zero
                </div>
                <p className="text-xs sm:text-sm font-bold text-white">
                  Configure sua meta mensal de orçamento ou puxe seu extrato do
                  Nubank para alimentar seu planejamento automaticamente:
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setActiveTab('planning')}
                  className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-400 text-slate-950 hover:bg-emerald-300 text-xs font-extrabold shadow-xs transition cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span>Montar Meu Plano</span>
                </button>
                <button
                  onClick={() => setActiveTab('nubank')}
                  className="flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-[#820ad1] hover:bg-[#6b07ad] text-white text-[11px] font-bold transition cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Ler Nubank</span>
                </button>
                <button
                  onClick={() => setAdjustBalanceOpen(true)}
                  className="flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold transition cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>Saldo Inicial</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <SummaryCards
          currentBalance={currentBalance}
          monthIncomePaid={monthIncomePaid}
          monthIncomePending={monthIncomePending}
          monthExpensePaid={monthExpensePaid}
          monthExpensePending={monthExpensePending}
          monthInvoicesOpen={monthInvoicesOpen}
          monthInvoicesPaid={monthInvoicesPaid}
          projectedFreeBalance={projectedFreeBalance}
          hideValues={hideValues}
          onOpenAdjustBalance={() => setAdjustBalanceOpen(true)}
          onQuickAddIncome={openNewIncome}
          onQuickAddExpense={() => openNewExpense()}
          onGoToCards={() => setActiveTab('cards')}
        />

        {/* ABA 1: VISÃO GERAL EM GRID DE 2 COLUNAS COMPACTO */}
        {activeTab === 'dashboard' && (
          <div className="space-y-3">
            <FinancialHealthBar
              monthIncomeTotal={monthIncomePaid + monthIncomePending}
              plannedIncome={state.planningConfig.planned_income}
              savingsTargetPct={state.planningConfig.savings_pct}
              remainingDaysInMonth={remainingDaysInMonth}
              monthExpenseTotal={monthExpensePaid + monthExpensePending}
              monthInvoicesTotal={monthInvoicesOpen + monthInvoicesPaid}
              hideValues={hideValues}
              upcomingAlerts={upcomingCardAlerts}
              onPayInvoiceQuick={(cardId) =>
                handleToggleInvoicePaid(cardId, selectedMonth)
              }
              onOpenPlanning={() => setActiveTab('planning')}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              {/* Coluna Esquerda (7 cols): Cartões + Agenda Google Calendar + Últimos Lançamentos */}
              <div className="lg:col-span-7 space-y-3">
                <CreditCardsSection
                  creditCards={state.creditCards}
                  cardInvoices={state.cardInvoices}
                  selectedMonth={selectedMonth}
                  currentBalance={currentBalance}
                  hideValues={hideValues}
                  compact
                  onSaveInvoice={handleSaveInvoice}
                  onToggleInvoicePaid={handleToggleInvoicePaid}
                  onAddCard={handleAddCard}
                  onUpdateCard={handleUpdateCard}
                  onDeleteCard={handleDeleteCard}
                  onScheduleInvoiceReminder={handleScheduleInvoiceReminder}
                />

                <CalendarRemindersSection
                  reminders={state.calendarReminders}
                  selectedMonth={selectedMonth}
                  hideValues={hideValues}
                  compact
                  unscheduledCount={unscheduledBillsCount}
                  onSyncPendingFromMonth={handleSyncPendingToCalendar}
                  onAddReminder={handleAddCustomReminder}
                  onToggleReminderPaid={handleToggleReminderPaid}
                  onDeleteReminder={handleDeleteReminder}
                />

                <TransactionsSection
                  transactions={monthTransactions}
                  categories={state.categories}
                  selectedMonth={selectedMonth}
                  hideValues={hideValues}
                  hasRecurringToImport={recurringFromPrevMonth.length > 0}
                  compactLimit={6}
                  onViewAll={() => setActiveTab('transactions')}
                  onAddIncome={openNewIncome}
                  onAddExpense={() => openNewExpense()}
                  onEditTransaction={openEditTx}
                  onDeleteTransaction={handleDeleteTransaction}
                  onTogglePaid={handleToggleTransactionPaid}
                  onImportRecurring={handleImportRecurring}
                  onScheduleTxReminder={handleScheduleTxReminder}
                  onOpenNubankImporter={() => setActiveTab('nubank')}
                />
              </div>

              {/* Coluna Direita (5 cols): Limites por Categoria + Caixinhas */}
              <div className="lg:col-span-5 space-y-3">
                <CategoryBudgetsSection
                  categories={state.categories}
                  monthTransactions={monthTransactions}
                  hideValues={hideValues}
                  onUpdateCategoryLimit={handleUpdateCategoryLimit}
                  onAddCategory={handleAddCategory}
                  onDeleteCategory={handleDeleteCategory}
                  onQuickExpenseInCategory={(catId) => openNewExpense(catId)}
                />

                <SavingsGoalsSection
                  goals={state.savingsGoals}
                  hideValues={hideValues}
                  onUpdateGoalAmount={handleUpdateGoalAmount}
                  onAddGoal={handleAddGoal}
                  onDeleteGoal={handleDeleteGoal}
                />
              </div>
            </div>
          </div>
        )}

        {/* ABA 2: PLANEJAMENTO FINANCEIRO COMPLETO (ORÇAMENTO 50/30/20 + RESERVA + PROJEÇÃO + TETOS + CAIXINHAS) */}
        {activeTab === 'planning' && (
          <div className="space-y-3">
            <FinancialPlanningSection
              planningConfig={state.planningConfig}
              categories={state.categories}
              transactions={state.transactions}
              monthTransactions={monthTransactions}
              creditCards={state.creditCards}
              cardInvoices={state.cardInvoices}
              savingsGoals={state.savingsGoals}
              selectedMonth={selectedMonth}
              hideValues={hideValues}
              onUpdatePlanningConfig={handleUpdatePlanningConfig}
              onAutoDistributeCategoryLimits={handleAutoDistributeCategoryLimits}
              onGoToBudgets={() => {
                const el = document.getElementById('planning-budgets-grid');
                el?.scrollIntoView({ behavior: 'smooth' });
              }}
              onGoToNubank={() => setActiveTab('nubank')}
            />

            <div
              id="planning-budgets-grid"
              className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start"
            >
              <div className="lg:col-span-7">
                <CategoryBudgetsSection
                  categories={state.categories}
                  monthTransactions={monthTransactions}
                  hideValues={hideValues}
                  onUpdateCategoryLimit={handleUpdateCategoryLimit}
                  onAddCategory={handleAddCategory}
                  onDeleteCategory={handleDeleteCategory}
                  onQuickExpenseInCategory={(catId) => openNewExpense(catId)}
                />
              </div>

              <div className="lg:col-span-5">
                <SavingsGoalsSection
                  goals={state.savingsGoals}
                  hideValues={hideValues}
                  onUpdateGoalAmount={handleUpdateGoalAmount}
                  onAddGoal={handleAddGoal}
                  onDeleteGoal={handleDeleteGoal}
                />
              </div>
            </div>
          </div>
        )}

        {/* ABA 3: CARTÕES */}
        {activeTab === 'cards' && (
          <CreditCardsSection
            creditCards={state.creditCards}
            cardInvoices={state.cardInvoices}
            selectedMonth={selectedMonth}
            currentBalance={currentBalance}
            hideValues={hideValues}
            onSaveInvoice={handleSaveInvoice}
            onToggleInvoicePaid={handleToggleInvoicePaid}
            onAddCard={handleAddCard}
            onUpdateCard={handleUpdateCard}
            onDeleteCard={handleDeleteCard}
            onScheduleInvoiceReminder={handleScheduleInvoiceReminder}
          />
        )}

        {/* ABA 4: AGENDA GOOGLE CALENDAR */}
        {activeTab === 'calendar' && (
          <CalendarRemindersSection
            reminders={state.calendarReminders}
            selectedMonth={selectedMonth}
            hideValues={hideValues}
            unscheduledCount={unscheduledBillsCount}
            onSyncPendingFromMonth={handleSyncPendingToCalendar}
            onAddReminder={handleAddCustomReminder}
            onToggleReminderPaid={handleToggleReminderPaid}
            onDeleteReminder={handleDeleteReminder}
          />
        )}

        {/* ABA 5: EXTRATO COMPLETO */}
        {activeTab === 'transactions' && (
          <TransactionsSection
            transactions={monthTransactions}
            categories={state.categories}
            selectedMonth={selectedMonth}
            hideValues={hideValues}
            hasRecurringToImport={recurringFromPrevMonth.length > 0}
            onAddIncome={openNewIncome}
            onAddExpense={() => openNewExpense()}
            onEditTransaction={openEditTx}
            onDeleteTransaction={handleDeleteTransaction}
            onTogglePaid={handleToggleTransactionPaid}
            onImportRecurring={handleImportRecurring}
            onScheduleTxReminder={handleScheduleTxReminder}
            onOpenNubankImporter={() => setActiveTab('nubank')}
          />
        )}

        {/* UTILITÁRIO DE IMPORTAÇÃO E ANÁLISE DE EXTRATO NUBANK */}
        {activeTab === 'nubank' && (
          <NubankSection
            transactions={state.transactions}
            monthTransactions={monthTransactions}
            categories={state.categories}
            creditCards={state.creditCards}
            savingsGoals={state.savingsGoals}
            selectedMonth={selectedMonth}
            hideValues={hideValues}
            onImportNubankBatch={handleImportNubankBatch}
          />
        )}
      </main>

      {/* BOTÃO FLUTUANTE DE LANÇAMENTO RÁPIDO NO CELULAR */}
      <button
        onClick={() => openNewExpense()}
        className="fixed right-3.5 bottom-18 z-40 md:hidden flex items-center gap-1.5 bg-emerald-600 active:bg-emerald-700 text-white px-3.5 py-2.5 rounded-2xl shadow-lg border border-emerald-500/40 cursor-pointer"
        title="Novo Lançamento"
      >
        <Plus className="w-4 h-4" />
        <span className="text-xs font-extrabold">Lançar</span>
      </button>

      {/* BOTTOM NAVIGATION BAR (5 ABAS CENTRAIS DE PLANEJAMENTO NO CELULAR) */}
      <nav className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 px-1 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] grid grid-cols-5 items-center shadow-lg">
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
            activeTab === 'dashboard'
              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <LayoutDashboard className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Início</span>
        </button>

        <button
          onClick={() => setActiveTab('planning')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
            activeTab === 'planning'
              ? 'text-emerald-600 dark:text-emerald-400 font-extrabold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Compass className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Planejar</span>
        </button>

        <button
          onClick={() => setActiveTab('cards')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
            activeTab === 'cards'
              ? 'text-violet-600 dark:text-violet-400 font-bold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <CreditCardIcon className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Cartões</span>
        </button>

        <button
          onClick={() => setActiveTab('calendar')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
            activeTab === 'calendar'
              ? 'text-blue-600 dark:text-blue-400 font-bold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <CalendarCheck className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Agenda</span>
        </button>

        <button
          onClick={() => setActiveTab('transactions')}
          className={`flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
            activeTab === 'transactions'
              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <ReceiptText className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">Extrato</span>
        </button>
      </nav>

      {/* MODAIS */}
      <TransactionModal
        isOpen={txModalOpen}
        initialType={txModalType}
        initialCategoryId={txModalCategoryId}
        editingTransaction={editingTx}
        categories={state.categories}
        selectedMonth={selectedMonth}
        onClose={() => setTxModalOpen(false)}
        onSave={handleSaveTransaction}
        onDelete={handleDeleteTransaction}
      />

      <AdjustBalanceModal
        isOpen={adjustBalanceOpen}
        currentBalance={currentBalance}
        onClose={() => setAdjustBalanceOpen(false)}
        onConfirmAdjust={handleAdjustBalance}
      />

      <InstallPwaModal
        isOpen={installModalOpen}
        canInstallNative={Boolean(deferredPrompt)}
        isStandalone={isStandalone}
        onClose={() => setInstallModalOpen(false)}
        onTriggerNativeInstall={handleTriggerNativeInstall}
      />

      <DatabaseSettingsModal
        isOpen={dbSettingsOpen}
        supabaseConfig={supabaseConfig}
        syncStatus={syncStatus}
        onClose={() => setDbSettingsOpen(false)}
        onSaveSupabaseConfig={handleSaveSupabaseConfig}
        onSyncNow={handleManualSync}
        onPullFromCloud={pullLatestFromSupabase}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onResetToEmpty={handleResetToEmpty}
      />
    </div>
  );
}
export default App;
