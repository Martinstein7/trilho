// Ajustes: chave do Gemini, tema, nota mínima, Pomodoro e modelos.
import { h, toast, clear, confirmDialog } from '../ui.js';
import { icon } from '../icons.js';
import { applyTheme, go } from '../app.js';
import { settings, setSetting, flush } from '../state.js';
import { clampThreshold } from '../core/grading.js';
import { DEFAULT_SETTINGS } from '../core/model.js';
import { openNewBoard } from '../newboard.js';
import { updateState, updateText, applyLabel, onUpdateChange, checkNow } from '../update.js';
import { lastMaterialUse } from '../ai.js';

const thousands = (n) => (n >= 1000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : String(n));

export const name = 'settings';

const ipcMessage = (err) => String(err?.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

async function exportCopy() {
  try {
    await flush();
    const r = await window.trilho.exportCopy();
    if (r) toast('Cópia exportada.');
  } catch (err) {
    toast(`Não foi possível exportar: ${ipcMessage(err)}`, 'error');
  }
}

async function restoreCopy() {
  try {
    const picked = await window.trilho.pickCopy();
    if (!picked) return;
    if (!picked.ok) return toast(picked.reason, 'error');
    const ok = await confirmDialog('Restaurar esta cópia?',
      `Tudo o que está no Trilho agora será trocado pelo conteúdo de ${picked.name} (${picked.boards} ${picked.boards === 1 ? 'quadro' : 'quadros'}). Antes, o estado atual é guardado na pasta de cópias, para você poder voltar.`,
      'Restaurar');
    if (!ok) return;
    await flush();
    await window.trilho.restoreCopy();
    location.reload();
  } catch (err) {
    toast(`Não foi possível restaurar: ${ipcMessage(err)}`, 'error');
  }
}

export async function render({ focusKey = false, newBoard = false } = {}) {
  const s = settings();
  if (newBoard) queueMicrotask(openNewBoard);

  // ---- Chave ----
  const keyBox = h('div', { class: 'stack' });
  const keyInput = h('input', { type: 'password', class: 'field', placeholder: 'Cole sua chave aqui', autocomplete: 'off', spellcheck: false });
  async function renderKey() {
    const st = await window.trilho.keyStatus();
    clear(keyBox,
      h('p', { class: st.hasKey ? 'key-ok' : 'muted' }, st.hasKey ? `Chave salva (termina em ${st.hint}). Guardada criptografada neste computador.` : 'Nenhuma chave salva. O quadro de exemplo funciona sem chave.'),
      h('form', { class: 'row', onsubmit: async (e) => {
        e.preventDefault();
        try {
          await window.trilho.setKey(keyInput.value);
          keyInput.value = '';
          toast('Chave salva. Testando…');
          const r = await window.trilho.ai('ping', {});
          if (r.ok) toast('Chave funcionando.');
          else toast(r.error.message, 'error');
        } catch (err) {
          toast(String(err.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error');
        }
        renderKey();
      } }, keyInput, h('button', { class: 'btn primary', type: 'submit' }, 'Salvar chave')),
      st.hasKey ? h('button', { class: 'link-btn', onclick: async () => { await window.trilho.clearKey(); toast('Chave removida.'); renderKey(); } }, 'Remover chave') : null);
    if (focusKey) keyInput.focus();
  }
  renderKey();

  // ---- Tema ----
  const themes = [['system', 'Do sistema'], ['light', 'Claro'], ['dark', 'Escuro']];
  const themeSeg = h('div', { class: 'segmented' }, themes.map(([v, label]) =>
    h('button', { class: 'seg', 'aria-pressed': String(s.theme === v), onclick: (e) => {
      setSetting('theme', v);
      applyTheme();
      e.currentTarget.parentElement.querySelectorAll('.seg').forEach((b, i) => b.setAttribute('aria-pressed', String(themes[i][0] === v)));
    } }, label)));

  // ---- Uso dos materiais pela IA (economia de cota) ----
  const budgets = [['eco', 'Econômico'], ['full', 'Completo']];
  const BUDGET_HINT = {
    eco: 'Vão só os trechos dos materiais ligados a cada pedido (até uns 20 mil caracteres) e os PDFs escaneados só ao criar a aula, as perguntas e os cartões. Gasta bem menos cota.',
    full: 'Vai o máximo dos materiais em todo pedido (até 60 mil caracteres) e os PDFs escaneados sempre. As respostas podem citar mais detalhes, mas a cota acaba mais rápido.',
  };
  const budgetHint = h('p', { class: 'field-hint' }, BUDGET_HINT[s.aiBudget === 'full' ? 'full' : 'eco']);
  const budgetSeg = h('div', { class: 'segmented' }, budgets.map(([v, label]) =>
    h('button', { class: 'seg', 'aria-pressed': String((s.aiBudget === 'full' ? 'full' : 'eco') === v), onclick: (e) => {
      setSetting('aiBudget', v);
      budgetHint.textContent = BUDGET_HINT[v];
      e.currentTarget.parentElement.querySelectorAll('.seg').forEach((b, i) => b.setAttribute('aria-pressed', String(budgets[i][0] === v)));
    } }, label)));
  const use = lastMaterialUse();
  const useLine = use ? h('p', { class: 'muted' }, `No último pedido com materiais, a IA recebeu ${thousands(use.sent)} de ${thousands(use.total)} caracteres (${use.total ? Math.round((use.sent / use.total) * 100) : 0}%).`) : null;

  // ---- Nota mínima ----
  const thr = h('input', { type: 'number', min: 0, max: 100, step: 5, value: s.passThreshold, class: 'field short' });
  thr.addEventListener('change', () => {
    s.passThreshold = clampThreshold(thr.value);
    thr.value = s.passThreshold;
    setSetting('passThreshold', s.passThreshold);
  });

  // ---- Pomodoro ----
  const pomo = (key, label, min, max) => {
    const el = h('input', { type: 'number', min, max, value: s.pomodoro[key], class: 'field short' });
    el.addEventListener('change', () => {
      s.pomodoro[key] = Math.min(max, Math.max(min, Math.round(Number(el.value) || min)));
      el.value = s.pomodoro[key];
      setSetting('pomodoro', s.pomodoro);
    });
    return h('label', { class: 'label' }, label, el);
  };

  // ---- Modelos ----
  const models = (key, label, help) => {
    const ta = h('textarea', { class: 'field mono', rows: 4 });
    ta.value = s[key].join('\n');
    ta.addEventListener('change', () => {
      const list = ta.value.split(/\s+/).map((x) => x.trim()).filter(Boolean);
      s[key] = list.length ? list : [...DEFAULT_SETTINGS[key]];
      ta.value = s[key].join('\n');
      setSetting(key, s[key]);
    });
    return h('label', { class: 'label' }, label, h('small', {}, help), ta);
  };

  // ---- Lembrete e bandeja ----
  const check = (key, label, onChange) => {
    const box = h('input', { type: 'checkbox', checked: s[key] !== false && !!s[key] });
    box.addEventListener('change', () => { setSetting(key, box.checked); onChange?.(box.checked, box); });
    return h('label', { class: 'check' }, box, h('span', {}, label));
  };
  const time = h('input', { type: 'time', class: 'field short', value: s.reminderTime || '19:00', 'aria-label': 'Horário do lembrete' });
  time.addEventListener('change', () => {
    if (!/^\d{2}:\d{2}$/.test(time.value)) return;
    setSetting('reminderTime', time.value);
    setSetting('lastReminderDay', '');
  });
  const loginRow = h('div', { class: 'stack' });
  window.trilho.loginSupported().then((ok) => {
    if (!ok) return;
    loginRow.append(check('openAtLogin', 'Abrir o Trilho junto com o Windows (começa escondido, perto do relógio)', (on) => window.trilho.setOpenAtLogin(on)));
  });

  // ---- Atualização ----
  const updBox = h('div', { class: 'stack' });
  const renderUpd = (st) => {
    const label = applyLabel(st);
    clear(updBox,
      h('p', { class: 'muted update-status' }, `Versão instalada: ${st.current || '—'}. ${updateText(st)}`.trim()),
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', disabled: ['checking', 'downloading'].includes(st.status) || st.mode === 'dev', onclick: checkNow }, 'Procurar atualização'),
        label ? h('button', { class: 'btn primary', type: 'button', onclick: () => window.trilho.applyUpdate() }, label) : null),
      st.mode === 'dev' ? h('p', { class: 'muted' }, 'A atualização automática só funciona no app instalado ou portátil.') : null,
      st.mode === 'portable' ? h('p', { class: 'muted' }, 'Versão portátil: quando houver versão nova, o Trilho avisa e abre o download. Baixe o arquivo novo e use no lugar deste; seus dados continuam os mesmos.') : null);
  };
  renderUpd(updateState());
  const stopUpd = onUpdateChange(renderUpd);

  return { leave: stopUpd, node: h('div', { class: 'page narrow settings' },
    h('h1', {}, 'Ajustes'),
    h('section', { class: 'card-section', id: 'key' },
      h('h2', {}, 'Chave do Gemini'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Abra o Google AI Studio e entre com sua conta Google. ',
          h('button', { class: 'link-btn', onclick: () => window.trilho.openExternal('https://aistudio.google.com/apikey') }, 'Abrir AI Studio', icon('external', 'icon small'))),
        h('li', {}, 'Clique em "Create API key" e copie a chave.'),
        h('li', {}, 'Cole abaixo e salve. A chave fica criptografada neste computador e não aparece na interface.')),
      keyBox),
    h('section', { class: 'card-section' },
      h('h2', {}, 'Aparência'),
      themeSeg),
    h('section', { class: 'card-section' },
      h('h2', {}, 'Aprovação'),
      h('label', { class: 'label' }, 'Nota mínima para liberar a próxima aula (%)', thr)),
    h('section', { class: 'card-section' },
      h('h2', {}, 'Pomodoro padrão'),
      h('div', { class: 'grid3' }, pomo('focus', 'Foco (min)', 1, 120), pomo('pause', 'Pausa (min)', 1, 60), pomo('cycles', 'Ciclos', 1, 12))),
    h('section', { class: 'card-section', id: 'budget' },
      h('h2', {}, 'Uso dos materiais pela IA'),
      budgetSeg, budgetHint, useLine),
    h('section', { class: 'card-section' },
      h('h2', {}, 'Modelos do Gemini'),
      h('p', { class: 'muted' }, 'Um por linha, em ordem de preferência. Se um falhar por limite ou indisponibilidade, o próximo é usado.'),
      models('textModels', 'Texto', 'Trilha, explicações, perguntas, cartões e notas.'),
      models('searchModels', 'Busca de materiais', 'Precisam suportar a Busca Google.')),
    h('section', { class: 'card-section' },
      h('h2', {}, 'Cópias de segurança'),
      h('p', { class: 'muted' }, 'O Trilho guarda sozinho uma cópia por dia (as 7 mais recentes). Você também pode exportar uma cópia para outro lugar, como um pendrive.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: exportCopy }, 'Exportar cópia'),
        h('button', { class: 'btn', onclick: restoreCopy }, 'Restaurar cópia'))),
    h('section', { class: 'card-section', id: 'tray' },
      h('h2', {}, 'Lembrete e bandeja'),
      h('div', { class: 'check-line' }, check('reminderOn', 'Lembrar de revisar todo dia às'), time),
      h('p', { class: 'muted' }, 'O aviso só aparece se houver cartões para revisar, uma vez por dia.'),
      check('closeToTray', 'Ao fechar a janela, manter o Trilho perto do relógio (necessário para o lembrete)'),
      loginRow,
      h('button', { class: 'btn', type: 'button', onclick: async () => { await flush(); window.trilho.quitApp(); } }, 'Sair do Trilho')),
    h('section', { class: 'card-section', id: 'updates' },
      h('h2', {}, 'Atualização'),
      updBox),
    h('section', { class: 'card-section' },
      h('h2', {}, 'Quadros'),
      h('button', { class: 'btn', onclick: openNewBoard }, icon('plus'), 'Novo quadro'),
      h('button', { class: 'link-btn', onclick: () => go('home') }, 'Voltar ao início'))) };
}
