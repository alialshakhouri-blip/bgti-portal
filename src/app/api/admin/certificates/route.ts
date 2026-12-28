import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";

// حذف ملف واحد (شهادة) دون حذف سجل المتدرب
export async function DELETE(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id") || "";
  if (!id) {
    return NextResponse.json({ error: "معرف الملف مطلوب." }, { status: 400 });
  }

  const supabase = getSupabaseAdmin();
  const { data: cert, error: findError } = await supabase
    .from("certificates")
    .select("file_path")
    .eq("id", id)
    .maybeSingle();
  if (findError || !cert) {
    return NextResponse.json({ error: "الملف غير موجود." }, { status: 404 });
  }

  const { error } = await supabase.from("certificates").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (cert.file_path) {
    await supabase.storage.from(BUCKET_NAME).remove([cert.file_path]);
  }
  return NextResponse.json({ success: true });
}
