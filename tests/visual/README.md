# Captura visual (mobile) vs referências

Harness para comparar o app com `refs/ref-mobile-*.png` num navegador headless.

1. Servir o app: `python3 -m http.server 8080 --bind 0.0.0.0` (raiz do repo).
2. Servir as fontes Inter (fontsource, CORS): `node tests/visual/fontsrv.js` (porta 8090).
   Requer `@fontsource/inter@5` instalada em `/tmp/shots/node_modules`.
3. `node tests/visual/harness.js normal` → `/tmp/shots/m-normal-<tab>.png`.

Cenários: `normal` (receita 12.500) e `estourado` (receita 10.000).
