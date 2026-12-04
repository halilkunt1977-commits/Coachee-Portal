import "server-only";
import { TRAEGER_LABEL } from "./units";

/*
 * Anwesenheitsliste zum Verschicken an den Bildungsträger: alle Termine mit Datum, Uhrzeit, Dauer und UE,
 * dazu Summe, bewilligte UE und Rest. Ein heutiger Kalendertermin ohne Anwesenheit kommt mit hinein,
 * damit die Liste auch den Termin von heute enthält, bevor die Bestätigung des Trägers da ist.
 */
export type ListRow = { held_on: string; starts_at: string | null; ends_at: string | null; units: number; source: string; note: string };
type Meta = {
  name: string; coach: string; date: string; traeger: string | null; voucher: string | null; measure: string | null;
  start: string | null; end: string | null; total: number | null;
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[c] as string);
const deDate = (d: string | null) => (d ? new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }) : "");
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");
const ue = (n: number) => Number(n).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const minutes = (a: string | null, b: string | null) => {
  if (!a || !b) return null;
  const [ah, am] = a.split(":").map(Number);
  const [bh, bm] = b.split(":").map(Number);
  const m = bh * 60 + bm - (ah * 60 + am);
  return m > 0 ? m : null;
};

export function attendanceHtml(rows: ListRow[], meta: Meta, fontCss: string) {
  const sorted = [...rows].sort((a, b) => `${a.held_on} ${hhmm(a.starts_at)}`.localeCompare(`${b.held_on} ${hhmm(b.starts_at)}`));
  const sum = Math.round(sorted.reduce((s, r) => s + Number(r.units), 0) * 100) / 100;
  const rest = meta.total != null ? Math.round((meta.total - sum) * 100) / 100 : null;
  const body = sorted
    .map((r, i) => {
      const m = minutes(r.starts_at, r.ends_at);
      return `<tr><td class="n">${i + 1}</td><td class="d">${esc(deDate(r.held_on))}</td><td>${r.starts_at ? `${esc(hhmm(r.starts_at))}${r.ends_at ? ` – ${esc(hhmm(r.ends_at))}` : ""}` : "–"}</td><td class="r">${m != null ? `${m} Min.` : "–"}</td><td class="r"><b>${ue(r.units)}</b></td><td>${esc(r.note || "")}</td></tr>`;
    })
    .join("");
  const info = [
    ["Teilnehmer/in", meta.name],
    ["Gutschein- / Kunden-Nr.", meta.voucher],
    ["Maßnahme", meta.measure],
    ["Zeitraum", meta.start || meta.end ? `${deDate(meta.start) || "…"} – ${deDate(meta.end) || "…"}` : null],
    ["Bildungsträger", meta.traeger ? TRAEGER_LABEL[meta.traeger] ?? meta.traeger : null],
    ["Coach", meta.coach],
  ].filter(([, v]) => v);
  const footer = `${esc(meta.name).replace(/"/g, "")} · Anwesenheitsliste`;
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
${fontCss}
@page { size: A4; margin: 16mm 14mm 18mm; @bottom-right { content: "Seite " counter(page) " von " counter(pages); font: 8pt "Source Sans 3", sans-serif; color: #6b717a; } @bottom-left { content: "${footer}"; font: 8pt "Source Sans 3", sans-serif; color: #6b717a; } }
* { box-sizing: border-box; }
body { margin: 0; font-family: "Source Sans 3", Arial, sans-serif; font-size: 10pt; color: #1d2026; line-height: 1.35; }
h1 { font-family: "Source Serif 4", Georgia, serif; font-size: 18pt; color: #1f3a5f; margin: 0 0 1mm; font-weight: 600; }
.meta { color: #5b616b; margin: 0 0 5mm; }
.info { display: grid; grid-template-columns: 42mm 1fr; gap: 1mm 4mm; margin-bottom: 6mm; }
.info dt { color: #5b616b; } .info dd { margin: 0; font-weight: 600; }
.sum { display: flex; gap: 8mm; margin-bottom: 5mm; }
.sum div { border-left: 1mm solid #1f3a5f; padding-left: 3mm; }
.sum b { display: block; font-size: 14pt; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
th { text-align: left; font-size: 8.5pt; text-transform: uppercase; letter-spacing: .05em; color: #fff; background: #1f3a5f; padding: 2mm 2.5mm; }
td { padding: 2mm 2.5mm; border-bottom: .3mm solid #dfe3e8; vertical-align: top; }
tr { break-inside: avoid; }
tfoot td { font-weight: 700; border-top: .5mm solid #1f3a5f; border-bottom: none; }
.n { width: 9mm; color: #6b717a; } .d { width: 24mm; white-space: nowrap; } .r { text-align: right; white-space: nowrap; }
th.r { text-align: right; }
.sign { margin-top: 18mm; display: grid; grid-template-columns: 1fr 1fr; gap: 14mm; break-inside: avoid; }
.sign p { border-bottom: .3mm solid #9aa0a8; height: 10mm; margin: 0; }
.sign span { font-size: 8pt; color: #6b717a; }
.empty { padding: 8mm; text-align: center; color: #6b717a; border: .3mm dashed #c5cbd3; }
</style></head><body>
<h1>Anwesenheitsliste</h1>
<p class="meta">Stand ${esc(meta.date)} · 1 UE = 45 Minuten</p>
<dl class="info">${info.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>
<div class="sum"><div><b>${sorted.length}</b>Termine</div><div><b>${ue(sum)}</b>UE genutzt</div>${meta.total != null ? `<div><b>${ue(meta.total)}</b>UE bewilligt</div><div><b>${ue(rest!)}</b>UE Rest</div>` : ""}</div>
${sorted.length ? `<table><thead><tr><th>Nr.</th><th>Datum</th><th>Uhrzeit</th><th class="r">Dauer</th><th class="r">UE</th><th>Bemerkung</th></tr></thead><tbody>${body}</tbody><tfoot><tr><td></td><td colspan="3">Summe</td><td class="r">${ue(sum)}</td><td></td></tr></tfoot></table>` : `<p class="empty">Noch keine Termine eingetragen.</p>`}
<div class="sign"><div><p></p><span>Ort, Datum</span></div><div><p></p><span>Unterschrift Coach</span></div></div>
</body></html>`;
}
