import { NextRequest, NextResponse } from "next/server";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";
import { normalizeDigits } from "@/lib/utils";
import { loadCompanies } from "@/lib/companies-server";
import { isValidSaPhone, normalizeSaPhone } from "@/lib/phone";
import { checkTraineeAccess } from "@/lib/trainee-access";
import { rosterCompany } from "@/lib/open-roster";
import { STATEMENT_SOURCE } from "@/lib/statements";

interface FileRef {
  path: string;
  name: string;
}

function validRef(ref: unknown, nationalId: string): ref is FileRef {
  if (!ref || typeof ref !== "object") return false;
  const r = ref as FileRef;
  return (
    typeof r.path === "string" &&
    typeof r.name === "string" &&
    r.path.startsWith(`${nationalId}/`) &&
    !r.path.includes("..") &&
    r.name.length > 0
  );
}

// يستقبل بيانات صغيرة (JSON) فقط — الملفات رُفعت مسبقاً مباشرة إلى Supabase.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    const nationalId = normalizeDigits(String(body?.national_id || "")).replace(/\D/g, "");
    const traineeNameAr = String(body?.trainee_name_ar || "").trim();
    const traineeNameEn = String(body?.trainee_name_en || "").trim();
    const rawPhone = String(body?.phone || "").trim();
    if (!rawPhone) {
      return NextResponse.json({ error: "رقم الجوال مطلوب." }, { status: 400 });
    }
    if (!isValidSaPhone(rawPhone)) {
      return NextResponse.json({ error: "رقم الجوال غير صالح." }, { status: 400 });
    }
    const phone = normalizeSaPhone(rawPhone);
    const supabase = getSupabaseAdmin();

    // الشركة يختارها المتدرب من قائمة الشركات المفعّلة
    const { companies } = await loadCompanies(supabase);
    const requested = String(body?.company_name || "").trim();
    const companyName = companies.find((c) => c.active && c.name === requested)?.name;
    if (!companyName) {
      return NextResponse.json({ error: "اختر الشركة من القائمة." }, { status: 400 });
    }

    if (!/^[12]\d{9}$/.test(nationalId)) {
      return NextResponse.json(
        { error: "رقم الهوية الوطنية يجب أن يتكون من 10 أرقام صحيحة." },
        { status: 400 }
      );
    }
    const access = await checkTraineeAccess(supabase, nationalId, companyName);
    if (!access.ok) {
      return NextResponse.json({ error: access.message }, { status: 403 });
    }
    if (traineeNameAr.length < 3) {
      return NextResponse.json({ error: "يرجى إدخال الاسم الكامل بالعربية." }, { status: 400 });
    }

    const idFile: FileRef | null = body?.id_file || null;
    const certs: unknown[] = Array.isArray(body?.certs) ? body.certs : [];
    // الهوية اختيارية
    if (idFile && !validRef(idFile, nationalId)) {
      return NextResponse.json({ error: "ملف الهوية غير صالح." }, { status: 400 });
    }
    // الشهادات اختيارية
    if (!certs.every((c) => validRef(c, nationalId))) {
      return NextResponse.json({ error: "ملفات الشهادات غير صالحة." }, { status: 400 });
    }
    const certRefs = certs as FileRef[];

    // تأكد أن الملفات رُفعت فعلاً
    const { data: listed, error: listError } = await supabase.storage
      .from(BUCKET_NAME)
      .list(nationalId, { limit: 1000 });
    if (listError) {
      console.error("List error:", listError);
      return NextResponse.json({ error: "تعذر التحقق من الملفات المرفوعة." }, { status: 500 });
    }
    const existing = new Set((listed || []).map((f) => `${nationalId}/${f.name}`));
    for (const ref of [...(idFile ? [idFile] : []), ...certRefs]) {
      if (!existing.has(ref.path)) {
        return NextResponse.json(
          { error: "لم يكتمل رفع أحد الملفات. أعد المحاولة." },
          { status: 400 }
        );
      }
    }

    // سجل أنشأته الإدارة لإفادة فقط يصبح إرسالاً من البوابة
    const { data: previous } = await supabase
      .from("trainees")
      .select("*")
      .eq("national_id", nationalId)
      .maybeSingle();

    const { data: trainee, error: traineeError } = await supabase
      .from("trainees")
      .upsert(
        {
          national_id: nationalId,
          company_name: rosterCompany(nationalId) || companyName,
          trainee_name_ar: traineeNameAr,
          trainee_name_en: traineeNameEn || null,
          phone: phone || null,
          // بدون ملف هوية: لا نرسل الحقلين حتى يبقى الملف المحفوظ سابقاً
          ...(idFile
            ? { national_id_file_path: idFile.path, national_id_file_name: idFile.name }
            : {}),
          ...(previous?.source === STATEMENT_SOURCE ? { source: "portal" } : {}),
          status: "pending",
        },
        { onConflict: "national_id" }
      )
      .select("id")
      .single();

    if (traineeError || !trainee) {
      console.error("Trainee upsert error:", traineeError);
      return NextResponse.json(
        { error: "تعذر حفظ بيانات المتدرب في قاعدة البيانات." },
        { status: 500 }
      );
    }

    const rows = certRefs.map((c, i) => ({
      trainee_id: trainee.id,
      course_name: c.name.replace(/\.[^.]+$/, "").slice(0, 120) || `شهادة ${i + 1}`,
      certificate_number: null,
      file_path: c.path,
      file_name: c.name,
    }));

    const { error: certsError } =
      rows.length > 0 ? await supabase.from("certificates").insert(rows) : { error: null };
    if (certsError) {
      console.error("Certs insert error:", certsError);
      return NextResponse.json(
        { error: "تعذر تسجيل الشهادات في قاعدة البيانات." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      national_id: nationalId,
      certificates_count: rows.length,
    });
  } catch (err) {
    console.error("Submit error:", err);
    return NextResponse.json({ error: "حدث خطأ غير متوقع. حاول مرة أخرى." }, { status: 500 });
  }
}
