import { PageHeader } from "@/components/shell/AppShell";
import { requireCoach } from "@/lib/auth";
import { listTraeger } from "@/lib/traeger";
import { createTraeger, deleteTraeger, updateTraeger } from "@/app/actions/traeger";
import { TraegerForm } from "./TraegerForm";

export const metadata = { title: "Bildungsträger" };

/** Liste der Bildungsträger: neue anlegen, Name und Kontakt ändern. Erscheinen in den Stammdaten jeder Akte. */
export default async function TraegerPage() {
  await requireCoach();
  const rows = await listTraeger();
  return (
    <>
      <PageHeader eyebrow="Verwaltung" title="Bildungsträger" description="Lege neue Träger an oder ändere Name und Kontakt. Jeder Träger hier ist in den Stammdaten der Akte wählbar." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="card divide-y divide-line-soft p-0 sm:p-0">
          {rows.map((t) => (
            <details key={t.key} className="group">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-bg/60 [&::-webkit-details-marker]:hidden">
                <span className="font-semibold">{t.name}</span>
                <span className="text-sm text-muted">{t.coachees} Coachee{t.coachees === 1 ? "" : "s"}</span>
                <span className="badge bg-bg text-muted">{t.attendance === "mail" ? "Anwesenheit per Mail" : "Anwesenheit selbst eintragen"}</span>
                {t.email && <span className="text-sm text-muted">{t.email}</span>}
                <span className="ml-auto text-xs text-accent"><span className="group-open:hidden">Bearbeiten</span><span className="hidden group-open:inline">Schließen</span></span>
              </summary>
              <div className="space-y-3 border-t border-line-soft bg-bg/40 px-4 py-4">
                <TraegerForm action={updateTraeger.bind(null, t.key)} t={t} submit="Speichern" />
                {!t.builtin && t.coachees === 0 && (
                  <form action={deleteTraeger.bind(null, t.key)} className="text-right">
                    <button className="text-sm text-muted hover:text-danger">Träger löschen</button>
                  </form>
                )}
                {t.builtin && <p className="text-xs text-muted">Mit diesem Träger sind feste Abläufe verbunden (Mails, Dokumentation). Umbenennen geht, löschen nicht.</p>}
              </div>
            </details>
          ))}
        </div>
        <aside className="card space-y-3 lg:sticky lg:top-20 lg:self-start">
          <h2 className="h2">Neuer Träger</h2>
          <TraegerForm action={createTraeger} submit="Träger anlegen" resetOnOk />
        </aside>
      </div>
    </>
  );
}
