# patriziaservadio.it

Sito di Patrizia Servadio in **Astro**, con pannello di gestione **Sveltia CMS** su `/admin`.

## Struttura

```
src/
  content/
    eventi/<slug>/index.md        ← un evento per cartella, con le sue foto
    riflessioni/<slug>/index.md   ← articoli del blog
    testimonianze/*.md            ← "Dicono di me"
    pagine/<slug>/index.md        ← Chi sono, Counseling, Consulenze, Mindfulness, Contatti, Privacy
    home/home.json                ← testi e foto della home
  data/sito.json                  ← contatti, orari, social
  lib/eventi.ts                   ← logica di ordinamento degli eventi
public/admin/                     ← pannello Sveltia CMS (index.html + config.yml)
scripts/import-wp.mjs             ← migrazione da WordPress
```

### Ordine degli eventi

L'ordine lo calcola `src/lib/eventi.ts`, non l'ordine di inserimento:

- **Prossimi eventi**: dal più vicino al più lontano. Un evento resta tra i "prossimi" fino al suo ultimo giorno (`dataFine` o ultimo incontro).
- **Eventi passati**: dal più recente al più vecchio, in un archivio sotto.

Il workflow `.github/workflows/rebuild-notturno.yml` ricompila il sito ogni notte, così gli eventi conclusi passano nell'archivio da soli.

Le foto caricate dal pannello vengono salvate nella cartella dell'evento o dell'articolo. Astro le converte in WebP e le ridimensiona in fase di build, quindi le foto pesanti del telefono non rallentano il sito.

## Sviluppo

```bash
npm install
npm run dev        # http://localhost:4321
npm run build
```

## Migrazione da WordPress

```bash
npm run import-wp
```

Lo script legge la REST API pubblica di WordPress e:

- importa gli articoli in `src/content/riflessioni/` con copertina e immagini;
- sostituisce i testi segnaposto delle pagine fisse;
- mette "Dicono di me" ed "Eventi" in `import/`, da dividere a mano in schede singole;
- mette le altre pagine in `import/altre-pagine/` (es. il doppione "MINDFULNESS").

Le pagine fatte con Elementor (Home, Counseling, Eventi) vanno rilette dopo l'import. Alla fine si cancellano gli articoli e gli eventi `ESEMPIO` e la cartella `import/`.

## Messa online (Cloudflare Pages)

1. Creare il repo su GitHub e fare il push.
2. Cloudflare → Workers & Pages → **Create → Pages → Connect to Git**, scegliere il repo.
   Framework preset: **Astro**. Build command: `npm run build`. Output: `dist`.
3. Collegare il dominio `www.patriziaservadio.it` (e il redirect da `patriziaservadio.it`).
4. In **Settings → Builds → Deploy hooks** creare un hook e salvarne l'URL nel repo GitHub come secret `CF_DEPLOY_HOOK` (Settings → Secrets and variables → Actions). Serve per il rebuild notturno.

A ogni salvataggio dal pannello parte un commit su GitHub, e Cloudflare ricompila il sito in circa un minuto.

> In alternativa, per restare su Serverplan: una GitHub Action che esegue `npm run build` e carica `dist/` via FTP. Funziona, ma è un passaggio in più da mantenere.

## Accesso al pannello (Sveltia CMS)

In `public/admin/config.yml` vanno impostati `backend.repo` e `backend.base_url`.

**Login con GitHub (consigliato per la cliente)**

1. Creare un account GitHub per Patrizia e darle accesso in scrittura al repo.
2. Pubblicare il worker [sveltia-cms-auth](https://github.com/sveltia/sveltia-cms-auth) su Cloudflare Workers (bottone "Deploy" nel README, gratuito) e configurarlo con l'app GitHub come indicato lì.
3. Mettere l'URL del worker in `base_url`.

Patrizia apre `https://www.patriziaservadio.it/admin/` e clicca "Accedi con GitHub".

**Accesso rapido per lo sviluppatore**: dalla schermata di login, "Sign In with Token" con un personal access token GitHub (permesso *Contents: read and write* sul repo).

**Test in locale**: con `npm run dev`, aprire `http://localhost:4321/admin/` in Chrome/Edge e scegliere "Work with Local Repository", selezionando la cartella del progetto.

## Da fare prima del lancio

- [ ] `npm run import-wp` e revisione dei testi
- [ ] Testimonianze divise in schede
- [ ] Foto vere: ritratto in home, copertine
- [ ] Link social in "Home e contatti → Contatti e social"
- [ ] Verificare la privacy policy (niente più cookie di Jetpack/Elementor)
- [ ] Redirect dei vecchi URL degli articoli, se cambiano (`astro.config.mjs → redirects`)
