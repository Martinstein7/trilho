// Quadro de exemplo, para usar o app sem chave do Gemini.
// Tema: como a memória funciona e como estudar melhor.

const q = (question, options, answer, explanation, point) => ({ question, options, answer, explanation, point });
const card = (front, back) => ({ front, back });
const wiki = (title, url, note, starter = false, reason = '') => ({ type: 'article', title, url, note, starter, reason, source: 'ai' });

export const SAMPLE_BOARD = {
  title: 'Como a memória funciona',
  level: 'iniciante',
  goal: 'Estudar qualquer assunto lembrando mais e esquecendo menos',
  minutesPerSession: 25,
  sample: true,
  lessons: [
    {
      title: 'A curva do esquecimento',
      objective: 'Entender por que esquecemos rápido e o que muda essa curva.',
      keyPoints: [
        'Sem revisão, a maior parte do que aprendemos some nos primeiros dias.',
        'Ebbinghaus mediu o esquecimento estudando sílabas sem sentido.',
        'Cada revisão bem-sucedida deixa a curva mais lenta.',
        'Conteúdo com significado é esquecido mais devagar que conteúdo decorado.',
      ],
      content: `## Por que esquecemos

No fim do século XIX, o psicólogo alemão **Hermann Ebbinghaus** decorou listas de sílabas sem sentido (como "DAX" e "BOK") e mediu quanto lembrava depois de horas e dias. O resultado ficou conhecido como **curva do esquecimento**: a lembrança cai rápido logo depois do estudo e depois se estabiliza num nível baixo.

Em números aproximados, sem nenhuma revisão:

- depois de 20 minutos, cerca de 40% já tinha sumido;
- depois de um dia, mais da metade;
- depois de uma semana, sobrava uma fração pequena.

Os números exatos variam com a pessoa e o conteúdo. O formato da curva é o que importa: **a queda maior acontece cedo**.

## O que deixa a curva mais lenta

1. **Revisar.** Cada vez que você lembra de algo com esforço, a curva seguinte cai mais devagar. É a base da revisão espaçada.
2. **Dar significado.** Ligar a ideia nova a algo que você já sabe ajuda muito. Sílabas sem sentido são o pior caso possível.
3. **Dormir bem.** O sono ajuda a consolidar o que foi estudado no dia.

## Na prática

Em vez de estudar 3 horas seguidas uma vez, é melhor estudar 1 hora e revisar rapidamente no dia seguinte, depois de alguns dias e depois de uma ou duas semanas. O Trilho faz isso por você com os flashcards.`,
      materials: [
        wiki('Hermann Ebbinghaus (Wikipédia)', 'https://pt.wikipedia.org/wiki/Hermann_Ebbinghaus', 'Quem foi o pesquisador e como ele fez os experimentos.', true, 'Curto e em português: dá o contexto antes de qualquer detalhe.'),
        wiki('Forgetting curve (Wikipedia, inglês)', 'https://en.wikipedia.org/wiki/Forgetting_curve', 'Mais detalhes sobre a curva e sua fórmula aproximada.'),
      ],
      quiz: [
        q('O que a curva do esquecimento mostra?', ['Que esquecemos de forma constante, todo dia igual', 'Que a lembrança cai rápido logo após o estudo e depois se estabiliza', 'Que só esquecemos depois de um mês', 'Que nunca esquecemos o que lemos uma vez'], 1, 'A queda maior acontece nas primeiras horas e dias. Depois a curva fica mais plana.', 'Sem revisão, a maior parte do que aprendemos some nos primeiros dias.'),
        q('Que material Ebbinghaus usou nos experimentos?', ['Poemas famosos', 'Listas de compras', 'Sílabas sem sentido', 'Fórmulas matemáticas'], 2, 'Ele usou sílabas sem sentido para medir a memória sem a ajuda do significado.', 'Ebbinghaus mediu o esquecimento estudando sílabas sem sentido.'),
        q('Por que sílabas sem sentido são "o pior caso"?', ['Porque são longas demais', 'Porque não se ligam a nada que você já sabe', 'Porque são em alemão', 'Porque têm sons parecidos'], 1, 'Sem significado não há onde "pendurar" a informação nova, então ela se perde mais rápido.', 'Conteúdo com significado é esquecido mais devagar que conteúdo decorado.'),
        q('O que acontece com a curva depois de uma revisão bem-sucedida?', ['Ela cai mais rápido', 'Ela fica igual', 'Ela cai mais devagar', 'Ela desaparece para sempre'], 2, 'Cada lembrança com esforço fortalece a memória e deixa a próxima queda mais lenta.', 'Cada revisão bem-sucedida deixa a curva mais lenta.'),
        q('Quando ocorre a maior perda de memória, sem revisão?', ['Logo após o estudo', 'Depois de um ano', 'Só durante o sono', 'Exatamente no sétimo dia'], 0, 'A queda é mais íngreme logo no início.', 'Sem revisão, a maior parte do que aprendemos some nos primeiros dias.'),
        q('Qual plano tende a gerar mais lembrança daqui a um mês?', ['3 horas seguidas uma vez', '1 hora hoje e revisões curtas nos dias seguintes', 'Ler o resumo uma vez na véspera', 'Reler o material três vezes no mesmo dia'], 1, 'Revisões espaçadas achatam a curva várias vezes.', 'Cada revisão bem-sucedida deixa a curva mais lenta.'),
        q('Além de revisar, o que ajuda a lembrar mais?', ['Estudar sempre com música alta', 'Ligar a ideia nova ao que você já sabe', 'Evitar dormir depois de estudar', 'Ler mais rápido'], 1, 'Dar significado cria conexões com memórias que já existem.', 'Conteúdo com significado é esquecido mais devagar que conteúdo decorado.'),
      ],
      cards: [
        card('Quem descreveu a curva do esquecimento?', 'Hermann Ebbinghaus, psicólogo alemão, no fim do século XIX.'),
        card('Quando a perda de memória é maior, sem revisão?', 'Logo depois do estudo: nas primeiras horas e dias.'),
        card('O que cada revisão bem-sucedida faz com a curva?', 'Deixa a próxima queda mais lenta.'),
        card('Por que conteúdo com significado dura mais?', 'Porque se liga ao que você já sabe.'),
      ],
    },
    {
      title: 'Recuperação ativa',
      objective: 'Trocar a releitura por testes que obrigam o cérebro a buscar a resposta.',
      keyPoints: [
        'Tentar lembrar fortalece mais a memória do que reler.',
        'Errar uma tentativa e ver a correção também ajuda a aprender.',
        'Releitura dá sensação de domínio, mas engana.',
      ],
      content: `## Testar é estudar

O **efeito de teste** (ou recuperação ativa) é um dos resultados mais sólidos da psicologia cognitiva: **tentar lembrar** uma informação fortalece a memória mais do que estudá-la de novo pelo mesmo tempo.

Em um experimento clássico, um grupo leu um texto quatro vezes; outro leu uma vez e tentou escrever tudo de memória três vezes. Uma semana depois, o segundo grupo lembrava bem mais, embora achasse que tinha aprendido menos.

## A armadilha da releitura

Reler dá uma sensação boa: o texto parece familiar e você acha que sabe. Isso se chama **ilusão de fluência**. Reconhecer não é o mesmo que lembrar.

## Como aplicar

- Feche o material e escreva o que lembra.
- Responda perguntas antes de olhar a resposta.
- Use flashcards: leia a frente, **responda em voz alta ou mentalmente**, só depois vire.
- Errou? Ótimo: ver a correção logo depois de errar também fixa a resposta certa.`,
      materials: [
        wiki('Testing effect (Wikipedia, inglês)', 'https://en.wikipedia.org/wiki/Testing_effect', 'Resumo das pesquisas sobre o efeito de teste.', true, 'Explica o efeito e os principais experimentos em poucos parágrafos.'),
      ],
      quiz: [
        q('O que é recuperação ativa?', ['Reler o texto marcando com caneta', 'Tentar lembrar a informação sem olhar', 'Ouvir a aula em velocidade 2x', 'Copiar o resumo de outra pessoa'], 1, 'É o esforço de buscar a resposta na memória.', 'Tentar lembrar fortalece mais a memória do que reler.'),
        q('No experimento clássico, qual grupo lembrou mais depois de uma semana?', ['O que releu quatro vezes', 'O que leu uma vez e tentou lembrar três vezes', 'Os dois lembraram igual', 'Nenhum lembrou nada'], 1, 'Quem praticou lembrar se saiu melhor, apesar de achar que tinha aprendido menos.', 'Tentar lembrar fortalece mais a memória do que reler.'),
        q('O que é ilusão de fluência?', ['Falar uma língua estrangeira sem sotaque', 'Achar que sabe porque o texto parece familiar', 'Ler muito rápido', 'Esquecer tudo de uma vez'], 1, 'Reconhecer o texto não significa conseguir lembrar dele sozinho.', 'Releitura dá sensação de domínio, mas engana.'),
        q('Errar uma pergunta de treino é...', ['Perda de tempo', 'Útil, se você vê a correção logo depois', 'Sinal de que deve parar de estudar', 'Algo que apaga a memória'], 1, 'O erro seguido de correção também fixa a resposta certa.', 'Errar uma tentativa e ver a correção também ajuda a aprender.'),
        q('Qual é o jeito certo de usar um flashcard?', ['Virar logo e ler as duas faces', 'Responder antes de virar', 'Ler só a frente', 'Copiar o cartão várias vezes'], 1, 'O ganho vem do esforço de responder antes de ver.', 'Tentar lembrar fortalece mais a memória do que reler.'),
        q('Por que a releitura parece eficiente?', ['Porque é eficiente de verdade', 'Porque o texto fica familiar e dá sensação de domínio', 'Porque cansa mais', 'Porque usa mais tempo'], 1, 'A familiaridade engana: parece que você sabe.', 'Releitura dá sensação de domínio, mas engana.'),
        q('Qual atividade é recuperação ativa?', ['Grifar o livro', 'Assistir ao vídeo de novo', 'Escrever tudo o que lembra com o material fechado', 'Organizar as anotações por cor'], 2, 'Escrever de memória obriga a buscar a informação.', 'Tentar lembrar fortalece mais a memória do que reler.'),
      ],
      cards: [
        card('O que é o efeito de teste?', 'Tentar lembrar fortalece a memória mais do que estudar de novo pelo mesmo tempo.'),
        card('O que é ilusão de fluência?', 'Achar que sabe só porque o material parece familiar.'),
        card('Errar no treino ajuda?', 'Sim, se você vê a correção logo depois.'),
      ],
    },
    {
      title: 'Repetição espaçada',
      objective: 'Saber quando revisar para gastar menos tempo e lembrar por mais tempo.',
      keyPoints: [
        'Revisar em intervalos crescentes é mais eficiente que revisar tudo junto.',
        'O melhor momento de revisar é quando você está quase esquecendo.',
        'Cartões difíceis voltam antes; fáceis, bem depois.',
      ],
      content: `## Espaçar em vez de amontoar

Estudar o mesmo conteúdo várias vezes **no mesmo dia** (o famoso "virar a noite") funciona para a prova de amanhã, mas some rápido. Distribuir as mesmas revisões **ao longo de dias e semanas** gera uma memória muito mais duradoura. Isso é o **efeito de espaçamento**.

## Intervalos que crescem

A ideia é revisar logo antes de esquecer. Cada revisão bem-sucedida permite esperar mais até a próxima:

| Revisão | Quando |
|---|---|
| 1ª | 1 dia depois |
| 2ª | 3 dias depois |
| 3ª | cerca de 1 semana depois |
| 4ª | 2 a 3 semanas depois |

## Como o Trilho faz

Ao revisar um cartão, você escolhe:

- **Errei**: o cartão volta amanhã.
- **Lembrei**: o intervalo cresce.
- **Fácil**: o intervalo cresce ainda mais.

Assim você gasta tempo só com o que está quase esquecendo. O sistema de caixas de Leitner, feito com cartões de papel, segue a mesma lógica.`,
      materials: [
        wiki('Repetição espaçada (Wikipédia)', 'https://pt.wikipedia.org/wiki/Repeti%C3%A7%C3%A3o_espa%C3%A7ada', 'Visão geral em português.', true, 'Em português e direto ao ponto.'),
        wiki('Leitner system (Wikipedia, inglês)', 'https://en.wikipedia.org/wiki/Leitner_system', 'Como fazer repetição espaçada com caixas de cartões de papel.'),
      ],
      quiz: [
        q('O que é o efeito de espaçamento?', ['Estudar em salas grandes', 'Lembrar mais quando as revisões são distribuídas no tempo', 'Deixar espaços em branco nas anotações', 'Estudar só nos fins de semana'], 1, 'As mesmas revisões, espalhadas em dias, geram memória mais duradoura.', 'Revisar em intervalos crescentes é mais eficiente que revisar tudo junto.'),
        q('Qual é o melhor momento para revisar?', ['Logo depois de estudar, várias vezes seguidas', 'Quando você está quase esquecendo', 'Só na véspera da prova', 'Nunca, basta estudar uma vez'], 1, 'Lembrar com algum esforço fortalece mais.', 'O melhor momento de revisar é quando você está quase esquecendo.'),
        q('No Trilho, o que acontece quando você marca "Errei"?', ['O cartão é apagado', 'O cartão volta amanhã', 'O cartão volta daqui a um mês', 'Nada muda'], 1, 'Cartões errados voltam logo para você reforçar.', 'Cartões difíceis voltam antes; fáceis, bem depois.'),
        q('E quando marca "Fácil"?', ['O intervalo até a próxima revisão cresce mais', 'O cartão volta em 5 minutos', 'O cartão volta amanhã', 'O intervalo diminui'], 0, 'Se está fácil, você pode esperar mais.', 'Cartões difíceis voltam antes; fáceis, bem depois.'),
        q('"Virar a noite" estudando costuma...', ['Gerar memória de longo prazo', 'Funcionar para o dia seguinte e sumir rápido', 'Ser a técnica mais eficiente', 'Não ter efeito nenhum'], 1, 'Amontoar funciona no curtíssimo prazo, mas a memória não dura.', 'Revisar em intervalos crescentes é mais eficiente que revisar tudo junto.'),
        q('Por que os intervalos crescem a cada acerto?', ['Para economizar papel', 'Porque a memória fica mais estável a cada revisão', 'Porque o app fica lento', 'Para você esquecer de propósito'], 1, 'Cada revisão achata a curva, então dá para esperar mais.', 'O melhor momento de revisar é quando você está quase esquecendo.'),
        q('O sistema de Leitner usa...', ['Caixas de cartões de papel', 'Vídeos curtos', 'Música clássica', 'Mapas mentais'], 0, 'Cartões acertados vão para caixas revisadas com menos frequência.', 'Revisar em intervalos crescentes é mais eficiente que revisar tudo junto.'),
      ],
      cards: [
        card('O que é o efeito de espaçamento?', 'Revisões distribuídas no tempo geram memória mais duradoura que revisões amontoadas.'),
        card('Quando revisar um cartão?', 'Quando você está quase esquecendo.'),
        card('Quanto tempo depois vem a 1ª revisão, em geral?', 'Cerca de 1 dia depois.'),
      ],
    },
    {
      title: 'Intercalação e variedade',
      objective: 'Misturar tipos de problema para aprender a escolher a estratégia certa.',
      keyPoints: [
        'Intercalar é misturar tipos de exercício em vez de fazer um tipo por vez.',
        'Parece mais difícil durante o treino, mas rende mais na prova.',
        'Ajuda a perceber qual método usar em cada situação.',
      ],
      content: `## Blocos x mistura

Treinar **em blocos** é fazer 20 exercícios do tipo A, depois 20 do tipo B. Treinar **intercalado** é misturar A, B e C na mesma sessão.

Durante o treino, os blocos parecem melhores: você "pega o jeito" e acerta em sequência. Mas nos testes posteriores, quem intercalou costuma se sair melhor.

## Por que funciona

Na prova, os problemas não vêm com etiqueta dizendo qual método usar. Intercalar obriga você a **identificar o tipo de problema** antes de resolver, que é justamente a habilidade cobrada.

## Dificuldade desejável

Intercalação é uma **dificuldade desejável**: algo que deixa o estudo mais trabalhoso agora, mas melhora o resultado depois. Espaçar revisões e testar a si mesmo também entram nessa lista.

## Como aplicar

- Ao revisar matemática ou física, misture capítulos.
- Ao estudar idiomas, alterne leitura, escuta e escrita.
- Nos flashcards, deixe os cartões de vários temas juntos.`,
      materials: [
        wiki('Desirable difficulty (Wikipedia, inglês)', 'https://en.wikipedia.org/wiki/Desirable_difficulty', 'O conceito de dificuldade desejável e exemplos.', true, 'Liga a intercalação às outras técnicas deste quadro.'),
      ],
      quiz: [
        q('O que é treinar de forma intercalada?', ['Fazer um tipo de exercício por vez', 'Misturar tipos de exercício na mesma sessão', 'Estudar com intervalos de 5 minutos', 'Estudar em dupla'], 1, 'Intercalar é misturar tipos diferentes.', 'Intercalar é misturar tipos de exercício em vez de fazer um tipo por vez.'),
        q('Durante o treino, a intercalação costuma parecer...', ['Mais fácil', 'Mais difícil', 'Igual aos blocos', 'Impossível'], 1, 'Parece mais difícil, mas rende mais depois.', 'Parece mais difícil durante o treino, mas rende mais na prova.'),
        q('Qual habilidade a intercalação treina especialmente?', ['Velocidade de leitura', 'Identificar qual método usar em cada problema', 'Memorizar números de página', 'Escrever com letra bonita'], 1, 'Sem etiqueta, você precisa reconhecer o tipo do problema.', 'Ajuda a perceber qual método usar em cada situação.'),
        q('O que é uma dificuldade desejável?', ['Um obstáculo que piora o resultado', 'Algo que torna o estudo mais trabalhoso agora e melhora o resultado depois', 'Uma prova muito difícil', 'Estudar com sono'], 1, 'É esforço que compensa no longo prazo.', 'Parece mais difícil durante o treino, mas rende mais na prova.'),
        q('Qual destas também é uma dificuldade desejável?', ['Reler o resumo', 'Testar a si mesmo', 'Grifar tudo', 'Estudar com o celular ao lado'], 1, 'Testar-se exige esforço e fortalece a memória.', 'Parece mais difícil durante o treino, mas rende mais na prova.'),
        q('Em blocos, você "pega o jeito" porque...', ['Já sabe qual método usar antes de ler o problema', 'Os problemas são mais fáceis', 'Estuda por mais tempo', 'Tem mais sono'], 0, 'Em blocos, o método é sempre o mesmo, então você não treina escolhê-lo.', 'Ajuda a perceber qual método usar em cada situação.'),
        q('Como aplicar intercalação nos flashcards?', ['Separar um baralho por tema e revisar um tema por mês', 'Deixar cartões de vários temas juntos', 'Revisar só os cartões fáceis', 'Apagar cartões antigos'], 1, 'Misturar temas treina a recuperação em contextos variados.', 'Intercalar é misturar tipos de exercício em vez de fazer um tipo por vez.'),
      ],
      cards: [
        card('Intercalar x blocos: qual rende mais na prova?', 'Intercalar, mesmo parecendo mais difícil no treino.'),
        card('O que é dificuldade desejável?', 'Esforço extra no estudo que melhora o resultado depois.'),
        card('Que habilidade a intercalação treina?', 'Reconhecer o tipo do problema e escolher o método.'),
      ],
    },
    {
      title: 'Sono e consolidação',
      objective: 'Entender o papel do sono para fixar o que foi estudado.',
      keyPoints: [
        'Durante o sono, o cérebro reorganiza e fortalece memórias do dia.',
        'Dormir pouco atrapalha tanto aprender quanto lembrar.',
        'Uma revisão curta antes de dormir pode ajudar.',
      ],
      content: `## O cérebro trabalha à noite

**Consolidação** é o processo que transforma uma memória recente e frágil em algo estável. Boa parte dele acontece **durante o sono**: o cérebro "repassa" o que foi vivido e aprendido no dia e fortalece essas conexões.

## Dormir pouco custa caro

- **Antes de estudar**: uma noite mal dormida reduz a capacidade de registrar informação nova.
- **Depois de estudar**: sem sono, a consolidação fica prejudicada e você lembra menos.

Trocar horas de sono por horas de estudo na véspera costuma ser um mau negócio.

## Como aplicar

- Mantenha horários regulares de sono.
- Faça uma **revisão curta** do dia antes de dormir, como os flashcards pendentes.
- Cochilos curtos depois de estudar também podem ajudar.`,
      materials: [
        wiki('Sleep and memory (Wikipedia, inglês)', 'https://en.wikipedia.org/wiki/Sleep_and_memory', 'Pesquisas sobre a relação entre sono e memória.', true, 'Reúne as principais pesquisas em um só lugar.'),
      ],
      quiz: [
        q('O que é consolidação da memória?', ['Esquecer o que não importa', 'Transformar uma memória recente e frágil em algo estável', 'Decorar uma lista', 'Ler em voz alta'], 1, 'Consolidar é estabilizar a memória.', 'Durante o sono, o cérebro reorganiza e fortalece memórias do dia.'),
        q('Quando acontece boa parte da consolidação?', ['Durante o sono', 'Durante o café da manhã', 'Só durante a prova', 'Enquanto relemos o material'], 0, 'O sono é um momento-chave para consolidar.', 'Durante o sono, o cérebro reorganiza e fortalece memórias do dia.'),
        q('Dormir mal antes de estudar...', ['Não tem efeito', 'Reduz a capacidade de registrar informação nova', 'Melhora a concentração', 'Só afeta a memória de longo prazo'], 1, 'O cansaço atrapalha a entrada de informação nova.', 'Dormir pouco atrapalha tanto aprender quanto lembrar.'),
        q('Virar a noite estudando na véspera da prova costuma...', ['Ser a melhor estratégia', 'Prejudicar a consolidação e a lembrança', 'Não fazer diferença', 'Dobrar a memória'], 1, 'Sem sono, você consolida menos e rende pior.', 'Dormir pouco atrapalha tanto aprender quanto lembrar.'),
        q('O que é uma boa prática antes de dormir?', ['Estudar um assunto totalmente novo por 3 horas', 'Fazer uma revisão curta do que estudou', 'Tomar café', 'Usar o celular até tarde'], 1, 'Uma revisão curta prepara a consolidação daquela noite.', 'Uma revisão curta antes de dormir pode ajudar.'),
        q('Cochilos curtos depois de estudar...', ['Apagam o que foi estudado', 'Podem ajudar a consolidar', 'São proibidos', 'Só atrapalham'], 1, 'Cochilos também têm fases que ajudam a consolidar.', 'Durante o sono, o cérebro reorganiza e fortalece memórias do dia.'),
        q('Por que horários regulares de sono ajudam?', ['Porque o cérebro consolida melhor com um sono estável', 'Porque o dia fica mais longo', 'Porque dispensam revisões', 'Não ajudam'], 0, 'Regularidade favorece um sono de qualidade, e com ele a consolidação.', 'Dormir pouco atrapalha tanto aprender quanto lembrar.'),
      ],
      cards: [
        card('O que é consolidação?', 'Transformar uma memória recente e frágil em algo estável.'),
        card('Dormir pouco atrapalha o quê?', 'Tanto aprender coisas novas quanto lembrar do que foi estudado.'),
        card('O que fazer antes de dormir?', 'Uma revisão curta, como os flashcards pendentes.'),
      ],
    },
  ],
};
