#!/usr/bin/env node
/**
 * Importa i contenuti dal vecchio sito WordPress tramite REST API pubblica.
 *
 *   npm run import-wp                      # usa https://www.patriziaservadio.it
 *   npm run import-wp -- --site=https://... --force
 *
 * Cosa fa:
 *  - articoli (Riflessioni)  → src/content/riflessioni/<slug>/index.md + immagini
 *  - pagine fisse note       → src/content/pagine/<slug>/index.md + immagini
 *  - "Dicono di me" ed "Eventi" → import/  (da dividere a mano in schede singole)
 *  - altre pagine            → import/altre-pagine/  (da controllare)
 *
 * Non sovrascrive file esistenti, a meno di --force.
 * Le pagine fatte con Elementor producono HTML "sporco": il testo va sempre riletto.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import TurndownService from 'turndown';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  }),
);
const SITE = (args.site || 'https://www.patriziaservadio.it').replace(/\/$/, '');
const FORCE = Boolean(args.force);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

// slug WordPress → slug nuovo sito
const PAGINE_FISSE = {
  'chi-sono': 'chi-sono',
  counseling: 'counseling',
  'consulenze-aziendali': 'consulenze-aziendali',
  mindfulness: 'mindfulness',
  contatti: 'contatti',
  'privacy-policy': 'privacy-policy',
};
const DA_DIVIDERE = { 'dicono-di-me': 'dicono-di-me', '20-2': 'eventi' };
const SALTA = new Set(['patrizia-servadio', 'riflessioni']); // home e pagina articoli

const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', emDelimiter: '*' });
td.remove(['script', 'style', 'noscript', 'iframe', 'form', 'button']);
// rimuove i blocchi di condivisione/like di Jetpack
td.addRule('jetpack', {
  filter: (n) =>
    n.nodeName === 'DIV' &&
    /sharedaddy|jp-relatedposts|jetpack-likes/.test(n.getAttribute?.('class') || ''),
  replacement: () => '',
});

async function getAll(tipo) {
  const out = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${SITE}/wp-json/wp/v2/${tipo}?per_page=100&page=${page}&_embed=1`);
    if (res.status === 400) break; // pagina oltre l'ultima
    if (!res.ok) throw new Error(`${tipo}: HTTP ${res.status}`);
    const items = await res.json();
    out.push(...items);
    const tot = Number(res.headers.get('x-wp-totalpages') || 1);
    if (page >= tot) break;
  }
  return out;
}

const decode = (s = '') =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&hellip;/g, '…')
    .replace(/&rsquo;|&lsquo;/g, "'")
    .replace(/&rdquo;|&ldquo;/g, '"')
    .trim();

const yamlStr = (s) => JSON.stringify(s ?? '');

/** Slug sicuro per cartelle e file: niente %xx, accenti, emoji o spazi. */
function slugify(s) {
  let t = s;
  try {
    t = decodeURIComponent(s);
  } catch {}
  t = t
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
  return t || 'senza-titolo';
}
const nomeFileSicuro = (n) => slugify(path.basename(n, path.extname(n))) + path.extname(n).toLowerCase();

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

