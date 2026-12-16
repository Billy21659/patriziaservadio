import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * EVENTI
 * Ogni evento è un file .md in src/content/eventi.
 * L'ordine sul sito NON dipende dall'ordine di inserimento:
 * lo calcola src/lib/eventi.ts in base alle date.
 */
const eventi = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/eventi' }),
  schema: ({ image }) =>
    z.object({
      titolo: z.string(),
      sottotitolo: z.string().optional(),
      // data del primo (o unico) incontro
      data: z.coerce.date(),
      // per corsi su più date: ultima data (serve per capire quando è "passato")
      dataFine: z.coerce.date().optional(),
      orario: z.string().optional(),
      luogo: z.string().optional(),
      online: z.boolean().default(false),
      // calendario dei singoli incontri (facoltativo)
      incontri: z
        .array(z.object({ data: z.coerce.date(), titolo: z.string().optional() }))
        .default([]),
      prezzo: z.string().optional(),
      linkIscrizione: z.string().optional(),
      copertina: image().optional(),
      galleria: z.array(image()).default([]),
      inEvidenza: z.boolean().default(false),
      bozza: z.boolean().default(false),
    }),
});

const riflessioni = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/riflessioni' }),
  schema: ({ image }) =>
    z.object({
      titolo: z.string(),
      data: z.coerce.date(),
      estratto: z.string().optional(),
      copertina: image().optional(),
      bozza: z.boolean().default(false),
    }),
});

const testimonianze = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/testimonianze' }),
  schema: z.object({
    nome: z.string(),
    ruolo: z.string().optional(),
    data: z.coerce.date().optional(),
    ordine: z.number().default(100),
  }),
});

/** Pagine fisse: Chi sono, Counseling, Consulenze aziendali, Mindfulness, Contatti, Privacy */
const pagine = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pagine' }),
  schema: ({ image }) =>
    z.object({
      titolo: z.string(),
      sottotitolo: z.string().optional(),
      descrizione: z.string().optional(),
      immagine: image().optional(),
      ordineMenu: z.number().optional(),
    }),
});

/** Home page: un unico file JSON modificabile dal CMS */
const home = defineCollection({
  loader: glob({ pattern: 'home.json', base: './src/content/home' }),
  schema: ({ image }) =>
    z.object({
      titolo: z.string(),
      sottotitolo: z.string().optional(),
      foto: image().optional(),
      intro: z.string().optional(),
      servizi: z
        .array(z.object({ titolo: z.string(), testo: z.string(), link: z.string().optional() }))
        .default([]),
    }),
});

export const collections = { eventi, riflessioni, testimonianze, pagine, home };
