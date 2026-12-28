import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";
import { loadRoster } from "@/lib/roster";
import { canonicalCompany } from "@/lib/company";
import { getFileExtension } from "@/lib/utils";
import { STATEMENT_PREFIX, STATEMENT_SOURCE, isStatement } from "@/lib/statements";

// رفع الإفادات وحذفها (للمشرف فقط).
// الرفع على خطوتين: POST يعطي رابط رفع موقّعاً، ثم PUT يسجّل الملف.

const ALLOWED_EXT = new Set(["pdf", "png", "jpg", "jpeg", "webp"]);
const unauthorized = () => NextResponse.json({ error: "غير مصرح." }, { status: 401 });
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) return unauthorized();
  try {
    const body = await req.json();
    const id = String(body?.national_id || "");
    const ext = getFileExtension(String(body?.file_name || ""));
    if (!/^[12]\d{9}$/.test(id)) return bad("رقم الهوية غير صالح.");
    if (!ALLOWED_EXT.has(ext)) return bad("نوع الملف غير مدعوم. المسموح: PDF أو صورة.");

    const path = `${id}/${STATEMENT_PREFIX}${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
    const { data, error } = await getSupabaseAdmin()
      .storage.from(BUCKET_NAME)
      .createSignedUploadUrl(path);
    if (error || !data) return bad(error?.message || "تعذر إنشاء رابط الرفع.", 500);
    return NextResponse.json({ path: data.path, token: data.token });
  } catch (err) {
    console.error("statements upload-url:", err);
    return bad("تعذر تجهيز الرفع.", 500);
  }
}

export async function PUT(req: NextRequest) {
  if (!(await isAdminAuthenticated())) return unauthorized();
  try {
    const body = await req.json();
    const id = String(body?.national_id || "");
    const path = String(body?.path || "");
    const company = canonicalCompany(String(body?.company_name || ""));
    const fileName = String(body?.file_name || "").slice(0, 200) || "statement";
    if (
      !/^[12]\d{9}$/.test(id) ||
      !path.startsWith(`${id}/${STATEMENT_PREFIX}`) ||
      path.includes("..")
    ) {
      return bad("بيانات غير صالحة.");
    }

    const supabase = getSupabaseAdmin();
    const { data: files, error: listError } = await supabase.storage
      .from(BUCKET_NAME)
      .list(id, { limit: 1000 });
    if (listError) return bad("تعذر التحقق من الملف.", 500);
    if (!(files || []).some((f) => `${id}/${f.name}` === path)) return bad("لم يكتمل رفع الملف.");

    const { data: found, error: findError } = await supabase
      .from("trainees")
      .select("id")
      .eq("national_id", id)
      .maybeSingle();
    if (findError) return bad(findError.message, 500);

    let traineeId = found?.id as string | undefined;
    if (!traineeId) {
      // متدرب في القائمة لم يرسل بعد: سجل لحمل الإفادة، ولا يُحسب «أرسل»
      const person = (await loadRoster(supabase)).find(
        (r) => r.national_id === id && r.company === company
      );
      if (!person) return bad("المتدرب غير موجود في قائمة الشركة.");
      const { data: ins, error: insError } = await supabase
        .from("trainees")
        .insert({
          national_id: id,
          company_name: person.company,
          trainee_name_ar: person.name_ar,
          phone: person.phone || null,
          source: STATEMENT_SOURCE,
          status: "pending",
        })
        .select("id")
        .single();
      if (insError || !ins) {
        console.error("statement trainee insert:", insError);
        return bad("تعذر إنشاء سجل المتدرب.", 500);
      }
      traineeId = ins.id as string;
    }

    const { error } = await supabase.from("certificates").insert({
      trainee_id: traineeId,
      course_name: fileName.replace(/\.[^.]+$/, "").slice(0, 120) || "إفادة",
      certificate_number: null,
      file_path: path,
      file_name: fileName,
    });
    if (error) {
      console.error("statement insert:", error);
      return bad("تعذر حفظ الإفادة.", 500);
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("statements commit:", err);
    return bad("طلب غير صالح.");
  }
}

// يحذف إفادة فقط، ولا يمس الشهادات.
export async function DELETE(req: NextRequest) {
  if (!(await isAdminAuthenticated())) return unauthorized();
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return bad("معرف الإفادة مطلوب.");
  try {
    const supabase = getSupabaseAdmin();
    const { data: row, error: findError } = await supabase
      .from("certificates")
      .select("file_path")
      .eq("id", id)
      .maybeSingle();
    if (findError) return bad(findError.message, 500);
    if (!row || !isStatement(row)) return bad("الإفادة غير موجودة.", 404);
    const { error } = await supabase.from("certificates").delete().eq("id", id);
    if (error) return bad(error.message, 500);
    await supabase.storage.from(BUCKET_NAME).remove([row.file_path]);
    return NextResponse.json({ success: true });
  } catch {
    return bad("تعذر الحذف.", 500);
  }
}
