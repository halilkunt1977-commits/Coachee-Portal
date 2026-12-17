import Link from "next/link";
import type { T } from "@/lib/i18n";
import type { TrainingRow } from "@/lib/jobs/training-shared";

/** Coachee: vom Coach vorbereitete Interview-Trainings, die noch offen sind */
export function CoachTrainingCards({ list, t }: { list: TrainingRow[]; t: T }) {
  if (!list.length) return null;
  return (
    <section className="card space-y-3 border-accent/30 bg-tint/40">
      <div>
        <h2 className="font-semibold">{t("Interview-Training von deinem Coach")}</h2>
        <p className="text-sm text-muted">{t("Dein Coach hat Fragen für dich vorbereitet. Übe das Gespräch vor der Kamera, danach bekommst du eine Auswertung.")}</p>
      </div>
      <ul className="space-y-2">
        {list.map((x) => {
          const done = (x.answers ?? []).filter((a) => a && (a.text || a.seconds)).length;
          return (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-surface px-3 py-2">
              <span className="min-w-0">
                <span className="block font-semibold">{x.title}</span>
                <span className="block text-xs text-muted">{t("{n} Fragen", { n: x.questions.length })}{done ? ` · ${t("{n} beantwortet", { n: done })}` : ""}</span>
              </span>
              <Link href={`/mein-bereich/training/${x.id}`} className="btn">{done ? t("Weiter üben") : t("Jetzt üben")}</Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
