# Plano — Exportar dívidas/contas para o Google Calendar

Objetivo: ver cada conta a pagar no Google Calendar do celular, com lembrete
no dia do vencimento e um lembrete periódico que se atualiza conforme as
contas mudam no CashFlow. Sem servidor próprio além do Supabase que o app já
usa. Três fases, do mais simples ao mais integrado.

## Fase 1 — Exportar .ics (sem configuração, ~1 sessão)

Botão "Exportar para o Calendário (.ics)" no card de Exportação (e um atalho
na linha do tempo). Gera um arquivo com um VEVENT por conta não paga:

- `SUMMARY`: `💸 credito — R$ 1.747,95` (respeita privacidade oculta)
- `DTSTART;VALUE=DATE`: data de vencimento (evento de dia inteiro)
- `BEGIN:VALARM / TRIGGER:-P1D / ACTION:DISPLAY`: lembrete 1 dia antes e
  outro no dia (`TRIGGER:-PT9H` ≈ 9h da manhã)
- `UID`: `conta-<id>@cashflow` (importar de novo não duplica)
- `CATEGORIES`: categoria da despesa; `DESCRIPTION`: link/observações

O usuário importa o arquivo no Google Calendar uma vez. Limitação honesta:
o arquivo é uma foto — edições posteriores no CashFlow não atualizam o que
já foi importado (a Fase 2 resolve isso).

## Fase 2 — URL de agenda que se atualiza sozinha (a recomendada para "altera no sistema → altera no calendar")

Como o app já sincroniza no Supabase, uma Edge Function pública gera o
mesmo .ics dinamicamente, sempre do documento mais recente:

1. Edge Function `calendar-ics` no Supabase: lê o doc do usuário (autenticado
   por token secreto de assinatura na própria URL — sem OAuth Google) e
   devolve `text/calendar`.
2. Card novo nas Configurações → "Agenda no Google": copiar a URL
   `https://<projeto>.functions.net/calendar-ics?token=<segredo>`.
3. No Google Calendar: **Outros calendários → + → De URL** → colar a URL.
4. O Google re-busca a URL periodicamente (tipicamente 1× ao dia; não há
   SLA) — as contas que você muda no CashFlow aparecem/atualizam sozinhas
   na agenda.

- Prós: zero configuração de API Google, zero OAuth, funciona no iPhone e
  Android, lembretes padrão do Google no celular (o usuário define o aviso
  padrão das notificações da agenda).
- Contras: a sincronização não é instantânea (ciclo do Google, ~24h).
  Para "lembrete que se altera conforme altero no sistema" com precisão de
  minutos, veja a Fase 3.
- Segurança: token aleatório por usuário, revogável no card (gera novo);
  a URL nunca contém dados, só o token.

## Fase 3 — Sync instantâneo com a API do Google Calendar (lembretes nativos)

Integração de verdade com o Google Calendar API v3, mantida pelo app + cron:

1. **OAuth do usuário**: tela "Conectar Google Calendar" (OAuth 2.0 PKCE no
   PWA; escopos `calendar.events` + `offline_access`). Requer um Google
   Cloud Project do próprio usuário com OAuth Client ID (web) e origem do
   app autorizada — é a única configuração manual dessa fase.
2. **Armazenamento**: refresh token + calendar id numa tabela do Supabase
   (`calendar_links(user_id, refresh_token, calendar_id, revoked)`).
   O refresh token NUNCA fica no dispositivo.
3. **Espelhamento**: cada conta vira um evento num calendário dedicado
   ("CashFlow — Contas") com `extendedProperty.cashflowId` para mapear.
   Criar/atualizar/excluir no sistema → refletir no calendar em segundos
   (via chamada direta após o save, na fila de sync).
4. **Lembrete periódico que se ajusta**: além do evento de vencimento
   (com `reminders.overrides` popup/email), uma Edge Function agendada
   (pg_cron, diária + a cada 6h) reconcilia o calendário com o documento
   atual mesmo com o app fechado — renomeia, reagenda e apaga eventos de
   contas pagas/editadas.
5. **Fallback**: se o token expirar/for revogado, o card mostra o estado e
   o botão reconectar; a agenda "De URL" da Fase 2 continua como rede de
   segurança.

## O que já existe hoje e continua

- **Notificações nativas do CashFlow** (`js/notify.js`, merged): aviso no
  celular de contas atrasadas/a vencer com antecedência configurável —
  complementa o calendar (o calendar lembra no app do Google; o CashFlow
  lembra dentro do PWA).
- Backup .json/.csv já exportam os dados brutos.

## Recomendação

Implementar **Fase 1 + Fase 2 juntas** (uma sessão de trabalho: exportador
.ics compartilhado pelo app e pela Edge Function) e avaliar a Fase 3 depois
— ela depende de o usuário criar o OAuth Client no Google Cloud. A Fase 2
sozinha já entrega "as minhas dívidas no Google Calendar, atualizando
conforme eu altero no sistema", com o atraso de ciclo do Google (~24h).

## Pontos de decisão para você

1. Fase 1+2 já? (sim por padrão)
2. Fase 3: você teria um Google Cloud Project para criar o OAuth Client ID?
3. As contas no calendar devem incluir contas pagas (histórico) ou só a
   pagar/pendentes/atrasadas? (padrão: só a pagar + atrasadas)
