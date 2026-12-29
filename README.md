# Trilho

App de desktop para Windows para estudar qualquer tema em um lugar só: trilha de aulas montada por IA, materiais (vídeos, artigos, PDFs), anotações, sessões cronometradas, perguntas, flashcards e revisão espaçada. Visual de mapa de metrô: cada quadro é uma linha, cada aula é uma estação.

Feito com Electron, HTML, CSS e JavaScript puro. IA pelo Gemini, com a sua própria chave. Dados num banco SQLite local.

## Como usar

1. Baixe em https://github.com/Martinstein7/trilho/releases/latest o `Trilho-Setup-x.y.z.exe` (instala e se atualiza sozinho) ou o `Trilho-x.y.z-portatil.exe` (não instala; avisa quando há versão nova). Depois do build, os dois ficam na pasta `dist/`.
2. O quadro de exemplo "Como a memória funciona" funciona sem chave: aulas, perguntas, flashcards e revisão.
3. Para criar quadros sobre qualquer tema, crie uma chave grátis em https://aistudio.google.com/apikey ("Create API key"), abra **Ajustes** no Trilho, cole em "Chave do Gemini" e clique em **Salvar chave**. O app testa a chave na hora.

A chave fica criptografada no seu computador (safeStorage do Windows) e nunca vai para a interface.

## Ciclo de estudo

Início (próxima parada em destaque + mapa de todas as linhas) → aula (explicação + materiais, com "Comece por aqui") → sessão (Pomodoro, Timeboxing ou 80/20) → fechamento (perguntas, explicar com as próprias palavras, flashcards ou só encerrar) → resultado (70% ou mais libera a próxima estação e o trem anda até ela; abaixo disso, reforço dos pontos errados) → revisão espaçada nos dias seguintes. "Tenho 10 minutos" revisa os cartões pendentes ou abre a aula atual em 80/20.

## Novidades da 0.4.0

- **Grifar PDFs**: os PDFs da aula abrem num visualizador próprio. Selecione um trecho e escolha **Grifar** (G), **Anotar** (A, vai para as anotações como citação com a página) ou **Cartão** (C, abre o editor com o trecho no verso). Clique num grifo para mandar de novo, criar cartão ou remover. Zoom com + e −; "Visualizador padrão" abre o leitor do Chromium (para imprimir ou buscar). PDF escaneado avisa que não tem texto para grifar.
- **Cartões à mão**: aba **Cartões** na aula (tecla C) para criar, editar e apagar, com o ponto essencial ligado (conta nos pontos fracos). No treino e na revisão, **Editar** (E) corrige ou apaga o cartão na hora.
- **Editar a trilha**: no menu de cada estação (e no "…" da aula): **Refazer com a IA** (com um pedido, ex.: "mais exemplos, nível básico"; suas anotações, materiais e cartões ficam), **Dividir em duas**, **Inserir aula depois**, **Mover** e **Remover**.
- **Exportar anotações** do quadro em **PDF** ou **Markdown**, na ordem da trilha, com pontos essenciais e seus cartões (opcionais).
- **Atalhos de teclado**: aperte **?** em qualquer tela para ver a lista. Ctrl+1 a 4 trocam de tela; na aula, N (anotações), D (dúvida), C (cartão), M (material), [ e ] (painéis), S (sessão), F (fechar), Alt+← e Alt+→ (aula anterior e próxima); no fechamento e no quiz, 1 a 4 (ou A a D) e Enter.
- **Menos cota da IA**: no modo **Econômico** (padrão), cada pedido leva só os trechos dos materiais ligados a ele (materiais pequenos vão inteiros), e PDFs escaneados vão só ao criar a aula, as perguntas e os cartões. O chat manda os trechos ligados à pergunta. Em Ajustes dá para voltar ao modo **Completo** e ver quanto foi no último pedido.

## Novidades da 0.3.0

- **Atualização automática**: o app instalado procura versão nova no GitHub ao abrir (e a cada 6 horas), baixa em segundo plano e instala quando você sai, ou na hora, em "Atualizar agora". O portátil avisa e abre o download. Em Ajustes ficam a versão instalada e "Procurar atualização".
- **Progresso**: tela nova com dias seguidos, calendário dos dias estudados, tempo por semana e por quadro.
- **Pontos fracos**: o Trilho junta perguntas erradas, pontos que faltaram na explicação e cartões esquecidos, por ponto essencial de cada aula, e mostra onde concentrar o estudo ("você errou 4 de 6 perguntas e esqueceu 3 cartões"). "Revisar com material" faz a IA montar um reforço só daquele ponto (com os seus materiais), sugere material novo e termina com 3 perguntas. Um ponto sai da lista quando você acerta duas vezes seguidas. O Início mostra o ponto mais fraco do momento.
- **Lembrete de revisão**: aviso do Windows no horário escolhido (19h por padrão), uma vez por dia e só se houver cartões. Ao fechar a janela, o Trilho fica perto do relógio; para sair, use o menu do ícone ou "Sair do Trilho" em Ajustes. Opcional: abrir junto com o Windows.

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
npm test         # unidade: banco, migração, cópias, PDFs, trechos dos materiais, atalhos, exportação, grifos, nota, revisão, Gemini
npm run e2e      # ponta a ponta no app de verdade, cada roteiro numa pasta nova (IA e atualizador falsos)
node tools/e2e-all.mjs estresse   # só um roteiro (etapa-ab, etapa-c, etapa-de, extras, fechar-anotacao, atualizacao,
                                  # progresso, bandeja, atalhos, cartoes, exportar, trilha, grifos, materiais-ia,
                                  # estresse, migracao, banco, design)
```

`TRILHO_EXE=<caminho do .exe>` faz os roteiros rodarem no app empacotado.

Build para Windows (gera o instalador, o portátil e o `latest.yml` que o atualizador lê; para publicar, suba os três no release do GitHub):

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
