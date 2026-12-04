"use server";
import { revalidatePath } from "next/cache";
import { audit, requireCoach } from "@/lib/auth";
import { one, query } from "@/lib/db";
import { isEmail, text, type FormState } from "@/lib/forms";
import { newTraegerKey } from "@/lib/traeger";

function read(fd: FormData) {
  return {
    name: text(fd, "name", 100),
    contact_name: text(fd, "contact_name", 200),
    email: text(fd, "email", 200).toLowerCase(),
    phone: text(fd, "phone", 50),
    address: text(fd, "address", 500),
    note: text(fd, "note", 2000),
  };
}

function check(t: ReturnType<typeof read>): string | null {
  if (!t.name) return "Bitte einen Namen eingeben.";
  if (t.email && !isEmail(t.email)) return "Die E-Mail-Adresse sieht nicht richtig aus.";
  return null;
}

export async function createTraeger(_prev: FormState, fd: FormData): Promise<FormState> {
  const coach = await requireCoach();
  const t = read(fd);
  const err = check(t);
  if (err) return { error: err };
  if (await one("SELECT 1 FROM traeger WHERE lower(name) = lower($1)", [t.name])) return { error: `${t.name} gibt es schon.` };
  const key = await newTraegerKey(t.name);
  await query(
    "INSERT INTO traeger (key, name, contact_name, email, phone, address, note, sort) VALUES ($1,$2,$3,$4,$5,$6,$7,(SELECT COALESCE(max(sort) FILTER (WHERE key <> 'sonstige'), 0) + 10 FROM traeger))",
    [key, t.name, t.contact_name, t.email, t.phone, t.address, t.note],
  );
  await audit(coach.id, "traeger_created", null, { key, name: t.name });
  revalidatePath("/coach/traeger");
  return { ok: `${t.name} ist angelegt und in den Stammdaten wählbar.` };
}

export async function updateTraeger(key: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const coach = await requireCoach();
  const t = read(fd);
  const err = check(t);
  if (err) return { error: err };
  if (await one("SELECT 1 FROM traeger WHERE lower(name) = lower($1) AND key <> $2", [t.name, key])) return { error: `${t.name} gibt es schon.` };
  await query(
    "UPDATE traeger SET name=$2, contact_name=$3, email=$4, phone=$5, address=$6, note=$7, updated_at=now() WHERE key=$1",
    [key, t.name, t.contact_name, t.email, t.phone, t.address, t.note],
  );
  await audit(coach.id, "traeger_updated", null, { key, name: t.name });
  revalidatePath("/coach/traeger");
  return { ok: "Gespeichert." };
}

export async function deleteTraeger(key: string) {
  const coach = await requireCoach();
  const t = await one<{ builtin: boolean; n: number }>("SELECT builtin, (SELECT count(*)::int FROM coachees WHERE traeger = $1) AS n FROM traeger WHERE key = $1", [key]);
  if (!t || t.builtin || t.n > 0) return;
  await query("DELETE FROM traeger WHERE key = $1", [key]);
  await audit(coach.id, "traeger_deleted", null, { key });
  revalidatePath("/coach/traeger");
}
