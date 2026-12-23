// Guarda a chave do Gemini criptografada com safeStorage (DPAPI no Windows).
// A chave nunca é enviada para a interface: ela só recebe se existe uma chave.
import fs from 'node:fs';
import { safeStorage } from 'electron';

export class KeyVault {
  constructor(file) {
    this.file = file;
  }

  get() {
    try {
      if (!fs.existsSync(this.file)) return null;
      return safeStorage.decryptString(fs.readFileSync(this.file));
    } catch {
      return null;
    }
  }

  status() {
    const key = this.get();
    return { hasKey: !!key, hint: key ? `…${key.slice(-4)}` : '', secure: safeStorage.isEncryptionAvailable() };
  }

  set(key) {
    const clean = String(key || '').trim();
    if (!clean) throw new Error('Cole uma chave antes de salvar.');
    if (!safeStorage.isEncryptionAvailable()) throw new Error('O Windows não liberou a criptografia para guardar a chave.');
    const enc = safeStorage.encryptString(clean);
    fs.writeFileSync(`${this.file}.tmp`, enc);
    fs.renameSync(`${this.file}.tmp`, this.file);
    return this.status();
  }

  clear() {
    if (fs.existsSync(this.file)) fs.unlinkSync(this.file);
    return this.status();
  }
}
