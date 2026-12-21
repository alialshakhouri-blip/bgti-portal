import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadCompanies } from "@/lib/companies-server";

const NO_TABLE =
  "جدول الشركات غير موجود. شغّل ملف supabase/migrations/2026-12-21-multi-company.sql في Supabase أولاً.";

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }
  const result = await loadCompanies(getSupabaseAdmin());
  return NextResponse.json(result);
}

// إضافة شركة جديدة تظهر في نموذج التسجيل
export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const name = String(body?.name || "").replace(/\s+/g, " ").trim();
  if (name.length < 2 || name.length > 80) {
    return NextResponse.json({ error: "اكتب اسم الشركة (2 إلى 80 حرفاً)." }, { status: 400 });
  }
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("companies")
    .upsert({ name, active: true }, { onConflict: "name" })
    .select("id, name, active, sort_order")
    .single();
  if (error) {
    const missing = /relation .*companies|schema cache/i.test(error.message);
    return NextResponse.json({ error: missing ? NO_TABLE : error.message }, { status: 500 });
  }
  return NextResponse.json({ company: data });
}

// إظهار/إخفاء شركة في نموذج التسجيل
export async function PATCH(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  const id = String(body?.id || "");
  if (!id || typeof body?.active !== "boolean") {
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 400 });
  }
  const { error } = await getSupabaseAdmin()
    .from("companies")
    .update({ active: body.active })
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
