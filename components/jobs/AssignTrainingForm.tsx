"use client";
import { useActionState, useState } from "react";
import { assignCoachTraining } from "@/app/actions/training";
import type { FormState } from "@/lib/forms";
import { MAX_COACH_QUESTIONS, parseCoachQuestions } from "@/lib/jobs/training-shared";

/** Coach: Interview-Training mit eigenen Fragen für den Coachee anlegen (eine Frage je Zeile) */
export function AssignTrainingForm({ coacheeId, firstName, apps }: { coacheeId: string; firstName: string; apps: { id: string; label: string }[] }) {
  const [questions, setQuestions] = useState("");
  // Nach dem Anlegen ist das Formular leer (React setzt es nach einer Form-Action zurück), das Fragenfeld ebenso
  const [state, action, busy] = useActionState<FormState, FormData>(async (prev, fd) => {
    const r = await assignCoachTraining(coacheeId, prev, fd);
    if (r?.ok) setQuestions("");
    return r;
  }, undefined);
  const n = parseCoachQuestions(questions).length;
  return (
    <form action={action} className="card space-y-4">
      <div>
        <h3 className="font-semibold">Training mit eigenen Fragen anlegen</h3>
        <p className="text-sm text-muted">{`Du gibst die Fragen vor, ${firstName} übt sie vor der Kamera und bekommt danach die Auswertung. Du siehst sie hier.`}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="label">Titel (wird {firstName} angezeigt)</span>
          <input name="titel" maxLength={200} className="input" placeholder="z. B. Probe für das Gespräch bei Firma X" />
        </label>
        <label className="block space-y-1">
          <span className="label">Zu welcher Stelle? (freiwillig)</span>
          <select name="stelle" className="input" defaultValue="">
            <option value="">Ohne bestimmte Stelle</option>
            {apps.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block space-y-1">
        <span className="label">Fragen, eine je Zeile (höchstens {MAX_COACH_QUESTIONS})</span>
        <textarea
          name="fragen"
          required
          rows={8}
          value={questions}
          onChange={(e) => setQuestions(e.target.value)}
          className="input min-h-40"
          placeholder={"Erzählen Sie kurz etwas über sich.\nWarum möchten Sie bei uns arbeiten?\nWas machen Sie, wenn ein Kunde sich beschwert?"}
        />
        <span className="block text-xs text-muted">{n ? `${n} ${n === 1 ? "Frage" : "Fragen"} erkannt.` : "Die Fragen werden genau so gestellt, wie du sie schreibst. Türkisch geschriebene Fragen laufen mit türkischer Stimme."}</span>
      </label>
      <fieldset className="space-y-1">
        <legend className="label">Wer stellt die Fragen?</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="stimme" value="f" defaultChecked /> Interviewerin</label>
          <label className="flex items-center gap-2"><input type="radio" name="stimme" value="m" /> Interviewer</label>
        </div>
      </fieldset>
      {state?.error && <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-xl bg-ok-soft px-3 py-2 text-sm font-semibold text-ok">✓ {state.ok}</p>}
      <button type="submit" className="btn" disabled={busy || !n}>{busy ? "Wird angelegt …" : `Training an ${firstName} geben`}</button>
    </form>
  );
}
