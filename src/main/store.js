// Armazenamento em JSON com gravação segura:
// grava em .tmp, guarda o arquivo atual como .bak e troca o .tmp pelo principal.
import fs from 'node:fs';
import path from 'node:path';

export class JsonStore {
  constructor(file, defaults) {
    this.file = file;
    this.defaults = defaults;
    this.queue = Promise.resolve();
  }

  load() {
    for (const f of [this.file, `${this.file}.bak`]) {
      try {
        if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
      } catch {
        // arquivo corrompido: tenta o backup
      }
    }
    return structuredClone(this.defaults);
  }

  // Grava em sequência para nunca intercalar duas escritas.
  save(data) {
    const text = JSON.stringify(data, null, 2);
    this.queue = this.queue.then(() => writeAtomic(this.file, text)).catch((err) => {
      console.error('Falha ao salvar dados:', err);
    });
    return this.queue;
  }
}

export function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.bak`);
  fs.renameSync(tmp, file);
}
