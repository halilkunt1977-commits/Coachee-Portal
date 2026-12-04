import { NextResponse, type NextRequest } from "next/server";
import { coacheeFor, fullName } from "@/lib/access";
import { attendanceHtml, type ListRow } from "@/lib/attendance/export";
import { audit, getSession } from "@/lib/auth";
import { cvFontCss } from "@/lib/cv/fonts";
import { htmlToPdf } from "@/lib/cv/pdf";
import { one, query } from "@/lib/db";
import { getTraeger } from "@/lib/traeger";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/anwesenheit/[id]/pdf">) {
  const { id } = await ctx.params;
  const session = await getSession();
  if (!session || (session.user.totp_enabled && !session.mfaPassed)) return new NextResponse("Nicht angemeldet", { status: 401 });
  if (session.user.role !== "coach") return new NextResponse("Nicht gefunden", { status: 404 });
  const c = await coacheeFor(session.user, id);
  const [rows, today, coach] = await Promise.all([
    query<ListRow>(
      "SELECT to_char(held_on, 'YYYY-MM-DD') AS held_on, starts_at::text, ends_at::text, units::float AS units, source, note FROM attendance WHERE coachee_id = $1",
      [c.id],
    ),
    // Heutiger Kalendertermin, für den noch keine Anwesenheit eingetragen ist
    query<ListRow>(
      `SELECT to_char(a.starts_at AT TIME ZONE 'Europe/Berlin', 'YYYY-MM-DD') AS held_on,
              to_char(a.starts_at AT TIME ZONE 'Europe/Berlin', 'HH24:MI') AS starts_at,
              to_char(a.ends_at AT TIME ZONE 'Europe/Berlin', 'HH24:MI') AS ends_at,
              round(extract(epoch FROM a.ends_at - a.starts_at) / 60 / 45, 2)::float AS units, 'kalender' AS source, '' AS note
         FROM appointments a
        WHERE a.coachee_id = $1 AND a.status = 'geplant'
          AND (a.starts_at AT TIME ZONE 'Europe/Berlin')::date = (now() AT TIME ZONE 'Europe/Berlin')::date
          AND NOT EXISTS (SELECT 1 FROM attendance t WHERE t.coachee_id = a.coachee_id AND t.held_on = (a.starts_at AT TIME ZONE 'Europe/Berlin')::date)`,
      [c.id],
    ),
    one<{ name: string }>("SELECT name FROM users WHERE id = $1", [c.coach_id]),
  ]);
  const traeger = await getTraeger(c.traeger);
  const html = attendanceHtml([...rows, ...today], {
    name: fullName(c), coach: coach?.name ?? "Coach",
    date: new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Berlin" }),
    traeger: traeger?.name ?? null, voucher: c.voucher_number, measure: c.measure_type, start: c.start_date ? String(c.start_date) : null, end: c.end_date ? String(c.end_date) : null,
    total: c.units_total != null ? Number(c.units_total) : null,
  }, cvFontCss());
  let pdf: Uint8Array;
  try {
    pdf = await htmlToPdf(html);
  } catch (e) {
    console.error("PDF-Erzeugung fehlgeschlagen", e);
    return new NextResponse("Das PDF konnte gerade nicht erzeugt werden. Bitte später noch einmal versuchen.", { status: 500 });
  }
  await audit(session.user.id, "attendance_pdf", c.id);
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Anwesenheitsliste ${fullName(c)}.pdf`)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
