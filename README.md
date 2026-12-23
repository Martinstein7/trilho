# Trilho

App de desktop para Windows para estudar qualquer tema em um lugar só: trilha de aulas montada por IA, materiais (vídeos, artigos, PDFs), anotações, sessões cronometradas, perguntas, flashcards e revisão espaçada. Visual de mapa de metrô: cada quadro é uma linha, cada aula é uma estação.

Feito com Electron, HTML, CSS e JavaScript puro. IA pelo Gemini, com a sua própria chave. Dados num banco SQLite local.

## Como usar

1. Rode `Trilho Setup 0.2.0.exe` (instala) ou `Trilho 0.2.0.exe` (portátil, não instala). Os dois ficam na pasta `dist/` depois do build.
2. O quadro de exemplo "Como a memória funciona" funciona sem chave: aulas, perguntas, flashcards e revisão.
3. Para criar quadros sobre qualquer tema, crie uma chave grátis em https://aistudio.google.com/apikey ("Create API key"), abra **Ajustes** no Trilho, cole em "Chave do Gemini" e clique em **Salvar chave**. O app testa a chave na hora.

A chave fica criptografada no seu computador (safeStorage do Windows) e nunca vai para a interface.

## Ciclo de estudo

Início (próxima parada em destaque + mapa de todas as linhas) → aula (explicação + materiais, com "Comece por aqui") → sessão (Pomodoro, Timeboxing ou 80/20) → fechamento (perguntas, explicar com as próprias palavras, flashcards ou só encerrar) → resultado (70% ou mais libera a próxima estação e o trem anda até ela; abaixo disso, reforço dos pontos errados) → revisão espaçada nos dias seguintes. "Tenho 10 minutos" revisa os cartões pendentes ou abre a aula atual em 80/20.

## Novidades da 0.2.0

- **Banco SQLite** no lugar do arquivo JSON. Na primeira abertura, os dados da 0.1 são migrados sozinhos (numa transação só, com conferência das contagens) e o JSON antigo vira `trilho-dados.importado.json`.
- **Busca** na barra de cima (Ctrl+K) em aulas, anotações e materiais, sem diferenciar acentos.
- **Cópias de segurança**: uma por dia (guarda as 7 últimas), além de Exportar e Restaurar cópia em Ajustes.
- **A IA lê os materiais**: textos e PDFs da aula entram na explicação, perguntas, cartões, nota, reforço e chat. PDF escaneado vai como arquivo. Cada material mostra se a IA leu tudo, parte ou só o título, e dá para marcar "Não enviar para a IA".
- **Visual**: tela inicial com mapa único e "Continuar"; aula com menos botões, menu de adicionar e painéis que recolhem; sessão mostra só "Fechar a aula"; anotação não se perde ao fechar o app.

## Desenvolvimento

```
npm install
node node_modules/electron/install.js   # se o npm bloquear o download do Electron
npm start
```

Testes:

```
npm test         # unidade: banco, migração, cópias, PDFs, materiais na IA, nota, revisão, Gemini
npm run e2e      # ponta a ponta no app de verdade, cada roteiro numa pasta nova
node tools/e2e-all.mjs estresse   # só um roteiro (etapa-ab, etapa-c, etapa-de, extras, fechar-anotacao,
                                  # materiais-ia, estresse, migracao, banco, design)
```

`TRILHO_EXE=<caminho do .exe>` faz os roteiros rodarem no app empacotado.

Build para Windows:

```
npm run dist
```

## Onde ficam os dados

`%APPDATA%\Trilho\`:

- `trilho.db` — banco SQLite (quadros, aulas, materiais, anotações, cartões, revisões, sessões, ajustes)
- `backups\` — cópias diárias `trilho-AAAA-MM-DD.db` e a cópia feita antes de cada restauração
- `chave.bin` — chave do Gemini criptografada
- `arquivos\` — PDFs copiados
- `trilho-dados.importado.json` — o arquivo da 0.1, guardado depois da migração
