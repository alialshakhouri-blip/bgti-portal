import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildXlsx, XlsxCell } from "@/lib/xlsx";

interface RosterRow {
  national_id: string;
  name_ar: string;
  group_name: string | null;
}

interface TraineeRow {
  national_id: string;
  status: string;
  created_at: string;
  certificates: { id: string }[] | null;
}

const STATUS_AR: Record<string, string> = {
  pending: "قيد المراجعة",
  approved: "معتمد",
  needs_review: "يحتاج مراجعة",
};

// ملف Excel بقائمة المتدربين المطلوبين: من أرسل ومن لم يرسل.
export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: roster, error: rosterError } = await supabase
      .from("roster")
      .select("national_id, name_ar, group_name")
      .order("group_name", { ascending: true })
      .order("name_ar", { ascending: true });

    if (rosterError || !roster) {
      return NextResponse.json(
        { error: "جدول القائمة غير موجود. شغّل ملف sinopec-roster.sql في Supabase." },
        { status: 400 }
      );
    }

    const { data: trainees, error: tError } = await supabase
      .from("trainees")
      .select("national_id, status, created_at, certificates(id)");
    if (tError) {
      return NextResponse.json({ error: tError.message }, { status: 500 });
    }

    const byId = new Map<string, TraineeRow>();
    for (const t of (trainees || []) as TraineeRow[]) byId.set(t.national_id, t);

    const header: XlsxCell[] = [
      "#",
      "الاسم",
      "رقم الهوية",
      "المجموعة",
      "هل أرسل؟",
      "عدد الشهادات",
      "تاريخ الإرسال",
      "حالة المراجعة",
    ].map((v) => ({ v, style: "header" as const }));

    const rows: XlsxCell[][] = [header];
    let sent = 0;
    (roster as RosterRow[]).forEach((r, i) => {
      const t = byId.get(r.national_id);
      if (t) sent++;
      const style = t ? ("ok" as const) : ("bad" as const);
      rows.push([
        { v: i + 1 },
        { v: r.name_ar },
        { v: r.national_id },
        { v: r.group_name || "" },
        { v: t ? "أرسل" : "لم يرسل", style },
        { v: t?.certificates?.length ?? 0 },
        {
          v: t
            ? new Date(t.created_at).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" })
            : "",
        },
        { v: t ? STATUS_AR[t.status] || t.status : "" },
      ]);
    });

    const buf = await buildXlsx(
      `أرسل ${sent} من ${roster.length}`,
      [6, 38, 16, 16, 12, 14, 16, 16],
      rows
    );

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Sinopec-10-Submission-Status-${new Date()
          .toISOString()
          .slice(0, 10)}.xlsx"`,
      },
    });
  } catch (err) {
    console.error("Export roster error:", err);
    return NextResponse.json({ error: "تعذر إنشاء الملف." }, { status: 500 });
  }
}
