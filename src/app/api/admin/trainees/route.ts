import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("trainees")
      .select(
        `
        *,
        certificates (*)
      `
      )
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // قائمة المتدربين المطلوبين (إن وُجد الجدول)
    const { data: roster, error: rosterError } = await supabase
      .from("roster")
      .select("national_id, name_ar, group_name")
      .order("group_name", { ascending: true })
      .order("name_ar", { ascending: true });

    return NextResponse.json({
      trainees: data || [],
      roster: rosterError ? [] : roster || [],
      rosterEnabled: !rosterError && (roster || []).length > 0,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "خطأ في الخادم";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const id = String(body?.id || "");
    const status = body?.status ? String(body.status) : undefined;
    const notes = body?.notes !== undefined ? String(body.notes) : undefined;

    if (!id) {
      return NextResponse.json({ error: "معرف المتدرب مطلوب." }, { status: 400 });
    }

    const updates: Record<string, string> = {};
    if (status && ["pending", "approved", "needs_review"].includes(status)) {
      updates.status = status;
    }
    if (notes !== undefined) {
      updates.notes = notes;
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase
      .from("trainees")
      .update(updates)
      .eq("id", id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "معرف المتدرب مطلوب." }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    // Fetch file paths to delete from storage
    const { data: trainee } = await supabase
      .from("trainees")
      .select("national_id_file_path, certificates(file_path)")
      .eq("id", id)
      .single();

    if (trainee) {
      const paths: string[] = [];
      if (trainee.national_id_file_path) paths.push(trainee.national_id_file_path);
      const certs = (trainee.certificates as { file_path: string }[]) || [];
      for (const c of certs) {
        if (c.file_path) paths.push(c.file_path);
      }
      if (paths.length > 0) {
        await supabase.storage.from(BUCKET_NAME).remove(paths);
      }
    }

    const { error } = await supabase.from("trainees").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "تعذر حذف السجل." }, { status: 500 });
  }
}
