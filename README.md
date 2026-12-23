# Trilho

App de desktop para Windows para estudar qualquer tema em um lugar só: trilha de aulas montada por IA, materiais (vídeos, artigos, PDFs), anotações, sessões cronometradas, perguntas, flashcards e revisão espaçada. Visual de mapa de metrô: cada quadro é uma linha, cada aula é uma estação.

Feito com Electron, HTML, CSS e JavaScript puro. IA pelo Gemini, com a sua própria chave.

## Como usar

1. Rode `Trilho Setup 0.1.0.exe` (instala) ou `Trilho 0.1.0.exe` (portátil, não instala). Os dois ficam na pasta `dist/` depois do build.
2. O quadro de exemplo "Como a memória funciona" funciona sem chave: aulas, perguntas, flashcards e revisão.
3. Para criar quadros sobre qualquer tema, crie uma chave grátis em https://aistudio.google.com/apikey ("Create API key"), abra **Ajustes** no Trilho, cole em "Chave do Gemini" e clique em **Salvar chave**. O app testa a chave na hora.

A chave fica criptografada no seu computador (safeStorage do Windows) e nunca vai para a interface.

## Ciclo de estudo

Quadro → aula (explicação + materiais, com "Comece por aqui") → sessão (Pomodoro, Timeboxing ou 80/20) → fechamento (perguntas, explicar com as próprias palavras, flashcards ou só encerrar) → resultado (70% ou mais libera a próxima estação; abaixo disso, reforço dos pontos errados) → revisão espaçada nos dias seguintes. Na tela inicial, "Tenho 10 minutos" revisa os cartões pendentes ou abre a aula atual em 80/20.

## Desenvolvimento

```
npm install
node node_modules/electron/install.js   # se o npm bloquear o download do Electron
npm start
```

Testes:

```
npm test                                             # unidade: nota, liberação, revisão espaçada, Gemini, busca
node tools/drive.mjs <pasta-temp> tests/e2e/etapa-ab.mjs   # ponta a ponta (quadros, aula, sessão)
node tools/drive.mjs <pasta-temp> tests/e2e/etapa-c.mjs    # fechamento, nota, flashcards, revisão
TRILHO_FAKE_AI=1 node tools/drive.mjs <pasta-temp> tests/e2e/etapa-de.mjs  # fluxos de IA com Gemini falso
```

Build para Windows:

```
npm run dist
```

## Onde ficam os dados

`%APPDATA%\Trilho\`: `trilho-dados.json` (com `.bak`), `chave.bin` (chave criptografada) e `arquivos\` (PDFs copiados).
