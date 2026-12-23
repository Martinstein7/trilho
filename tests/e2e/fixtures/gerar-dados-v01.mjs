// Gera um trilho-dados.json no formato da 0.1 para testar a migração.
import fs from 'node:fs';
import { buildBoard, defaultData } from '../../../src/renderer/js/core/model.js';
import { reviewCard } from '../../../src/renderer/js/core/srs.js';
import { SAMPLE_BOARD } from '../../../src/main/sample-board.js';

const data = defaultData();
const a = buildBoard(SAMPLE_BOARD);
const b = buildBoard({ title: 'Física básica: ótica', level: 'iniciante', goal: 'Entender reflexão e refração', minutesPerSession: 30,
  lessons: [{ title: 'Reflexão', objective: 'Lei da reflexão', keyPoints: ['ângulo de incidência'] }, { title: 'Refração', objective: 'Lei de Snell', keyPoints: ['índice de refração'] }] }, [a.board]);
const l0 = a.board.lessons[0];
l0.notes = 'Anotação antiga da versão 0.1 com acentuação: memória, revisão.';
l0.chat = [{ role: 'user', text: 'O que é a curva?' }, { role: 'model', text: 'É a queda da lembrança com o tempo.' }];
l0.attempts = [{ kind: 'quiz', percent: 86, passed: true, forced: false, date: '2026-12-01T12:00:00.000Z' }];
l0.done = true;
l0.bestPercent = 86;
a.board.lessons[1].reinforcement = { content: 'Reforço antigo', points: ['testar-se'], materials: [], createdAt: '2026-12-02T10:00:00.000Z', dismissed: false };
const cards = [...a.cards, ...b.cards];
cards[0] = reviewCard(cards[0], 'lembrei', '2026-12-01');
data.boards.push(a.board, b.board);
data.cards.push(...cards);
data.settings.theme = 'light';
data.settings.passThreshold = 75;
data.lastBoardId = b.board.id;
fs.writeFileSync(new URL('./dados-v01.json', import.meta.url), JSON.stringify(data, null, 2));
console.log(`${data.boards.length} quadros, ${data.boards.reduce((n, x) => n + x.lessons.length, 0)} aulas, ${data.cards.length} cartões`);
