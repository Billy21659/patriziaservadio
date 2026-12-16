import { getCollection, type CollectionEntry } from 'astro:content';

export type Evento = CollectionEntry<'eventi'>;

/** Ultimo giorno dell'evento: dataFine, oppure l'ultimo incontro, oppure la data. */
export function fineEvento(e: Evento): Date {
  const date = [e.data.data, e.data.dataFine, ...e.data.incontri.map((i) => i.data)].filter(
    Boolean,
  ) as Date[];
  return new Date(Math.max(...date.map((d) => d.getTime())));
}

function oggi(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Prossimi eventi: dal più vicino al più lontano.
 * Eventi passati: dal più recente al più vecchio.
 * Un evento resta tra i "prossimi" fino al suo ultimo giorno compreso.
 * (Il sito viene ricompilato ogni notte, così gli eventi scivolano nell'archivio da soli.)
 */
export async function getEventi() {
  const tutti = (await getCollection('eventi')).filter((e) => !e.data.bozza);
  const limite = oggi().getTime();

  const prossimi = tutti
    .filter((e) => fineEvento(e).getTime() >= limite)
    .sort((a, b) => a.data.data.getTime() - b.data.data.getTime());

  const passati = tutti
    .filter((e) => fineEvento(e).getTime() < limite)
    .sort((a, b) => fineEvento(b).getTime() - fineEvento(a).getTime());

  return { prossimi, passati };
}

const fmt = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const fmtBreve = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long' });

export function formattaData(d: Date) {
  return fmt.format(d);
}
export function formattaDataBreve(d: Date) {
  return fmtBreve.format(d);
}

export function periodoEvento(e: Evento): string {
  const fine = fineEvento(e);
  if (fine.toDateString() === e.data.data.toDateString()) return formattaData(e.data.data);
  return `dal ${formattaDataBreve(e.data.data)} al ${formattaData(fine)}`;
}
