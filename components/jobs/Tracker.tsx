"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { addApplication, deleteApplication, updateApplication } from "@/app/actions/stellen";
import { ShareButton } from "../teilen/ShareButton";
import { useT } from "../i18n/LangProvider";
import { APPLIED, CHANNELS, SALUTATIONS, STATUSES, STATUS_TONE, channelLabel, jobUrl, publicRefnr, statusLabel, today, type Application, type Status } from "@/lib/jobs/shared";

/** prepHref: Adresse der Gesprächsvorbereitung, „{id}“ steht für die Bewerbung. prepAll: jede gespeicherte zeigen (Coach oder Freigabe), sonst nur geschickte */
type Props = { coacheeId: string; coach: boolean; firstName: string; initial: Application[]; searchHref: string; exportHref: { pdf: string; excel: string }; focus?: string | null; prepHref?: string | null; prepAll?: boolean; prepSelf?: boolean; trainHref?: string | null };

const ACTIVE: Status[] = ["vorschlag", "gemerkt", "beworben", "gespraech"];
type Filter = "aktiv" | "alle" | Status;
type SortKey = "stand" | "neu" | "faellig" | "firma";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "stand", label: "Nach Stand" },
  { key: "neu", label: "Neueste zuerst" },
  { key: "faellig", label: "Fällig zuerst" },
  { key: "firma", label: "Firma A–Z" },
];
const SORT_STORE = "bewerbungen-sortierung";
// Reihenfolge der Stände: was jetzt zu tun ist, oben
const RANK: Record<Status, number> = { vorschlag: 0, gespraech: 1, beworben: 2, gemerkt: 3, zusage: 4, absage: 5, verworfen: 6 };
/** Datum, an dem die Stelle dazukam bzw. die Bewerbung rausging. Bewusst nicht „zuletzt geändert“, sonst springt eine Stelle bei jeder Bearbeitung. */
const since = (a: Application) => a.applied_on ?? String(a.created_at).slice(0, 10);
const newestFirst = (a: Application, b: Application) => since(b).localeCompare(since(a)) || String(b.created_at).localeCompare(String(a.created_at));
const COMPARE: Record<SortKey, (a: Application, b: Application) => number> = {
  stand: (a, b) => RANK[a.status] - RANK[b.status] || newestFirst(a, b),
  neu: newestFirst,
  faellig: (a, b) => (a.next_on ?? "9999").localeCompare(b.next_on ?? "9999") || RANK[a.status] - RANK[b.status] || newestFirst(a, b),
  firma: (a, b) => (a.employer || a.title).localeCompare(b.employer || b.title, "de", { sensitivity: "base" }) || newestFirst(a, b),
};
const inFilter = (a: Application, f: Filter) => (f === "alle" ? true : f === "aktiv" ? ACTIVE.includes(a.status) : a.status === f);
/** Reihenfolge der angezeigten Stellen (Ids) für Auswahl und Sortierung */
const arrange = (apps: Application[], f: Filter, s: SortKey) => apps.filter((a) => inFilter(a, f)).sort(COMPARE[s]).map((a) => a.id);

/** Suche über Stelle, Firma, Ort, Ansprechperson und Notizen; jedes Wort muss vorkommen */
const matches = (a: Application, words: string[]) => {
  const hay = [a.title, a.employer, a.location, a.contact, a.zip, a.note, a.next_note, publicRefnr(a.refnr) ?? ""].join(" ").toLocaleLowerCase("de");
  return words.every((w) => hay.includes(w));
};

const fmt = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");

