import "server-only";
import { AiError, jsonResponse, pseudonymize, readScan } from "../ai";
import { normalizeCv, type CvData } from "./types";

export const CV_UPLOAD_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const IMAGE_MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const tidy = (t: string) => t.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

/**
 * Text aus PDF, Word (docx), Textdatei oder Foto holen. Hat eine PDF keine Textebene (eingescannt) oder ist es ein Foto,
 * schreibt die KI den Text ab, damit auch solche Lebensläufe übernommen werden.
 */
export async function extractCvText(file: File, usage: { coacheeId: string; userId: string }) {
  const byName = file.name.match(/\.(pdf|docx|txt|jpe?g|png|webp)$/i)?.[1].toLowerCase().replace("jpeg", "jpg");
  const kind = CV_UPLOAD_TYPES[file.type] ?? byName ?? null;
  if (!kind) throw new AiError("Bitte eine PDF-, Word- (docx) oder Textdatei oder ein Foto (JPG, PNG) hochladen.");
  const buf = Buffer.from(await file.arrayBuffer());
  let text = "";
  if (kind === "pdf") {
    try {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      text = (await extractText(pdf, { mergePages: true })).text;
    } catch (e) {
      if (/password/i.test(String(e))) throw new AiError("Die PDF ist mit einem Passwort geschützt. Bitte ohne Schutz speichern und erneut hochladen.");
      text = "";
    }
  } else if (kind === "docx") {
    const mammoth = await import("mammoth");
    text = (await mammoth.extractRawText({ buffer: buf })).value;
  } else if (kind === "txt") {
    text = buf.toString("utf8");
  }
  text = tidy(text);
  // Eingescannte PDF (kaum Text) oder Foto: abschreiben lassen
  if (text.length < 80 && (kind === "pdf" || IMAGE_MIME[kind])) {
    const scanned = tidy(await readScan(buf, kind === "pdf" ? "application/pdf" : IMAGE_MIME[kind], file.name || `Lebenslauf.${kind}`, { ...usage, purpose: "lebenslauf_scan" }));
    if (scanned.length > text.length) text = scanned;
  }
  if (text.length < 80) throw new AiError("In der Datei steht kaum lesbarer Text, auch nicht im eingescannten Bild. Bitte eine schärfere Fassung, eine Word-Datei oder ein Foto hochladen.");
  return { text: text.slice(0, 30_000), buffer: buf };
}

const str = { type: "string" };
const obj = (properties: Record<string, unknown>) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
const CV_SCHEMA = obj({
  personal: obj({ headline: str, street: str, zip: str, city: str, birthDate: str, birthPlace: str, nationality: str, license: str, web: str }),
  summary: str,
  experience: { type: "array", items: obj({ title: str, company: str, location: str, start: str, end: str, current: { type: "boolean" }, bullets: str }) },
  education: { type: "array", items: obj({ degree: str, school: str, location: str, start: str, end: str, detail: str }) },
  skills: { type: "array", items: obj({ name: str, level: { type: "integer" } }) },
  languages: { type: "array", items: obj({ name: str, level: str }) },
  certificates: { type: "array", items: obj({ name: str, institution: str, year: str }) },
  interests: str,
  language: { type: "string", enum: ["de", "tr", "andere"] },
});

const INSTRUCTIONS = `Du liest einen bestehenden Lebenslauf aus und überträgst ihn vollständig in die vorgegebene Struktur.
Regeln:
- Nichts erfinden, nichts weglassen. Wo etwas fehlt, leerer Text.
- Datumsangaben als "JJJJ-MM". Ist nur ein Jahr bekannt, nimm "JJJJ-01". Läuft eine Stelle noch, current = true und end leer.
- Neueste Stationen zuerst.
- bullets: die Aufgaben und Erfolge einer Stelle, je Zeile eine, ohne Aufzählungszeichen, in knappem Lebenslauf-Deutsch.
- skills: Fach-, Methoden- und Softwarekenntnisse als kurze Begriffe. level 1 bis 5, wenn der Text es hergibt (Grundkenntnisse 2, gut 3, sehr gut 4, Experte 5), sonst 0.
- languages: level wie "Muttersprache", "C1", "Gute Kenntnisse".
- birthDate als "TT.MM.JJJJ". Postleitzahl in zip, Ort ohne Postleitzahl in city.
- certificates: name ist die Bezeichnung, institution der Anbieter, year das Jahr.
- headline: Berufsbezeichnung oder Wunschposition, falls erkennbar.
- summary: das Kurzprofil, falls vorhanden, sonst leer.
- Platzhalter wie [Name], [E-Mail] oder [Telefon] nicht übernehmen.
- language: "tr", wenn der Lebenslauf überwiegend auf Türkisch geschrieben ist, "de" bei Deutsch, sonst "andere".`;

const KEEP_TURKISH = `
- Ist der Lebenslauf auf Türkisch, bleibt alles Türkisch: nichts übersetzen, Aufgaben in knappem Lebenslauf-Türkisch, Sprachniveaus wie "Ana dil" oder "İyi derecede".
- Text in einer anderen Sprache ins Deutsche übertragen.`;
const ALL_GERMAN = `
- Text in fremder Sprache, auch Türkisch, ins Deutsche übertragen.`;

const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const PHONE = /(?:\+\d{1,3}[\s-]?(?:\(0\))?\s?|\b0)\d{2,5}[\s/.-]?\d[\d\s/-]{3,}\d/g;

/**
 * Alten Lebenslauf in Felder übertragen. Name, E-Mail und Telefon werden vorher entfernt und lokal ergänzt.
 * Ein türkischer Lebenslauf bleibt Türkisch, außer bei keepTurkish = false (dann wird alles Deutsch).
 */
export async function parseCvText(text: string, ctx: { coacheeId: string; userId: string; firstName: string; lastName: string; email: string; phone: string; purpose?: string; keepTurkish?: boolean }): Promise<CvData> {
  const email = text.match(EMAIL)?.[0] ?? "";
  const phone = text.match(PHONE)?.[0]?.trim() ?? "";
  const clean = pseudonymize(text.replace(EMAIL, "[E-Mail]").replace(PHONE, "[Telefon]"), [ctx.firstName, ctx.lastName]);
  const result = await jsonResponse<Record<string, unknown>>({
    coacheeId: ctx.coacheeId,
    userId: ctx.userId,
    purpose: ctx.purpose ?? "cv_import",
    instructions: INSTRUCTIONS + (ctx.keepTurkish === false ? ALL_GERMAN : KEEP_TURKISH),
    input: clean,
    schemaName: "lebenslauf",
    schema: CV_SCHEMA,
    maxTokens: 9000,
  });
  const cv = normalizeCv({ ...result, language: result.language === "tr" && ctx.keepTurkish !== false ? "tr" : "de" });
  cv.personal.firstName = ctx.firstName;
  cv.personal.lastName = ctx.lastName;
  cv.personal.email = ctx.email || email;
  cv.personal.phone = ctx.phone || phone;
  return cv;
}
