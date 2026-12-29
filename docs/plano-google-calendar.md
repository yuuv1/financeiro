# Agenda do Google — implementado (sem OAuth, sem Passo 3)

Decisão do usuário: nada de integração com API do Google (OAuth + cron do
plano antigo arquivado). O que ficou implementado, com o link nativo que o
Google Calendar já oferece:

## 1. Link por conta — "Google Calendar" no sheet da despesa

O sheet de edição da despesa ganhou o botão **Google Calendar** (no mobile,
"Agenda"): abre `calendar.google.com/calendar/render?action=TEMPLATE&…`
com o evento **já preenchido** (nome + valor, data de vencimento como dia
inteiro, detalhes com a categoria) — o usuário só confirma com "Salvar".
Usa os valores ATUAIS do formulário; com valores ocultos (privacidade) o
título não mostra o R$.

Um link = uma conta (limitação do TEMPLATE do Google). Ideal para mandar
uma conta específica para a agenda na hora.

## 2. Todas as contas de uma vez — "Agenda do Google (.ics)" (Configurações)

Botão no card Dados e Backup abre um **modal com filtro de período**:
- Presets: **Este mês** · **Próx. 3** · **Próx. 6** · **Todos**;
- Seletores **De / Até** (meses que têm contas não pagas);
- **Contagem ao vivo** ("N contas no período · Total R$ X") antes de baixar.

Útil quando você só cadastrou até fev e março pode mudar: exporte
"Dez/2026 → Fev/2027"; quando chegar março, atualize e exporte o novo
período. A exportação gera `cashflow-contas-<data>.ics` (RFC 5545) com as
**contas não pagas do período** (pendentes + atrasadas, ordenadas por
vencimento), cada uma com **2 lembretes** (1 dia antes e no dia, 9h antes)
e UID estável `cashflow-<id>@cashflow.app` — re-importar o arquivo
atualizado **não duplica**, o Google substitui os eventos.

Importação:
- **PC**: Google Calendar → ⚙ → Configurações → **Importar e exportar** →
  selecionar o arquivo → escolher a agenda → Importar.
- **Celular**: abrir o arquivo baixado (Downloads) → o app de agenda oferece
  **"Adicionar tudo"** ao calendário.

## Limitação honesta

Ambos os caminhos são pontuais (sem servidor): o .ics é uma foto das contas
na hora da exportação e o TEMPLATE é por conta. Se você edita uma conta,
exporte o .ics de novo e importe (os UIDs fazem o Google atualizar em vez de
duplicar). O lembrete **dentro do CashFlow** (notificações nativas, card em
Configurações) continua funcionando e é o que se atualiza sempre.

## Arquivado

- Fase 2 (URL assinável no Supabase) e Fase 3 (Google Calendar API + OAuth
  + cron): descartadas por decisão do usuário — evitavam a exportação
  manual, mas exigiam servidor/OAuth Client. Podem ser retomadas no futuro
  se a importação manual virar incômodo.
