import { NextRequest, NextResponse } from "next/server";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";
import { getFileExtension, normalizeDigits } from "@/lib/utils";
import { checkTraineeAccess } from "@/lib/trainee-access";

const ALLOWED_EXT = new Set(["pdf", "png", "jpg", "jpeg", "webp", "heic", "heif"]);
const MAX_CERTS = 20;

// يُصدر روابط رفع موقّعة حتى يرفع المتصفح الملفات مباشرة إلى Supabase
// (تجاوز حد 4.5MB في Vercel).
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const nationalId = normalizeDigits(String(body?.national_id || "")).replace(/\D/g, "");
    const idFileName = String(body?.id_file_name || "");
    const certNames: string[] = Array.isArray(body?.cert_file_names)
      ? body.cert_file_names.map((n: unknown) => String(n))
      : [];

    if (!/^[12]\d{9}$/.test(nationalId)) {
      return NextResponse.json({ error: "رقم الهوية يجب أن يتكون من 10 أرقام." }, { status: 400 });
    }
    // الهوية والشهادات اختيارية
    if (certNames.length > MAX_CERTS) {
      return NextResponse.json({ error: "عدد الشهادات كبير جداً." }, { status: 400 });
    }

    const all = [...(idFileName ? [idFileName] : []), ...certNames];
    for (const name of all) {
      if (!ALLOWED_EXT.has(getFileExtension(name))) {
        return NextResponse.json(
          { error: "نوع الملف غير مدعوم. المسموح: PDF أو صورة." },
          { status: 400 }
        );
      }
    }

    const supabase = getSupabaseAdmin();

    // لا روابط رفع إلا لرقم هوية مسجل في قائمة الشركة
    const access = await checkTraineeAccess(
      supabase,
      nationalId,
      String(body?.company_name || "").trim()
    );
    if (!access.ok) {
      return NextResponse.json({ error: access.message }, { status: 403 });
    }

    const ts = Date.now();

    const makeUrl = async (path: string) => {
      const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUploadUrl(path);
      if (error || !data) throw new Error(error?.message || "تعذر إنشاء رابط الرفع.");
      return { path: data.path, token: data.token };
    };

    const idItem = idFileName
      ? await makeUrl(`${nationalId}/national-id-${ts}.${getFileExtension(idFileName)}`)
      : null;
    const certItems = [];
    for (let i = 0; i < certNames.length; i++) {
      certItems.push(
        await makeUrl(`${nationalId}/cert-${ts}-${i + 1}.${getFileExtension(certNames[i])}`)
      );
    }

    return NextResponse.json({ id: idItem, certs: certItems });
  } catch (err) {
    console.error("upload-url error:", err);
    return NextResponse.json({ error: "تعذر تجهيز الرفع. حاول مرة أخرى." }, { status: 500 });
  }
}
