// Gemini falso para testes de ponta a ponta: responde pelo tipo de pedido, sem rede.
import { GeminiError, MESSAGES } from '../../src/main/gemini.js';

export function fakeGemini(getKey = () => 'k') {
  const needKey = () => { if (!getKey()) throw new GeminiError('no_key', MESSAGES.no_key); };
  const pts = (prompt) => [...prompt.matchAll(/^\d+\. (.+)$/gm)].map((m) => m[1]);
  return {
    async text(models, { prompt, history, tools }) {
      needKey();
      if (tools) {
        return {
          model: models[0],
          text: `VIDEO | Vídeo real | https://www.youtube.com/watch?v=REALREAL001 | Explicação curta
ARTIGO | Artigo real | https://real.example.org/artigo | Leitura base
VIDEO | Vídeo inventado | https://www.youtube.com/watch?v=FAKEFAKE001 | Não existe`,
          data: { candidates: [{ groundingMetadata: { groundingChunks: [{ web: { uri: 'https://real.example.org/pdf-notas.pdf', title: 'real.example.org' } }] } }] },
        };
      }
      if (history) {
        // Relata o que recebeu dos materiais, para o teste conferir o que foi enviado.
        const first = history[0].parts.map((p) => p.text || '').join('');
        const seen = history.length > 1 && first.includes('MATERIAIS DO ALUNO')
          ? ` [materiais: ${[...first.matchAll(/título="([^"]+)"/g)].map((m) => m[1]).join('; ')}; anexos: ${history[0].parts.filter((p) => p.inlineData).length}; parcial: ${first.includes('leitura=parcial') ? 'sim' : 'não'}; trechos: ${first.includes('leitura=trechos') ? 'sim' : 'não'}]`: '';
        return { model: models[0], text: `Boa pergunta. Resposta curta sobre: **${history[history.length - 1].parts[0].text}**${seen}` };
      }
      return { model: models[0], text: 'ok' };
    },
    async json(models, { prompt }) {
      needKey();
      await new Promise((r) => setTimeout(r, 150));
      if (prompt.includes('Monte uma trilha')) {
        const topic = prompt.match(/sobre "([^"]+)"/)[1];
        return { lessons: Array.from({ length: 6 }, (_, i) => ({ title: `${topic} ${i + 1}`, objective: `Objetivo ${i + 1}`, keyPoints: [`Ponto A${i + 1}`, `Ponto B${i + 1}`, `Ponto C${i + 1}`] })) };
      }
      if (prompt.includes('Divida em DUAS aulas')) {
        const title = prompt.match(/^Aula: (.+)$/m)[1];
        return { parts: [1, 2].map((i) => ({ title: `${title} parte ${i}`, objective: `Objetivo da parte ${i}`, keyPoints: [`Ponto ${i}a`, `Ponto ${i}b`] })) };
      }
      if (prompt.includes('REFAZER esta aula')) {
        const ask = prompt.match(/Pedido dele, entre aspas[^"]*"([^"]*)"/)?.[1] || 'sem pedido';
        return { content: `## Versão nova\n\nRefeita a pedido: ${ask}.`, keyPoints: ['Novo ponto 1', 'Novo ponto 2', 'Novo ponto 3'], cards: [1, 2, 3, 4].map((i) => ({ front: `Nova frente ${i}`, back: `Novo verso ${i}`, point: 'Novo ponto 1' })) };
      }
      if (prompt.includes('Escreva a explicação')) {
        return { content: '## Por que importa\n\nTexto da aula com fórmula E = mc².\n\n## Na prática\n\n- Dica 1', cards: [1, 2, 3, 4].map((i) => ({ front: `Frente ${i}`, back: `Verso ${i}`, point: pts(prompt)[(i - 1) % 3] || '' })) };
      }
      if (prompt.includes('exatamente 7 perguntas')) {
        const points = pts(prompt);
        return { questions: Array.from({ length: 7 }, (_, i) => ({ question: `Pergunta ${i + 1}?`, options: ['Certa', 'Errada 1', 'Errada 2', 'Errada 3'], answer: 0, explanation: 'Porque sim.', point: points[i % points.length] })) };
      }
      if (prompt.includes('flashcards para revisão')) return { cards: [{ front: 'F', back: 'V' }, { front: 'F2', back: 'V2' }, { front: 'F3', back: 'V3' }, { front: 'F4', back: 'V4' }] };
      if (prompt.includes('O aluno explicou')) {
        const good = prompt.includes('COMPLETO');
        return { score: good ? 8.5 : 4, feedback: good ? 'Muito bem.' : 'Faltou bastante.', strengths: ['Clareza'], missing: good ? [] : [pts(prompt)[0]] };
      }
      if (prompt.includes('é um ponto fraco dele')) {
        const point = prompt.match(/ponto fraco dele\):\n"([^"]+)"/)?.[1] || '?';
        return { content: `## De outro jeito\n\nReforço só de: ${point}.`, questions: [0, 1, 2].map((i) => ({ question: `Confirma ${i + 1}?`, options: ['Certa', 'Errada 1', 'Errada 2', 'Errada 3'], answer: 0, explanation: 'Porque sim.' })) };
      }
      if (prompt.includes('não atingiu a nota mínima')) return { content: '## Outra forma de ver\n\nExplicação diferente.' };
      if (prompt.includes('Materiais disponíveis')) {
        const ids = [...prompt.matchAll(/id=(\S+)/g)].map((m) => m[1]);
        return { ranked: ids.map((id) => ({ id, note: 'Útil.' })), starterId: ids[ids.length - 1], starterReason: 'Curto e claro.' };
      }
      throw new Error('pedido desconhecido no fake');
    },
  };
}

export function fakeVerifier() {
  return {
    resolve: async (u) => u,
    verify: async (u) => {
      if (!u.includes('REAL') && !u.includes('real.')) return null;
      if (u.endsWith('.pdf')) return { type: 'pdf', title: 'Notas em PDF', url: u };
      if (u.includes('youtube')) return { type: 'video', title: 'Vídeo real', url: u, author: 'Canal' };
      return { type: 'article', title: 'Artigo real', url: u };
    },
  };
}
