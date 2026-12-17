"use server";
import { revalidatePath } from "next/cache";
import { coacheeFor, ownCoachee } from "@/lib/access";
import { AiError, assertAiAllowed } from "@/lib/ai";
import { audit, requireCoach, requireUser } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { hasFeature } from "@/lib/features";
import { assignTraining, evaluateTraining, loadTraining, startTraining } from "@/lib/jobs/training";
import { text, type FormState } from "@/lib/forms";
import { notify } from "@/lib/push";
import { isTrainingVoice, parseCoachQuestions } from "@/lib/jobs/training-shared";

/*
 * Interview-Training für Coachees mit Freigabe „interview_training“. Ein Training zählt einmal zur Monatsgrenze
 * (Fragen und Auswertung), das Umwandeln der Antworten in Text nicht.
 */
const FAIL = "Das hat gerade nicht geklappt. Bitte gleich noch einmal versuchen.";

async function coachee() {
  const user = await requireUser("coachee");
  const c = await ownCoachee(user);
  if (!c || c.coaching_type !== "job" || !hasFeature(c, "interview_training")) return null;
  return { user, c };
}

export async function newTraining(appId: string, opts: { count?: number; voice?: string; info?: string } = {}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const s = await coachee();
  if (!s) return { ok: false, error: "Diese Funktion hat dein Coach für dich noch nicht freigeschaltet." };
  if (!/^[0-9a-f-]{36}$/i.test(appId)) return { ok: false, error: "Diese Bewerbung gibt es nicht mehr." };
  try {
    await assertAiAllowed(s.user, { feature: "interview_training", coachee: s.c });
    // Infos zur Stelle, die der Coachee eingetragen hat, als Stellentext speichern (gilt dann auch für Anschreiben und Vorbereitung)
    let fresh = false;
    if (typeof opts?.info === "string") {
      const info = opts.info.replace(/\r\n/g, "\n").trim().slice(0, 20000);
      const cur = await one<{ job_text: string }>("SELECT job_text FROM applications WHERE id = $1 AND coachee_id = $2", [appId, s.c.id]);
      if (!cur) return { ok: false, error: "Diese Bewerbung gibt es nicht mehr." };
      if (info !== cur.job_text.trim()) {
        await query("UPDATE applications SET job_text = $3 WHERE id = $1 AND coachee_id = $2", [appId, s.c.id, info]);
        fresh = info.length > 0;
      }
    }
    const id = await startTraining(s.c, appId, s.user.id, { count: Number(opts?.count), voice: isTrainingVoice(opts?.voice) ? opts.voice : "f", fresh });
    if (!id) return { ok: false, error: "Diese Bewerbung gibt es nicht mehr." };
    await audit(s.user.id, "training_started", s.c.id, { application: appId, training: id });
    return { ok: true, id };
  } catch (e) {
    if (!(e instanceof AiError)) console.error("[ai] training fragen", e);
    return { ok: false, error: e instanceof AiError ? e.message : FAIL };
  }
}

export async function finishTraining(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await coachee();
  if (!s) return { ok: false, error: "Diese Funktion hat dein Coach für dich noch nicht freigeschaltet." };
  const t = await loadTraining(s.c, id);
  if (!t) return { ok: false, error: "Dieses Training gibt es nicht mehr." };
  if (t.report) return { ok: true };
  try {
    await evaluateTraining(s.c, t, s.user.id);
    await audit(s.user.id, "training_finished", s.c.id, { training: id });
    await notify([s.c.coach_id], {
      title: `${s.c.first_name} ${s.c.last_name} hat ein Interview-Training gemacht`,
      body: t.title,
      url: `/coach/coachees/${s.c.id}?tab=bewerbungen#training`,
      tag: `training-${id}`,
    }).catch(() => undefined);
    if (t.application_id) revalidatePath(`/mein-bereich/bewerbungen/${t.application_id}/training`);
    revalidatePath(`/mein-bereich/training/${t.id}`);
    return { ok: true };
  } catch (e) {
    if (!(e instanceof AiError)) console.error("[ai] training auswertung", e);
    return { ok: false, error: e instanceof AiError ? e.message : FAIL };
  }
}

/**
 * Coach legt ein Interview-Training mit eigenen Fragen an (eine je Zeile). Schaltet das Interview-Training für den
 * Coachee frei und meldet es ihm; er übt es unter „Meine Bewerbungen“ bzw. über die Karte auf der Startseite.
 */
export async function assignCoachTraining(coacheeId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const coach = await requireCoach();
  const c = await coacheeFor(coach, coacheeId);
  if (c.coaching_type !== "job") return { error: "Interview-Training gibt es nur im Jobcoaching." };
  const questions = parseCoachQuestions(text(fd, "fragen", 20000));
  if (!questions.length) return { error: "Bitte mindestens eine Frage eintragen (eine Frage je Zeile)." };
  const app = text(fd, "stelle", 40);
  const voice = text(fd, "stimme", 2);
  const id = await assignTraining(c, coach.id, { title: text(fd, "titel", 200), questions, appId: /^[0-9a-f-]{36}$/i.test(app) ? app : null, voice: isTrainingVoice(voice) ? voice : "f" });
  if (!id) return { error: "Das Training ließ sich nicht anlegen. Bitte noch einmal versuchen." };
  await query("UPDATE coachees SET features = array_append(array_remove(features, 'interview_training'), 'interview_training'), updated_at = now() WHERE id = $1", [c.id]);
  await audit(coach.id, "training_assigned", c.id, { training: id, questions: questions.length });
  if (c.user_id) {
    await notify([c.user_id], {
      title: c.language === "tr" ? "Koçun senin için bir mülakat provası hazırladı" : "Dein Coach hat ein Interview-Training für dich vorbereitet",
      body: c.language === "tr" ? `${questions.length} soru` : `${questions.length} ${questions.length === 1 ? "Frage" : "Fragen"}`,
      url: `/mein-bereich/training/${id}`,
      tag: `training-${id}`,
    }).catch(() => undefined);
  }
  revalidatePath(`/coach/coachees/${c.id}`, "layout");
  revalidatePath("/mein-bereich", "layout");
  return { ok: `Training mit ${questions.length} ${questions.length === 1 ? "Frage" : "Fragen"} angelegt. ${c.first_name} sieht es jetzt auf der Startseite und unter „Meine Bewerbungen“.` };
}

/** Vom Coach angelegtes Training zurückziehen, solange es noch nicht ausgewertet ist */
export async function deleteCoachTraining(coacheeId: string, id: string) {
  const coach = await requireCoach();
  const c = await coacheeFor(coach, coacheeId);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  await query("DELETE FROM interview_trainings WHERE id = $1 AND coachee_id = $2 AND by_coach AND finished_at IS NULL", [id, c.id]);
  await audit(coach.id, "training_withdrawn", c.id, { training: id });
  revalidatePath(`/coach/coachees/${c.id}`, "layout");
  revalidatePath("/mein-bereich", "layout");
}
