# Plano — Tema Visual v2 (avaliação separada, com reversão)

Trabalho **separado desta etapa**, para o usuário avaliar antes de decidir.
Nada disso está implementado hoje; este documento é o combinado de como
faremos quando for o momento.

## Requisito inegociável (pedido do usuário)

> "se caso formos implementar eu quero ver um jeito de poder voltar pro tema
> que tava antes pelas configurações"

A reversão é a peça central do desenho: o tema novo nunca substitui o atual —
ele é um **sabor adicional**, e o clássico continua sendo o padrão e sempre
disponível nas Configurações.

## Como será implementado (quando aprovado)

### 1. "Sabor visual" independente do claro/escuro

- Hoje: `settings.theme` = `light | dark | system` (js/theme.js, `data-theme`).
- Novo: `settings.themeFlavor` = `"classic"` (padrão) | `"v2"`.
  - Aplicado como atributo no `<html>` (`data-flavor="v2"`), igual ao
    mecanismo do `data-theme`;
  - Todos os toques do tema novo ficam em **tokens CSS** (css/tokens.css +
    overrides `html[data-flavor="v2"] { … }`) — zero mudança nos componentes;
  - `classic` = os tokens atuais, intocados. Sem o sabor ativo, o app é
    byte a byte o de hoje.
- Card **Aparência** (Configurações) ganha um segundo segmentado:
  `Tema visual: Clássico | Novo (beta)` — trocar na hora, sem recarregar, e
  **voltar para Clássico a qualquer momento**. O sabor persiste por conta no
  documento sincronizado (igual ao tema claro/escuro), então o celular e o PC
  ficam consistentes.

### 2. O que o tema "v2" propõe (a avaliar em mockup antes)

Melhorias graduais, cada uma reversível pelo mesmo sabor:
1. **Elevação e sombras**: hierarquia real de profundidade (cards sobre
   fundo, dropdowns e sheets flutuando), sombras suaves em vez de bordas
   puras onde fizer sentido;
2. **Superfícies e raios**: contraste de fundo app/conteúdo mais definido,
   raios mais generosos, estados hover/foco mais visíveis;
3. **Tipografia**: escala de títulos com mais personalidade, números
   tabulares nos valores;
4. **Acentos**: refinamento das cores de ação/estado (verde/vermelho/âmbar)
   com melhor contraste em ambos os modos.

Claro e escuro continuam existindo dentro de cada sabor (v2 tem light e dark).

### 3. Processo em duas fases (a "avaliação" que você pediu)

- **Fase A — só visual, para avaliar**: página estática de comparação
  (`docs/tema-v2-preview.html`) com o app atual e o v2 lado a lado (mesmas
  telas, mesmos dados), aberta no navegador. Você avalia sem nenhum risco ao
  app; ajustamos o que quiser na página até aprovar.
- **Fase B — implementação como sabor**: só depois da aprovação, seguindo o
  item 1. Se em qualquer momento o v2 desagradar: Configurações → Aparência
  → **Clássico** e o app volta a ser exatamente o de hoje.

### 4. Por que assim e não "trocar o tema direto"

- Risco zero de regressão visual permanente (o clássico nunca sai de cena);
- Avaliação concreta (você vê o v2 rodando nas suas telas, não uma descrição);
- Rollback instantâneo e por usuário, inclusive sincronizado entre aparelhos;
- Se o v2 agradar de vez, basta trocar o padrão para "Novo" mantendo o
  Clássico como opção — reversão continua disponível.

## Decisões que preciso de você (quando formos começar)

1. Aprova o processo (Fase A de mockup antes de tocar no app)?
2. Intensidade desejada: mudança sutil (só sombras/elevação) ou mais
   marcante (superfícies + tipografia + acentos)?
3. O sabor novo nasce como padrão para contas novas mantendo Clássico para
   as existentes, ou nasce opcional para todo mundo?
