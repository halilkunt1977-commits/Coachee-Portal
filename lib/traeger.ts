import "server-only";
import { one, query } from "./db";

/*
 * Bildungsträger: eine Liste, die der Coach unter „Bildungsträger“ pflegt.
 * erfolgspfad, avocons und genialstart haben feste Sonderfunktionen (Mail-Abruf, Beratungsdokumentation)
 * und lassen sich daher umbenennen, aber nicht löschen.
 */
export type Traeger = {
  key: string; name: string; attendance: "mail" | "manuell"; contact_name: string; email: string; phone: string; address: string; note: string;
  builtin: boolean; sort: number;
};
export type TraegerOption = Pick<Traeger, "key" | "name" | "attendance">;

export const listTraeger = () => query<Traeger & { coachees: number }>(
  `SELECT t.*, (SELECT count(*)::int FROM coachees c WHERE c.traeger = t.key AND c.archived_at IS NULL) AS coachees
     FROM traeger t ORDER BY t.sort, lower(t.name)`,
);

export const traegerOptions = () => query<TraegerOption>("SELECT key, name, attendance FROM traeger ORDER BY sort, lower(name)");

export const getTraeger = (key: string | null) => (key ? one<Traeger>("SELECT * FROM traeger WHERE key = $1", [key]) : Promise.resolve(null));

/** Schlüssel aus dem Namen: klein, ohne Umlaute und Sonderzeichen, eindeutig */
export async function newTraegerKey(name: string) {
  const base = name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30) || "traeger";
  let key = base;
  for (let i = 2; await one("SELECT 1 FROM traeger WHERE key = $1", [key]); i++) key = `${base}-${i}`;
  return key;
}
