import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";
import { getFileExtension } from "@/lib/utils";

const ALLOWED_EXT = new Set(["pdf", "png", "jpg", "jpeg", "webp"]);
const MAX_PER_CALL = 100;

// روابط رفع موقّعة لاستيراد الشهادات بالجملة (للمشرف فقط).
export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const items: { national_id: string; file_name: string }[] = Array.isArray(body?.items)
      ? body.items
      : [];
    if (items.length === 0 || items.length > MAX_PER_CALL) {
      return NextResponse.json({ error: "عدد الملفات غير صالح." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    const ts = Date.now();
    const out: { path: string; token: string }[] = [];

    for (let i = 0; i < items.length; i++) {
      const id = String(items[i]?.national_id || "");
      const ext = getFileExtension(String(items[i]?.file_name || ""));
      if (!/^[12]\d{9}$/.test(id) || !ALLOWED_EXT.has(ext)) {
        return NextResponse.json({ error: "بيانات ملف غير صالحة." }, { status: 400 });
      }
      const path = `${id}/cert-imp-${ts}-${i + 1}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUploadUrl(path);
      if (error || !data) {
        return NextResponse.json(
          { error: error?.message || "تعذر إنشاء رابط الرفع." },
          { status: 500 }
        );
      }
      out.push({ path: data.path, token: data.token });
    }
    return NextResponse.json({ items: out });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 400 });
  }
}
