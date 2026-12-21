import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { isValidSaPhone, normalizeSaPhone } from "@/lib/phone";

// تحديث رقم جوال متدرب (يُستخدم لزر الواتساب في قائمة من لم يرسل)
export async function PATCH(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const nationalId = String(body?.national_id || "").replace(/\D/g, "");
  const phone = normalizeSaPhone(body?.phone);
  if (!/^[12]\d{9}$/.test(nationalId)) {
    return NextResponse.json({ error: "رقم الهوية غير صالح." }, { status: 400 });
  }
  if (!isValidSaPhone(phone)) {
    return NextResponse.json(
      { error: "رقم الجوال غير صالح. اكتبه بصيغة 05xxxxxxxx (ولا ينتهي بـ 000)." },
      { status: 400 }
    );
  }
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("contact_overrides")
    .upsert({ national_id: nationalId, phone, updated_at: new Date().toISOString() });
  if (error) {
    const missing = /relation .*contact_overrides|schema cache/i.test(error.message);
    return NextResponse.json(
      {
        error: missing
          ? "جدول الأرقام غير موجود. شغّل ملف supabase/migrations/2026-12-21-multi-company.sql في Supabase أولاً."
          : error.message,
      },
      { status: 500 }
    );
  }
  // إن كان المتدرب أرسل سابقاً، حدّث رقمه في سجله أيضاً
  await supabase.from("trainees").update({ phone }).eq("national_id", nationalId);
  return NextResponse.json({ success: true, phone });
}
