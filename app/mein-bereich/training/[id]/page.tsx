import { notFound } from "next/navigation";
import { TrainingReportView } from "@/components/jobs/TrainingReport";
import { TrainingRoom } from "@/components/jobs/TrainingRoom";
import { PageHeader } from "@/components/shell/AppShell";
import { Empty } from "@/components/ui";
import { ownCoachee } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { hasFeature } from "@/lib/features";
import { getT } from "@/lib/i18n-server";
import { loadTraining } from "@/lib/jobs/training";

export const generateMetadata = async () => ({ title: (await getT())("Interview-Training") });

/** Interview-Training, das der Coach mit eigenen Fragen vorbereitet hat: üben und danach die Auswertung ansehen */
export default async function CoachTrainingPage({ params }: PageProps<"/mein-bereich/training/[id]">) {
  const user = await requireUser("coachee");
  const c = await ownCoachee(user);
  if (!c || c.coaching_type !== "job") notFound();
  const t = await getT();
  const { id } = await params;
  const training = await loadTraining(c, id);
  if (!training) notFound();
  if (!hasFeature(c, "interview_training")) return <Empty>{t("Diese Funktion hat dein Coach für dich noch nicht freigeschaltet.")}</Empty>;
  const header = (
    <PageHeader
      back={{ href: "/mein-bereich/bewerbungen", label: t("Meine Bewerbungen") }}
      eyebrow={training.by_coach ? t("Interview-Training von deinem Coach") : t("Interview-Training")}
      title={training.title || t("Interview-Training")}
    />
  );
  if (!training.report) {
    const answered = (training.answers ?? []).filter((a) => a && (a.text || a.seconds)).length;
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        {header}
        <TrainingRoom trainingId={training.id} questions={training.questions} lang={training.interview_lang} voice={training.voice} startAt={answered} />
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {header}
      <TrainingReportView training={training} t={t} />
    </div>
  );
}