export function Tracker(p: Props) {
  const t = useT();
  const [apps, setApps] = useState(p.initial);
  // Aus dem Posteingang kommend: diese Stelle aufgeklappt zeigen, auch wenn sie nicht mehr „laufend“ ist
  const [filter, setFilterState] = useState<Filter>(() => {
    const f = p.focus ? p.initial.find((a) => a.id === p.focus) : null;
    return f && !ACTIVE.includes(f.status) ? "alle" : "aktiv";
  });
  const [sort, setSortState] = useState<SortKey>("stand");
  // Die Reihenfolge wird nur beim Öffnen, beim Wechsel von Auswahl oder Sortierung und auf Knopfdruck neu gebildet.
  // Wer eine Stelle bearbeitet (Stand, Datum, Notiz), behält sie an ihrem Platz.
  const [order, setOrder] = useState<string[]>(() => arrange(p.initial, filter, "stand"));
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(SORT_STORE);
    } catch {}
    if (!saved || saved === "stand" || !SORTS.some((s) => s.key === saved)) return;
    const timer = window.setTimeout(() => {
      setSortState(saved as SortKey);
      setOrder(arrange(p.initial, filter, saved as SortKey));
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setFilter = (f: Filter) => {
    setFilterState(f);
    setOrder(arrange(apps, f, sort));
  };
  const setSort = (s: SortKey) => {
    setSortState(s);
    setOrder(arrange(apps, filter, s));
    try {
      localStorage.setItem(SORT_STORE, s);
    } catch {}
  };
  const [open, setOpen] = useState<string | null>(p.focus ?? null);
  useEffect(() => {
    if (p.focus) document.getElementById(`stelle-${p.focus}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [p.focus]);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const words = q.toLocaleLowerCase("de").split(/\s+/).filter(Boolean);
  const [error, setError] = useState<string | null>(null);
  const now = today();

  const counts = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s.key, apps.filter((a) => a.status === s.key).length])) as Record<Status, number>, [apps]);
  const applied = apps.filter((a) => APPLIED.includes(a.status)).length;
  const due = apps.filter((a) => a.next_on && a.next_on <= now && ACTIVE.includes(a.status));
  const byId = new Map(apps.map((a) => [a.id, a]));
  // Mit Suchwort: alle Stellen durchsuchen, egal welcher Stand gewählt ist
  const list = words.length ? apps.filter((a) => matches(a, words)).sort(COMPARE[sort]) : order.flatMap((id) => byId.get(id) ?? []);
  const fresh = arrange(apps, filter, sort);
  const outdated = fresh.length !== order.length || fresh.some((id, i) => id !== order[i]);

  const replace = (a: Application) => setApps((prev) => prev.map((x) => (x.id === a.id ? a : x)));

  async function patch(id: string, change: Parameters<typeof updateApplication>[2]) {
    setError(null);
    setApps((prev) => prev.map((x) => (x.id === id ? { ...x, ...change } : x)));
    const res = await updateApplication(p.coacheeId, id, change);
    if (res.error) setError(t(res.error));
    else if (res.application) replace(res.application);
  }

  async function remove(id: string) {
    setApps((prev) => prev.filter((x) => x.id !== id));
    setOrder((prev) => prev.filter((x) => x !== id));
    await deleteApplication(p.coacheeId, id);
  }

  async function add(form: FormData) {
    setError(null);
    const res = await addApplication(p.coacheeId, Object.fromEntries(form) as Partial<Application>);
    if (res.error) return setError(t(res.error));
    setApps((prev) => [res.application!, ...prev]);
    setOrder((prev) => [res.application!.id, ...prev]);
    setAdding(false);
    setOpen(res.application!.id);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Bewerbungen" value={applied} />
        <Stat label="Gespräche" value={counts.gespraech + counts.zusage} />
        <Stat label={p.coach ? "Offene Vorschläge" : "Neue Vorschläge"} value={counts.vorschlag} tone={counts.vorschlag ? "text-gold" : ""} />
        <Stat label="Nachfassen fällig" value={due.length} tone={due.length ? "text-danger" : ""} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Chip on={filter === "aktiv"} onClick={() => setFilter("aktiv")}>{t("Laufend")}</Chip>
          {STATUSES.map((s) => counts[s.key] > 0 && (
            <Chip key={s.key} on={filter === s.key} onClick={() => setFilter(s.key)}>{t(s.label)} {counts[s.key]}</Chip>
          ))}
          <Chip on={filter === "alle"} onClick={() => setFilter("alle")}>{t("Alle")} {apps.length}</Chip>
        </div>
        <div className="flex flex-wrap gap-2">
          {applied > 0 && (
            <>
              <a className="btn-ghost btn-sm tap" href={p.exportHref.pdf}>{t("Nachweis als PDF")}</a>
              <a className="btn-ghost btn-sm tap" href={p.exportHref.excel}>Excel</a>
            </>
          )}
          <button type="button" className="btn btn-sm tap" onClick={() => setAdding(!adding)}>{adding ? t("Abbrechen") : `+ ${t("Bewerbung eintragen")}`}</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <label className="min-w-0 flex-1 basis-60 sm:max-w-sm">
          <span className="sr-only">{t("Bewerbungen durchsuchen")}</span>
          <input type="search" className="input !py-1.5 text-sm" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Suchen: Firma, Stelle, Ort …")} />
        </label>
        <label className="flex items-center gap-2 text-muted">
          {t("Sortieren:")}
          <select className="input !w-auto !py-1.5 text-sm" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
            {SORTS.map((s) => <option key={s.key} value={s.key}>{t(s.label)}</option>)}
          </select>
        </label>
        {outdated && !words.length && (
          <button type="button" className="link text-sm" onClick={() => setOrder(fresh)}>
            {t("Geänderte Stellen neu einsortieren")}
          </button>
        )}
      </div>

      {error && <p className="rounded-xl bg-[#f8e6e3] px-3.5 py-2.5 text-sm text-danger" role="alert">{error}</p>}

      {adding && (
        <form action={add} className="card grid gap-3 sm:grid-cols-2">
          <p className="text-sm text-muted sm:col-span-2">{t("Für Initiativbewerbungen oder Stellen aus anderen Börsen und der Zeitung. Stellen aus der Suche kommen mit einem Klick hierher. Mit Anschrift und Ansprechperson ist das Anschreiben gleich fertig ausgefüllt.")}</p>
          <JobFields />
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">{t("Stand")}</span>
            <select name="status" className="input !py-2" defaultValue="beworben">
              {STATUSES.filter((s) => s.key !== "vorschlag").map((s) => <option key={s.key} value={s.key}>{t(s.label)}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <In name="applied_on" label="Beworben am" type="date" defaultValue={now} />
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-muted">{t("Wie")}</span>
              <select name="channel" className="input !py-2" defaultValue="email">
                {CHANNELS.map((c) => <option key={c.key} value={c.key}>{t(c.label)}</option>)}
              </select>
            </label>
          </div>
          <div className="flex justify-end sm:col-span-2"><button className="btn">{t("Eintragen")}</button></div>
        </form>
      )}

      {list.length === 0 && (
        <div className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          {words.length ? (
            t("Keine Stelle passt zu „{text}“.", { text: q.trim() })
          ) : apps.length === 0 ? (
            <>{t("Noch keine Stellen.")} <a href={p.searchHref} className="link">{t("Passende Stellen suchen")}</a></>
          ) : (
            t("In dieser Auswahl ist nichts.")
          )}
        </div>
      )}

      <ul className="space-y-2">
        {list.map((a) => {
          const isOpen = open === a.id;
          const overdue = a.next_on && a.next_on <= now && ACTIVE.includes(a.status);
          return (
            <li key={a.id} id={`stelle-${a.id}`} className={`card scroll-mt-24 !p-0 ${a.status === "vorschlag" && !p.coach ? "ring-2 ring-gold/40" : a.id === p.focus ? "ring-2 ring-accent/30" : ""}`}>
              <div className="flex flex-wrap items-start gap-3 p-4">
                <div className="min-w-0 flex-1 basis-64">
                  <div className="flex flex-wrap items-center gap-2">
                    {a.url ? <a href={jobUrl(a.url)} target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-accent hover:underline">{a.title}</a> : <span className="font-semibold">{a.title}</span>}
                  </div>
                  <p className="text-sm">{[a.employer, a.location].filter(Boolean).join(" · ")}</p>
                  <p className="text-xs text-muted">
                    {[publicRefnr(a.refnr) && `Ref. ${a.refnr}`, a.applied_on && (a.channel ? t("beworben am {datum} per {weg}", { datum: fmt(a.applied_on), weg: t(channelLabel(a.channel)) }) : t("beworben am {datum}", { datum: fmt(a.applied_on) })), a.status === "vorschlag" && a.proposed_by_name && t("vorgeschlagen von {name}", { name: a.proposed_by_name })].filter(Boolean).join(" · ")}
                  </p>
                  {a.reason && <p className="mt-1.5 rounded-lg bg-tint/50 px-3 py-1.5 text-sm"><span className="font-semibold text-accent">{t("Warum es passt:")} </span>{a.reason}</p>}
                  {a.next_on && ACTIVE.includes(a.status) && (
                    <p className={`mt-1.5 text-sm ${overdue ? "font-semibold text-danger" : "text-muted"}`}>
                      {overdue ? t("Fällig:") : t("Nächster Schritt:")}{" "}{fmt(a.next_on)}{a.next_note ? ` · ${a.next_note}` : ""}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {a.status === "vorschlag" && !p.coach ? (
                    <>
                      <button type="button" className="btn btn-sm tap" onClick={() => patch(a.id, { status: "gemerkt" })}>{t("Interessiert mich")}</button>
                      <button type="button" className="btn-ghost btn-sm tap" onClick={() => patch(a.id, { status: "verworfen" })}>{t("Passt nicht")}</button>
                    </>
                  ) : (
                    <select
                      aria-label={t("Stand")}
                      className={`tap rounded-full border-0 py-1 pl-3 pr-8 text-xs font-semibold max-sm:text-sm ${STATUS_TONE[a.status]}`}
                      value={a.status}
                      onChange={(e) => patch(a.id, { status: e.target.value as Status })}
                    >
                      {STATUSES.filter((s) => s.key !== "vorschlag" || p.coach || a.status === "vorschlag").map((s) => <option key={s.key} value={s.key}>{t(s.label)}</option>)}
                    </select>
                  )}
                  {(a.status !== "vorschlag" || p.coach) && <Link href={`/anschreiben/${a.id}`} className="btn-ghost btn-sm tap">{t("Anschreiben")}</Link>}
                  {p.prepHref && (a.interview_sent || (p.prepAll && (a.has_interview || !p.coach)) || p.prepSelf) && (
                    <Link href={p.prepHref.replace("{id}", a.id)} prefetch={false} className="btn-ghost btn-sm tap">{t("Gesprächsvorbereitung")}</Link>
                  )}
                  {p.trainHref && <Link href={p.trainHref.replace("{id}", a.id)} prefetch={false} className="btn-ghost btn-sm tap">{t("Interview-Training")}</Link>}
                  <ShareButton kind="stelle" refId={a.id} role={p.coach ? "coach" : "coachee"} coacheeId={p.coacheeId} recipient={p.firstName} title={[a.title, a.employer].filter(Boolean).join(" · ")} />
                  <button type="button" aria-expanded={isOpen} className="btn-ghost btn-sm tap" onClick={() => setOpen(isOpen ? null : a.id)}>{isOpen ? t("Zuklappen") : t("Details")}</button>
                </div>
              </div>
              {isOpen && <Details a={a} coach={p.coach} onPatch={(c) => patch(a.id, c)} onDelete={() => remove(a.id)} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Details({ a, coach, onPatch, onDelete }: { a: Application; coach: boolean; onPatch: (c: Parameters<typeof updateApplication>[2]) => void; onDelete: () => void }) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const blur = (key: "note" | "next_note" | "reason") => (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (e.target.value !== a[key]) onPatch({ [key]: e.target.value });
  };
  const person = [SALUTATIONS.find((s) => s.key === a.salutation && s.key)?.label, a.contact].filter(Boolean).join(" ");
  const address = [a.employer, person, a.street, [a.zip, a.location].filter(Boolean).join(" ")].filter(Boolean);
  return (
    <div className="grid gap-3 border-t border-line-soft p-4 sm:grid-cols-2">
      {editing ? (
        <form
          className="grid gap-3 rounded-xl bg-bg p-3 sm:col-span-2 sm:grid-cols-2"
          action={(fd) => {
            onPatch(Object.fromEntries(fd) as Parameters<typeof updateApplication>[2]);
            setEditing(false);
          }}
        >
          <p className="text-sm font-semibold sm:col-span-2">{t("Stelle und Arbeitgeber bearbeiten")}</p>
          <JobFields a={a} />
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className="btn-ghost btn-sm tap" onClick={() => setEditing(false)}>{t("Abbrechen")}</button>
            <button className="btn btn-sm tap">{t("Speichern")}</button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-bg px-3.5 py-3 text-sm sm:col-span-2">
          <div className="min-w-0 space-y-0.5">
            {address.length ? address.map((l, i) => <p key={i} className={i === 0 ? "font-semibold" : ""}>{l}</p>) : <p className="text-muted">{t("Noch keine Anschrift eingetragen.")}</p>}
            <p className="text-xs text-muted">{[publicRefnr(a.refnr) && `${t("Referenznummer")} ${a.refnr}`, a.published_on && t("ausgeschrieben am {datum}", { datum: fmt(a.published_on) })].filter(Boolean).join(" · ")}</p>
          </div>
          <button type="button" className="btn-ghost btn-sm tap" onClick={() => setEditing(true)}>{t("Angaben bearbeiten")}</button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">{t("Beworben am")}</span>
          <input type="date" className="input !py-2" defaultValue={a.applied_on ?? ""} onBlur={(e) => e.target.value !== (a.applied_on ?? "") && onPatch({ applied_on: e.target.value || null })} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">{t("Wie")}</span>
          <select className="input !py-2" value={a.channel} onChange={(e) => onPatch({ channel: e.target.value })}>
            {CHANNELS.map((c) => <option key={c.key} value={c.key}>{t(c.label)}</option>)}
          </select>
        </label>
      </div>
      <div className="grid grid-cols-[minmax(0,10rem)_1fr] gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">{t("Nachfassen am")}</span>
          <input type="date" className="input !py-2" defaultValue={a.next_on ?? ""} onBlur={(e) => e.target.value !== (a.next_on ?? "") && onPatch({ next_on: e.target.value || null })} />
        </label>
        <label className="block min-w-0">
          <span className="mb-1 block text-xs font-medium text-muted">{t("Was ist zu tun?")}</span>
          <input className="input !py-2" maxLength={200} defaultValue={a.next_note} placeholder={t("z. B. anrufen, Gespräch 10 Uhr")} onBlur={blur("next_note")} />
        </label>
      </div>
      {coach && (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">Warum es passt (sieht der Coachee)</span>
          <input className="input !py-2" maxLength={600} defaultValue={a.reason} onBlur={blur("reason")} />
        </label>
      )}
      <label className="block sm:col-span-2">
        <span className="mb-1 block text-xs font-medium text-muted">{t("Notizen")}</span>
        <textarea className="input min-h-20" maxLength={4000} defaultValue={a.note} placeholder={t("Gesprächsnotizen, Fragen, Gehalt …")} onBlur={blur("note")} />
      </label>
      <div className="flex flex-wrap items-end justify-between gap-3 sm:col-span-2">
        <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
          {a.history.map((h, i) => (
            <li key={i}>{new Date(h.at).toLocaleDateString("de-DE")} {t(statusLabel(h.status))} ({h.by})</li>
          ))}
        </ol>
        {confirm ? (
          <span className="flex items-center gap-2 text-sm">
            {t("Wirklich löschen?")}
            <button type="button" className="tap px-1 font-semibold text-danger hover:underline" onClick={onDelete}>{t("Ja, löschen")}</button>
            <button type="button" className="tap px-1 text-muted hover:text-ink" onClick={() => setConfirm(false)}>{t("Nein")}</button>
          </span>
        ) : (
          <button type="button" className="tap px-1 text-sm text-muted hover:text-danger" onClick={() => setConfirm(true)}>{t("Löschen")}</button>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone = "" }: { label: string; value: number; tone?: string }) {
  const t = useT();
  return (
    <div className="card !p-4">
      <p className={`font-[family-name:var(--font-display)] text-2xl font-bold ${tone}`}>{value}</p>
      <p className="text-xs text-muted">{t(label)}</p>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`tap rounded-full border px-3 py-1 text-sm ${on ? "border-accent bg-tint text-accent" : "border-line-soft text-muted hover:border-accent"}`}>
      {children}
    </button>
  );
}

/** Angaben zur Stelle, gleich beim Eintragen und Bearbeiten. Feldnamen = Spalten in applications. */
function JobFields({ a }: { a?: Application }) {
  const t = useT();
  return (
    <>
      <In name="title" label="Stelle" defaultValue={a?.title} placeholder="z. B. Fachkraft für Lagerlogistik" required={Boolean(a)} />
      <In name="employer" label="Arbeitgeber" defaultValue={a?.employer} placeholder="Firma" />
      <div className="grid grid-cols-[5.5rem_1fr] gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">{t("Anrede")}</span>
          <select name="salutation" className="input !py-2" defaultValue={a?.salutation ?? ""}>
            {SALUTATIONS.map((s) => <option key={s.key} value={s.key}>{t(s.label)}</option>)}
          </select>
        </label>
        <In name="contact" label="Ansprechperson" defaultValue={a?.contact} placeholder="z. B. Anna Müller" maxLength={300} />
      </div>
      <In name="street" label="Straße und Hausnummer" defaultValue={a?.street} maxLength={160} />
      <div className="grid grid-cols-[6rem_1fr] gap-3">
        <In name="zip" label="PLZ" defaultValue={a?.zip} inputMode="numeric" maxLength={10} />
        <In name="location" label="Ort" defaultValue={a?.location} maxLength={120} />
      </div>
      <In name="url" label="Link zur Anzeige" defaultValue={a?.url} placeholder="https://" />
      <div className="grid grid-cols-2 gap-3">
        <In name="refnr" label="Referenznummer" defaultValue={publicRefnr(a?.refnr ?? null) ?? ""} placeholder="Kennziffer" maxLength={80} />
        <In name="published_on" label="Ausgeschrieben am" type="date" defaultValue={a?.published_on ?? ""} />
      </div>
    </>
  );
}

function In({ name, label, placeholder, ...props }: { name: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const t = useT();
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-muted">{t(label)}</span>
      <input name={name} className="input !py-2" maxLength={200} placeholder={placeholder && t(placeholder)} {...props} />
    </label>
  );
}
