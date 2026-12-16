#!/usr/bin/env node
/**
 * Controlla e ripara le immagini dei contenuti importati da WordPress.
 *
 *   node scripts/ripara-immagini.mjs          # solo controllo, non modifica nulla
 *   node scripts/ripara-immagini.mjs --fix    # ripara
 *
 * Per ogni src/content/<collection>/<cartella>/index.md:
 *  1. rinomina le cartelle con caratteri strani (%xx, accenti, emoji) in slug semplici
 *  2. rinomina le immagini con nomi problematici (spazi, %xx, maiuscole, accenti)
 *     e aggiorna i riferimenti nel testo
 *  3. per ogni immagine citata (copertina, immagine, galleria, ![](...) nel testo)
 *     che non esiste: prova a ritrovarla con un nome simile, altrimenti
 *     toglie il riferimento e lo segnala
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const FIX = process.argv.includes('--fix');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CONTENT = path.join(ROOT, 'src/content');
const COLLECTIONS = ['riflessioni', 'eventi', 'pagine'];
const IMG_EXT = /\.(jpe?g|png|webp|gif|avif|svg)$/i;

let problemi = 0;
let riparati = 0;
const log = (...a) => console.log(...a);

function slugify(s) {
  let t = s;
  try {
    t = decodeURIComponent(s);
  } catch {}
  t = t
    .normalize('NFKD') // trasforma anche le lettere "matematiche" in grassetto
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return t || 'senza-titolo';
}

function nomeFileSicuro(nome) {
  const ext = path.extname(nome).toLowerCase();
  return slugify(path.basename(nome, path.extname(nome))) + ext;
}

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function cartelle(collection) {
  const base = path.join(CONTENT, collection);
  if (!(await exists(base))) return [];
  const out = [];
  for (const d of await fs.readdir(base, { withFileTypes: true })) {
    if (d.isDirectory() && (await exists(path.join(base, d.name, 'index.md')))) out.push(d.name);
  }
  return out;
}

async function riparaCartella(collection, nome) {
  const base = path.join(CONTENT, collection);
  let dirName = nome;

  // 1. nome cartella
  const sicuro = slugify(nome);
  if (sicuro !== nome) {
    let finale = sicuro;
    for (let i = 2; (await exists(path.join(base, finale))) && finale !== nome; i++) finale = `${sicuro}-${i}`;
    problemi++;
    log(`  cartella "${nome}" → "${finale}"`);
    if (FIX) {
      await fs.rename(path.join(base, nome), path.join(base, finale));
      dirName = finale;
      riparati++;
    }
  }

  const dir = path.join(base, dirName);
  const file = path.join(dir, 'index.md');
  let md = await fs.readFile(file, 'utf8');
  const originale = md;

  // 2. nomi dei file immagine
  const files = (await fs.readdir(dir)).filter((f) => IMG_EXT.test(f));
  const presenti = new Set();
  for (const f of files) {
    const ok = nomeFileSicuro(f);
    if (ok !== f) {
      let finale = ok;
      for (let i = 2; files.includes(finale) || presenti.has(finale); i++)
        finale = ok.replace(/(\.\w+)$/, `-${i}$1`);
      problemi++;
      log(`  ${collection}/${dirName}: immagine "${f}" → "${finale}"`);
      if (FIX) {
        await fs.rename(path.join(dir, f), path.join(dir, finale));
        riparati++;
      }
      // aggiorna i riferimenti, anche nelle forme codificate
      const varianti = new Set([f, encodeURI(f), encodeURIComponent(f), f.replace(/ /g, '%20')]);
      for (const v of varianti) md = md.split(v).join(finale);
      presenti.add(finale);
    } else presenti.add(f);
  }

  // 3. riferimenti a immagini mancanti
  const trova = (ref) => {
    if (presenti.has(ref)) return ref;
    const s = nomeFileSicuro(ref);
    if (presenti.has(s)) return s;
    // stessa immagine senza suffisso -300x200
    const senzaDim = s.replace(/-\d+x\d+(?=\.\w+$)/, '');
    if (presenti.has(senzaDim)) return senzaDim;
    return null;
  };
  const locale = (ref) => !/^(https?:|\/|data:)/.test(ref) && IMG_EXT.test(ref.split('?')[0]);

  // frontmatter: copertina / immagine / foto e voci di galleria
  md = md.replace(/^(---\n)([\s\S]*?)(\n---)/, (_, a, fm, c) => {
    const righe = fm.split('\n').flatMap((riga) => {
      const m = riga.match(/^(\s*(?:-\s+|(?:copertina|immagine|foto):\s*))"?([^"]+?)"?\s*$/);
      if (!m || !locale(m[2])) return [riga];
      const trovato = trova(m[2]);
      if (trovato === m[2]) return [riga];
      problemi++;
      if (trovato) {
        log(`  ${collection}/${dirName}: "${m[2]}" → "${trovato}"`);
        return [`${m[1]}${JSON.stringify(trovato)}`];
      }
      log(`  ${collection}/${dirName}: MANCA "${m[2]}" (riferimento tolto)`);
      return [];
    });
    return a + righe.join('\n') + c;
  });

  // corpo: ![alt](file) e ![alt](file "titolo")
  md = md.replace(/!\[([^\]]*)\]\(<?([^)\s>]+)>?(\s+"[^"]*")?\)/g, (tutto, alt, ref) => {
    if (!locale(ref)) return tutto;
    const trovato = trova(ref);
    if (trovato === ref) return tutto;
    problemi++;
    if (trovato) {
      log(`  ${collection}/${dirName}: "${ref}" → "${trovato}"`);
      return `![${alt}](${trovato})`;
    }
    log(`  ${collection}/${dirName}: MANCA "${ref}" (immagine tolta dal testo)`);
    return '';
  });
  // link a immagini dentro [![...](x)](y) rimasti vuoti
  md = md.replace(/(?<!!)\[\]\([^)]*\)/g, '');

  if (FIX && md !== originale) await fs.writeFile(file, md);
}

log(FIX ? 'Riparazione immagini…' : 'Controllo immagini (nessuna modifica, usa --fix per riparare)…');
for (const c of COLLECTIONS) {
  for (const nome of await cartelle(c)) await riparaCartella(c, nome);
}
log(
  problemi === 0
    ? '\nNessun problema trovato.'
    : FIX
      ? `\n${problemi} problemi trovati e sistemati. Ora prova: npm run build`
      : `\n${problemi} problemi trovati. Rilancia con --fix per ripararli.`,
);
