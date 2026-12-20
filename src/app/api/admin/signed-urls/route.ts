import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";

// روابط تنزيل مؤقتة (10 دقائق) لدفعة من الملفات — للمشرف فقط.
export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const paths: string[] = Array.isArray(body?.paths)
      ? body.paths.map((p: unknown) => String(p)).slice(0, 200)
      : [];
    if (paths.length === 0 || paths.some((p) => p.includes(".."))) {
      return NextResponse.json({ error: "مسارات غير صالحة." }, { status: 400 });
    }
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrls(paths, 600);
    if (error || !data) {
      return NextResponse.json({ error: error?.message || "تعذر إنشاء الروابط." }, { status: 500 });
    }
    return NextResponse.json({
      urls: data
        .filter((d) => d.signedUrl && d.path)
        .map((d) => ({ path: d.path as string, url: d.signedUrl })),
    });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 400 });
  }
}
