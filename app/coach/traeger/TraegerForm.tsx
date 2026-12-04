"use client";
import { ActionForm } from "@/components/akte/ActionForm";
import { SubmitButton } from "@/components/SubmitButton";
import { Field, TextArea } from "@/components/ui";
import type { FormState } from "@/lib/forms";

type Values = { name?: string; contact_name?: string; email?: string; phone?: string; address?: string; note?: string };

export function TraegerForm({ action, t = {}, submit, resetOnOk = false }: { action: (prev: FormState, fd: FormData) => Promise<FormState>; t?: Values; submit: string; resetOnOk?: boolean }) {
  return (
    <ActionForm action={action} resetOnOk={resetOnOk}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" name="name" defaultValue={t.name} required />
        <Field label="Ansprechpartner/in" name="contact_name" defaultValue={t.contact_name} />
        <Field label="E-Mail" name="email" type="email" defaultValue={t.email} hint="Zum Beispiel für Anwesenheitslisten." />
        <Field label="Telefon" name="phone" type="tel" defaultValue={t.phone} />
      </div>
      <TextArea label="Anschrift" name="address" rows={2} defaultValue={t.address} />
      <TextArea label="Notiz" name="note" rows={2} defaultValue={t.note} />
      <SubmitButton>{submit}</SubmitButton>
    </ActionForm>
  );
}
