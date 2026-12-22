/* ============================================================================
   CASHFLOW — CONFIGURAÇÃO DA NUVEM (js/cloud-config.js)
   ----------------------------------------------------------------------------
   Projeto Supabase do app (região sa-east-1 / São Paulo).
   A "anon key" (publishable) é PÚBLICA por projeto de design — a segurança
   fica no RLS do banco + login de cada usuário (auth). NÃO use aqui a chave
   "secret"/service_role.
   ============================================================================ */
window.CashFlow = window.CashFlow || {};
window.CashFlow.cloudConfig = {
  url: "https://eanixnbbnypueplifvap.supabase.co",
  anonKey: "",              // publishable key — preenchida no provisionamento
  table: "app_docs"         // 1 linha por usuário: doc completo do app
};
