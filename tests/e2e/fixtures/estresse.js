// Dados extremos para o teste de estresse (formato da 0.1, entram pela migração):
// 12 quadros, um com 30 aulas, títulos de 120 caracteres, aula sem materiais e anotação de 50 mil caracteres.
import { buildBoard, defaultData, makeMaterial } from '../../../src/renderer/js/core/model.js';

const LONG = 'Termodinâmica estatística aplicada a sistemas biológicos complexos fora do equilíbrio, com ênfase em motores moleculares';

export function stressData() {
  const data = defaultData();
  const boards = [];
  // Quadro com 30 aulas e títulos longos.
  const big = buildBoard({
    title: LONG,
    level: 'avançado',
    goal: 'Ler artigos da área sem travar em cada equação, entendendo as hipóteses e os limites de cada modelo.',
    minutesPerSession: 50,
    lessons: Array.from({ length: 30 }, (_, i) => ({
      title: i % 3 === 0 ? `${i + 1}. ${LONG}`.slice(0, 120) : `Aula ${i + 1}: ${['Entropia', 'Energia livre', 'Flutuações', 'Equação mestra', 'Difusão'][i % 5]}`,
      objective: i % 4 === 0 ? `${LONG}. ${LONG}.` : 'Entender a ideia central e quando ela vale.',
      keyPoints: ['Primeiro ponto essencial', 'Segundo ponto essencial com uma frase um pouco mais longa para quebrar a linha', 'Terceiro ponto'],
    })),
  }, boards);
  boards.push(big.board);
  const lessons = big.board.lessons;
  lessons.slice(0, 7).forEach((l) => { l.done = true; l.bestPercent = 80; });
  // Aula atual: título longo, sem materiais e com anotação enorme.
  const current = lessons[7];
  current.title = `${LONG}`.slice(0, 120);
  current.materials = [];
  current.content = '## Por que importa\n\n' + 'Um parágrafo de explicação. '.repeat(60);
  current.notes = Array.from({ length: 1200 }, (_, i) => `Linha ${String(i).padStart(4, '0')} da anotação de teste com acento é.`).join('\n').slice(0, 50000);
  // Uma aula com materiais de títulos longos.
  lessons[0].materials = Array.from({ length: 6 }, (_, i) => makeMaterial({ type: ['video', 'pdf', 'article', 'text', 'link', 'article'][i], title: `${LONG} (${i + 1})`, url: 'https://example.org/' + 'x'.repeat(80), source: 'ai', note: 'Para que serve, numa frase longa o bastante para ocupar duas linhas no painel lateral.' }));

  // Mais 11 quadros, de tamanhos variados.
  for (let i = 0; i < 11; i++) {
    const n = [3, 5, 8, 12, 4, 6, 9, 15, 2, 7, 10][i];
    const b = buildBoard({
      title: i === 4 ? LONG : `Quadro ${i + 2}: ${['Cálculo', 'História do Brasil', 'Inglês técnico', 'Química orgânica', 'Estatística', 'Redação', 'Biologia celular', 'Economia', 'Filosofia', 'Programação', 'Geografia'][i]}`,
      level: 'básico',
      goal: '',
      minutesPerSession: 25,
      lessons: Array.from({ length: n }, (_, j) => ({ title: j === 1 && i % 2 ? LONG : `Estação ${j + 1}`, objective: 'Objetivo curto.', keyPoints: ['a', 'b', 'c'] })),
    }, boards);
    b.board.lessons.slice(0, i % 4).forEach((l) => { l.done = true; });
    boards.push(b.board);
  }
  data.boards = boards;
  data.cards = [];
  data.lastBoardId = big.board.id;
  return data;
}
