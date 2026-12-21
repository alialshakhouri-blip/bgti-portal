import { NextRequest, NextResponse } from "next/server";
import { canonicalCompany, companyFileTag } from "@/lib/company";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { csvEscape, getFileExtension, sanitizeSegment } from "@/lib/utils";

interface CertRow {
  id: string;
  course_name: string;
  certificate_number: string | null;
  completion_date: string | null;
  file_path: string;
  file_name: string;
  created_at: string;
}

interface TraineeRow {
  id: string;
  national_id: string;
  company_name: string;
  trainee_name_ar: string;
  trainee_name_en: string | null;
  phone: string | null;
  national_id_file_path: string | null;
  national_id_file_name: string | null;
  status: string;
  created_at: string;
  certificates: CertRow[];
}

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("trainees")
      .select("*, certificates(*)")
      .order("created_at", { ascending: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const company = req.nextUrl.searchParams.get("company") || "all";
    const trainees = ((data || []) as TraineeRow[]).filter(
      (t) => company === "all" || canonicalCompany(t.company_name) === company
    );
    const tag = companyFileTag(company);

    const lines: string[] = [
      `${tag} – Trainee Register,,,,,,,,,,,,,,`,
      '"Training records registered through Black Gold Training Institute (BGTI). Source: Manar & Tawakkalna/Absher Trainee Submissions.",,,,,,,,,,,,,,',
      ",,,,,,,,,,,,,,",
      "#,Company Name,id,Trainee Name (English),Trainee Name (Arabic),Course / Program Name,Training Category,Phone,Submission Date,National ID File,Current Training Status,الشهادة,ملف الشهادة,رقم الشهادة,الحالة",
    ];

    let rowNumber = 1;
    for (const t of trainees) {
      const idZipPath = t.national_id_file_name
        ? `${t.national_id}\\الهوية الوطنية - ${t.national_id}.${getFileExtension(t.national_id_file_name)}`
        : "";
      const subDate = t.created_at ? t.created_at.slice(0, 10) : "";
      const statusAr =
        t.status === "approved"
          ? "معتمد"
          : t.status === "needs_review"
            ? "يحتاج مراجعة"
            : "قيد المراجعة";

      if (!t.certificates || t.certificates.length === 0) {
        lines.push(
          [
            rowNumber++,
            canonicalCompany(t.company_name),
            t.national_id,
            t.trainee_name_en || "",
            t.trainee_name_ar,
            "",
            "Manar Certificate",
            t.phone || "",
            subDate,
            idZipPath,
            "Pending",
            "غير متوفرة",
            "",
            "",
            statusAr,
          ]
            .map(csvEscape)
            .join(",")
        );
      } else {
        t.certificates.forEach((c, idx) => {
          const ext = getFileExtension(c.file_name);
          const safeCourse = sanitizeSegment(c.course_name) || `شهادة-${idx + 1}`;
          const certZipPath = `${t.national_id}\\${t.national_id} - ${safeCourse} - ${idx + 1}.${ext}`;

          lines.push(
            [
              rowNumber++,
              canonicalCompany(t.company_name),
              t.national_id,
              t.trainee_name_en || "",
              t.trainee_name_ar,
              c.course_name,
              "Manar Certificate",
              t.phone || "",
              subDate,
              idZipPath,
              "Completed",
              "متوفرة",
              certZipPath,
              c.certificate_number || "من المرفق",
              statusAr,
            ]
              .map(csvEscape)
              .join(",")
          );
        });
      }
    }

    // UTF-8 BOM so Microsoft Excel displays Arabic text properly
    const csvContent = "\uFEFF" + lines.join("\r\n");

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="BGTI-${tag}-Trainees-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  } catch (err) {
    console.error("Export CSV error:", err);
    return NextResponse.json({ error: "تعذر تصدير ملف البيانات." }, { status: 500 });
  }
}