/** Scarica un'immagine nella cartella `dir`, restituisce il nome file. */
async function scarica(url, dir) {
  // preferisce l'originale rispetto alle miniature tipo -300x200.jpg
  const originale = url.replace(/-\d+x\d+(?=\.\w+$)/, '');
  for (const u of [originale, url]) {
    try {
      const res = await fetch(u);
      if (!res.ok) continue;
      const nome = nomeFileSicuro(path.basename(new URL(u).pathname));
      if (!/^image\//.test(res.headers.get('content-type') || '')) continue;
      await fs.writeFile(path.join(dir, nome), Buffer.from(await res.arrayBuffer()));
      return nome;
    } catch {}
  }
  console.warn('   ! immagine non scaricata:', url);
  return null;
}

/** Converte l'HTML in Markdown e porta in locale le immagini del sito. */
async function convertiCorpo(html, dir) {
  let md = td.turndown(html || '');
  const immagini = [...md.matchAll(/!\[[^\]]*\]\((\S+?)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]);
  for (const src of new Set(immagini)) {
    if (!src.includes(new URL(SITE).hostname.replace(/^www\./, ''))) continue;
    const nome = await scarica(src, dir);
    if (nome) md = md.split(src).join(nome);
    else md = md.replace(new RegExp(`!\\[[^\\]]*\\]\\(${src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^)]*\\)`, 'g'), '');
  }
  return md.replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function immagineInEvidenza(item) {
  return item._embedded?.['wp:featuredmedia']?.[0]?.source_url;
}

async function scrivi(dir, frontmatter, corpo) {
  const file = path.join(dir, 'index.md');
  if ((await exists(file)) && !FORCE) {
    console.log('   = esiste già, salto:', path.relative(ROOT, file));
    return false;
  }
  await fs.mkdir(dir, { recursive: true });
  const fm = Object.entries(frontmatter)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? yamlStr(v) : v}`)
    .join('\n');
  await fs.writeFile(file, `---\n${fm}\n---\n\n${corpo}`);
  console.log('   + scritto', path.relative(ROOT, file));
  return true;
}

async function importaArticoli() {
  console.log('\n▸ Riflessioni (articoli)');
  const posts = await getAll('posts');
  for (const p of posts) {
    if (p.status !== 'publish') continue;
    const dir = path.join(ROOT, 'src/content/riflessioni', slugify(p.slug));
    if ((await exists(path.join(dir, 'index.md'))) && !FORCE) {
      console.log('   = esiste già, salto:', p.slug);
      continue;
    }
    await fs.mkdir(dir, { recursive: true });
    const corpo = await convertiCorpo(p.content.rendered, dir);
    const cop = immagineInEvidenza(p);
    const copertina = cop ? await scarica(cop, dir) : undefined;
    await scrivi(
      dir,
      {
        titolo: decode(p.title.rendered),
        data: p.date.slice(0, 10),
        estratto: decode(p.excerpt.rendered).replace(/\s*\[…\]$/, '').slice(0, 220),
        copertina,
      },
      corpo,
    );
  }
}

async function importaPagine() {
  console.log('\n▸ Pagine');
  const pagine = await getAll('pages');
  for (const p of pagine) {
    if (p.status !== 'publish' || SALTA.has(p.slug)) continue;
    let dir;
    if (PAGINE_FISSE[p.slug]) dir = path.join(ROOT, 'src/content/pagine', PAGINE_FISSE[p.slug]);
    else if (DA_DIVIDERE[p.slug]) dir = path.join(ROOT, 'import', DA_DIVIDERE[p.slug]);
    else dir = path.join(ROOT, 'import/altre-pagine', slugify(p.slug));

    const file = path.join(dir, 'index.md');
    // le pagine fisse di esempio vanno sostituite
    const segnaposto =
      (await exists(file)) && (await fs.readFile(file, 'utf8')).includes('da importare da WordPress');
    if ((await exists(file)) && !FORCE && !segnaposto) {
      console.log('   = esiste già, salto:', p.slug);
      continue;
    }
    await fs.mkdir(dir, { recursive: true });
    const corpo = await convertiCorpo(p.content.rendered, dir);
    const imm = immagineInEvidenza(p);
    const immagine = imm ? await scarica(imm, dir) : undefined;
    if (segnaposto) await fs.rm(file); // sostituisce il testo segnaposto
    await scrivi(dir, { titolo: decode(p.title.rendered), immagine }, corpo);
  }
}

console.log(`Import da ${SITE}`);
await importaArticoli();
await importaPagine();
console.log(`
Fatto. Da controllare a mano:
 - import/dicono-di-me  → dividere in schede in src/content/testimonianze/
 - import/eventi        → creare gli eventi in src/content/eventi/ (o dal pannello)
 - import/altre-pagine  → decidere se servono
 - rileggere i testi delle pagine fatte con Elementor
`);
