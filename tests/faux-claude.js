// Faux claude.exe pour les tests : ignore les options reçues, répond selon l'environnement.
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const SID = '11111111-2222-3333-4444-555555555555';
const env = process.env;
const ecrire = (o) => process.stdout.write(JSON.stringify(o) + '\n');
if (env.FAUX_ARGS) writeFileSync(env.FAUX_ARGS, JSON.stringify(process.argv.slice(2)), 'utf8');
const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', (ligne) => {
  if (!ligne.trim()) return;
  if (env.FAUX_SILENCE) return;
  if (env.FAUX_SORTIE) {
    if (env.FAUX_STDERR) process.stderr.write(env.FAUX_STDERR);
    process.exit(Number(env.FAUX_SORTIE));
  }
  if (env.FAUX_FIXTURE) {
    process.stdout.write(readFileSync(env.FAUX_FIXTURE, 'utf8').replace(/\r?\n/g, '\r\n'));
    return;
  }
  let texte = '';
  try {
    const blocs = JSON.parse(ligne).message.content;
    texte = blocs.map((b) => b.text ?? '').join('');
  } catch { /* ignoré */ }
  ecrire({ type: 'system', subtype: 'init', session_id: SID });
  const assistant = JSON.stringify({
    type: 'assistant', session_id: SID,
    message: { role: 'assistant', content: [{ type: 'text', text: texte }] },
  }) + '\n';
  const resultat = () => ecrire({ type: 'result', subtype: 'success', is_error: false, result: texte, session_id: SID });
  if (env.FAUX_COUPER) {
    const milieu = Math.floor(assistant.length / 2);
    process.stdout.write(assistant.slice(0, milieu));
    setTimeout(() => {
      process.stdout.write(assistant.slice(milieu));
      resultat();
    }, 50);
  } else {
    process.stdout.write(assistant);
    resultat();
  }
});
rl.on('close', () => process.exit(0));
