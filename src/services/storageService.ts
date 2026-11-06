import { createClient, SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import {
  FinanceState,
  SupabaseConfig,
  Category,
  Transaction,
  CreditCard,
  CardInvoice,
  SavingsGoal,
  CalendarReminder,
  PlanningConfig,
} from '../types/finance';
import {
  buildInitialData,
  DEFAULT_CATEGORIES,
  DEFAULT_PLANNING_CONFIG,
} from '../data/initialData';

const STORAGE_KEY = 'meu_financeiro_state_v3_zero';
const LEGACY_KEYS = ['meu_financeiro_state_v1', 'meu_financeiro_state_v2'];
const SUPABASE_CONFIG_KEY = 'meu_financeiro_supabase_config_v3';

const DEFAULT_SUPABASE_URL = 'https://muktpljlzzavcvhqdxco.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im11a3RwbGpsenphdmN2aHFkeGNvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTI2MTAxNTksImV4cCI6MjEwODE4NjE1OX0.x_l9OxgYBrey6N6mYO3e9SCiK6T142h97ox_RbaaZaE';

let cachedClient: SupabaseClient | null = null;
let cachedClientKey = '';
let lastLocalPushTimestamp = 0;

export function wasRecentLocalPush(windowMs = 2200): boolean {
  return Date.now() - lastLocalPushTimestamp < windowMs;
}

export function loadSupabaseConfig(): SupabaseConfig {
  const envUrl = import.meta.env.VITE_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const envKey =
    import.meta.env.VITE_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

  try {
    const raw = localStorage.getItem(SUPABASE_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SupabaseConfig;
      if (parsed.url && parsed.anonKey) {
        return parsed;
      }
    }
  } catch {
    // ignore parse errors
  }

  return { url: envUrl, anonKey: envKey, enabled: true };
}

export function saveSupabaseConfig(config: SupabaseConfig): void {
  localStorage.setItem(SUPABASE_CONFIG_KEY, JSON.stringify(config));
}

export function getSupabaseClient(config?: SupabaseConfig): SupabaseClient | null {
  const cfg = config || loadSupabaseConfig();
  if (!cfg.enabled || !cfg.url || !cfg.anonKey) {
    return null;
  }
  const key = `${cfg.url.trim()}::${cfg.anonKey.trim()}`;
  if (cachedClient && cachedClientKey === key) {
    return cachedClient;
  }
  try {
    cachedClient = createClient(cfg.url.trim(), cfg.anonKey.trim(), {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
    cachedClientKey = key;
    return cachedClient;
  } catch {
    return null;
  }
}

export function loadLocalState(): FinanceState {
  try {
    for (const oldKey of LEGACY_KEYS) {
      localStorage.removeItem(oldKey);
    }

    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<FinanceState>;
      return {
        categories:
          parsed.categories && parsed.categories.length > 0
            ? parsed.categories
            : DEFAULT_CATEGORIES,
        transactions: parsed.transactions || [],
        creditCards: parsed.creditCards || [],
        cardInvoices: parsed.cardInvoices || [],
        savingsGoals: parsed.savingsGoals || [],
        calendarReminders: parsed.calendarReminders || [],
        planningConfig: {
          ...DEFAULT_PLANNING_CONFIG,
          ...(parsed.planningConfig || {}),
        },
      };
    }
  } catch {
    // fallback to clean initial data
  }
  const initial = buildInitialData();
  saveLocalState(initial);
  return initial;
}

export function saveLocalState(state: FinanceState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Erro ao salvar estado local:', err);
  }
}

export async function fetchFromSupabase(
  client: SupabaseClient
): Promise<{ data: FinanceState | null; error: string | null }> {
  try {
    const [catRes, txRes, cardRes, invRes, goalRes, remRes, settingsRes] =
      await Promise.all([
        client
          .from('fin_categories')
          .select('*')
          .order('created_at', { ascending: true }),
        client
          .from('fin_transactions')
          .select('*')
          .order('date', { ascending: false }),
        client
          .from('fin_credit_cards')
          .select('*')
          .order('due_day', { ascending: true }),
        client.from('fin_card_invoices').select('*'),
        client.from('fin_savings_goals').select('*'),
        client
          .from('fin_calendar_reminders')
          .select('*')
          .order('due_date', { ascending: true }),
        client
          .from('fin_app_settings')
          .select('*')
          .eq('id', 'default')
          .maybeSingle(),
      ]);

    const firstError =
      catRes.error ||
      txRes.error ||
      cardRes.error ||
      invRes.error ||
      goalRes.error ||
      remRes.error;
    if (firstError) {
      return { data: null, error: firstError.message };
    }

    const remoteCategories = (catRes.data || []).map((c: Category) => ({
      ...c,
      monthly_limit: Number(c.monthly_limit || 0),
    }));

    const remoteSettings = settingsRes.data as
      | (Partial<PlanningConfig> & { id?: string })
      | null;

    const planningConfig: PlanningConfig = {
      planned_income: Number(
        remoteSettings?.planned_income ?? DEFAULT_PLANNING_CONFIG.planned_income
      ),
      essential_pct: Number(
        remoteSettings?.essential_pct ?? DEFAULT_PLANNING_CONFIG.essential_pct
      ),
      lifestyle_pct: Number(
        remoteSettings?.lifestyle_pct ?? DEFAULT_PLANNING_CONFIG.lifestyle_pct
      ),
      savings_pct: Number(
        remoteSettings?.savings_pct ?? DEFAULT_PLANNING_CONFIG.savings_pct
      ),
      emergency_months: Number(
        remoteSettings?.emergency_months ??
          DEFAULT_PLANNING_CONFIG.emergency_months
      ),
      monthly_savings_target: Number(
        remoteSettings?.monthly_savings_target ??
          DEFAULT_PLANNING_CONFIG.monthly_savings_target
      ),
    };

    return {
      data: {
        categories:
          remoteCategories.length > 0 ? remoteCategories : DEFAULT_CATEGORIES,
        transactions: (txRes.data || []).map((t: Transaction) => ({
          ...t,
          amount: Number(t.amount || 0),
        })),
        creditCards: (cardRes.data || []).map((card: CreditCard) => ({
          ...card,
          credit_limit: Number(card.credit_limit || 0),
          closing_day: Number(card.closing_day || 1),
          due_day: Number(card.due_day || 10),
        })),
        cardInvoices: (invRes.data || []).map((inv: CardInvoice) => ({
          ...inv,
          amount: Number(inv.amount || 0),
        })),
        savingsGoals: (goalRes.data || []).map((g: SavingsGoal) => ({
          ...g,
          target_amount: Number(g.target_amount || 0),
          current_amount: Number(g.current_amount || 0),
        })),
        calendarReminders: (remRes.data || []).map((r: CalendarReminder) => ({
          ...r,
          amount: Number(r.amount || 0),
          reminder_minutes: Number(r.reminder_minutes || 1440),
        })),
        planningConfig,
      },
      error: null,
    };
  } catch (e: unknown) {
    const msg =
      e instanceof Error ? e.message : 'Erro desconhecido ao conectar ao Supabase';
    return { data: null, error: msg };
  }
}

async function deleteRemovedRows(
  client: SupabaseClient,
  table: string,
  keepIds: string[]
): Promise<string | null> {
  const { data: existingRows, error: fetchErr } = await client
    .from(table)
    .select('id');
  if (fetchErr) return fetchErr.message;

  const keepSet = new Set(keepIds);
  const toDelete = (existingRows || [])
    .map((r: { id: string }) => r.id)
    .filter((id) => !keepSet.has(id));

  if (toDelete.length > 0) {
    const { error: delErr } = await client
      .from(table)
      .delete()
      .in('id', toDelete);
    if (delErr) return delErr.message;
  }
  return null;
}

export async function pushStateToSupabase(
  client: SupabaseClient,
  state: FinanceState
): Promise<{ ok: boolean; error: string | null }> {
  try {
    lastLocalPushTimestamp = Date.now();

    // 0. Upsert configurações de Planejamento Financeiro
    if (state.planningConfig) {
      await client.from('fin_app_settings').upsert({
        id: 'default',
        planned_income: state.planningConfig.planned_income,
        essential_pct: state.planningConfig.essential_pct,
        lifestyle_pct: state.planningConfig.lifestyle_pct,
        savings_pct: state.planningConfig.savings_pct,
        emergency_months: state.planningConfig.emergency_months,
        monthly_savings_target: state.planningConfig.monthly_savings_target,
        updated_at: new Date().toISOString(),
      });
    }

    // 1. Upsert categorias e cartões primeiro (pais de FKs)
    if (state.categories.length > 0) {
      const { error } = await client.from('fin_categories').upsert(
        state.categories.map((c) => ({
          id: c.id,
          name: c.name,
          icon: c.icon,
          color: c.color,
          type: c.type,
          monthly_limit: c.monthly_limit,
        }))
      );
      if (error) return { ok: false, error: `Categorias: ${error.message}` };
    }

    if (state.creditCards.length > 0) {
      const { error } = await client.from('fin_credit_cards').upsert(
        state.creditCards.map((c) => ({
          id: c.id,
          name: c.name,
          brand: c.brand,
          color: c.color,
          credit_limit: c.credit_limit,
          closing_day: c.closing_day,
          due_day: c.due_day,
        }))
      );
      if (error) return { ok: false, error: `Cartões: ${error.message}` };
    }

    // 2. Upsert faturas, lançamentos, caixinhas e lembretes
    if (state.cardInvoices.length > 0) {
      const { error } = await client.from('fin_card_invoices').upsert(
        state.cardInvoices.map((i) => ({
          id: i.id,
          card_id: i.card_id,
          month: i.month,
          amount: i.amount,
          is_paid: i.is_paid,
          paid_at: i.paid_at || null,
          notes: i.notes || null,
          calendar_event_id: i.calendar_event_id || null,
        }))
      );
      if (error) return { ok: false, error: `Faturas: ${error.message}` };
    }

    if (state.transactions.length > 0) {
      const { error } = await client.from('fin_transactions').upsert(
        state.transactions.map((t) => ({
          id: t.id,
          description: t.description,
          amount: t.amount,
          type: t.type,
          category_id: t.category_id,
          date: t.date,
          is_paid: t.is_paid,
          is_recurring: t.is_recurring,
          notes: t.notes || null,
          calendar_event_id: t.calendar_event_id || null,
          external_id: t.external_id || null,
          payment_method: t.payment_method || null,
          merchant: t.merchant || null,
        }))
      );
      if (error) return { ok: false, error: `Lançamentos: ${error.message}` };
    }

    if (state.savingsGoals.length > 0) {
      const { error } = await client.from('fin_savings_goals').upsert(
        state.savingsGoals.map((g) => ({
          id: g.id,
          name: g.name,
          target_amount: g.target_amount,
          current_amount: g.current_amount,
          color: g.color,
          icon: g.icon,
        }))
      );
      if (error) return { ok: false, error: `Caixinhas: ${error.message}` };
    }

    if (state.calendarReminders.length > 0) {
      const { error } = await client.from('fin_calendar_reminders').upsert(
        state.calendarReminders.map((r) => ({
          id: r.id,
          source_type: r.source_type,
          source_id: r.source_id || null,
          title: r.title,
          amount: r.amount,
          due_date: r.due_date,
          reminder_time: r.reminder_time,
          reminder_minutes: r.reminder_minutes,
          google_event_id: r.google_event_id || null,
          google_event_link: r.google_event_link || null,
          is_paid: r.is_paid,
          notes: r.notes || null,
        }))
      );
      if (error) return { ok: false, error: `Lembretes: ${error.message}` };
    }

    // 3. Remover linhas excluídas
    await deleteRemovedRows(
      client,
      'fin_calendar_reminders',
      state.calendarReminders.map((r) => r.id)
    );
    await deleteRemovedRows(
      client,
      'fin_card_invoices',
      state.cardInvoices.map((i) => i.id)
    );
    await deleteRemovedRows(
      client,
      'fin_transactions',
      state.transactions.map((t) => t.id)
    );
    await deleteRemovedRows(
      client,
      'fin_savings_goals',
      state.savingsGoals.map((g) => g.id)
    );
    await deleteRemovedRows(
      client,
      'fin_credit_cards',
      state.creditCards.map((c) => c.id)
    );
    await deleteRemovedRows(
      client,
      'fin_categories',
      state.categories.map((c) => c.id)
    );

    lastLocalPushTimestamp = Date.now();
    return { ok: true, error: null };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : 'Falha na sincronização';
    return { ok: false, error: msg };
  }
}

export function subscribeToRealtimeSync(
  client: SupabaseClient,
  onRemoteChange: () => void
): () => void {
  const tables = [
    'fin_app_settings',
    'fin_categories',
    'fin_transactions',
    'fin_credit_cards',
    'fin_card_invoices',
    'fin_savings_goals',
    'fin_calendar_reminders',
  ];

  let channel: RealtimeChannel = client.channel('meu-financeiro-realtime-sync');

  for (const table of tables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => {
        if (!wasRecentLocalPush()) {
          onRemoteChange();
        }
      }
    );
  }

  channel.subscribe();

  return () => {
    client.removeChannel(channel);
  };
}
