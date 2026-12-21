import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { normalizeDigits } from "@/lib/utils";
import { checkTraineeAccess } from "@/lib/trainee-access";

// تحقق مبكر في النموذج: هل رقم الهوية مسجل في قائمة الشركة المختارة؟
// يرجع نعم/لا فقط، بدون أي بيانات شخصية.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const nationalId = normalizeDigits(String(body?.national_id || "")).replace(/\D/g, "");
    const company = String(body?.company_name || "").trim();
    if (!/^[12]\d{9}$/.test(nationalId) || !company) {
      return NextResponse.json({ ok: false, error: "بيانات غير مكتملة." }, { status: 400 });
    }
    const result = await checkTraineeAccess(getSupabaseAdmin(), nationalId, company);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.message }, { status: 403 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("check-id error:", err);
    return NextResponse.json({ ok: false, error: "تعذر التحقق. حاول مرة أخرى." }, { status: 500 });
  }
}
