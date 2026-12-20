import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  const filePath = req.nextUrl.searchParams.get("path");
  const download = req.nextUrl.searchParams.get("download") === "1";

  if (!filePath || filePath.includes("..")) {
    return NextResponse.json({ error: "مسار غير صالح." }, { status: 400 });
  }

  try {
    // تحويل إلى رابط موقّع مؤقت: الملف يُخدَّم مباشرة من Supabase
    // فلا يتأثر بحد 4.5MB لاستجابات Vercel.
    const supabase = getSupabaseAdmin();
    const fileName = filePath.split("/").pop() || "document";
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .createSignedUrl(filePath, 120, download ? { download: fileName } : undefined);

    if (error || !data?.signedUrl) {
      return NextResponse.json({ error: "الملف غير موجود." }, { status: 404 });
    }

    return NextResponse.redirect(data.signedUrl, 302);
  } catch {
    return NextResponse.json({ error: "تعذر تحميل الملف." }, { status: 500 });
  }
}
