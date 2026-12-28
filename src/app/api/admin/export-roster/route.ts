import { NextRequest, NextResponse } from "next/server";
import { companyFileTag } from "@/lib/company";
import { isValidSaPhone } from "@/lib/phone";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildXlsx, XlsxCell } from "@/lib/xlsx";
import { filterRoster, loadRoster } from "@/lib/roster";
import { fetchAllTrainees } from "@/lib/trainees-server";
import { hasSubmitted, onlyCerts, onlyStatements } from "@/lib/statements";

interface TraineeRow {
  national_id: string;
  status: string;
  created_at: string;
  source?: string | null;
  national_id_file_path: string | null;
  certificates: { id: string; file_path: string }[] | null;
}

const STATUS_AR: Record<string, string> = {
  pending: "قيد المراجعة",
  approved: "معتمد",
  needs_review: "يحتاج مراجعة",
};

// ملف Excel بقائمة المتدربين المطلوبين: من أرسل ومن لم يرسل.
export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const company = req.nextUrl.searchParams.get("company") || "all";
    const roster = filterRoster(await loadRoster(supabase), company);

    const { data: trainees, error: tError } = await fetchAllTrainees(supabase);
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
      "الشركة",
      "الجوال",
      "هل أرسل؟",
      "عدد الشهادات",
      "عدد الإفادات",
      "تاريخ الإرسال",
      "حالة المراجعة",
    ].map((v) => ({ v, style: "header" as const }));

    const rows: XlsxCell[][] = [header];
    let sent = 0;
    roster.forEach((r, i) => {
      const record = byId.get(r.national_id);
      const t = record && hasSubmitted(record) ? record : undefined;
      if (t) sent++;
      const style = t ? ("ok" as const) : ("bad" as const);
      rows.push([
        { v: i + 1 },
        { v: r.name_ar },
        { v: r.national_id },
        { v: r.group_name || "" },
        { v: r.company },
        { v: r.phone || "", style: r.phone && !isValidSaPhone(r.phone) ? ("bad" as const) : undefined },
        { v: t ? "أرسل" : "لم يرسل", style },
        { v: onlyCerts(record?.certificates).length },
        { v: onlyStatements(record?.certificates).length },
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
      [6, 38, 16, 16, 22, 14, 12, 14, 14, 16, 16],
      rows
    );

    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${companyFileTag(company)}-Submission-Status-${new Date()
          .toISOString()
          .slice(0, 10)}.xlsx"`,
      },
    });
  } catch (err) {
    console.error("Export roster error:", err);
    return NextResponse.json({ error: "تعذر إنشاء الملف." }, { status: 500 });
  }
}
