import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { BUCKET_NAME, getSupabaseAdmin } from "@/lib/supabase";
import { loadRoster } from "@/lib/roster";
import { onlyCerts } from "@/lib/statements";

interface Entry {
  national_id: string;
  course_name: string;
  file_path: string;
  file_name: string;
}

// يربط الشهادات المرفوعة بمتدربيها. إن لم يكن للمتدرب سجل يُنشأ من قوائم الشركات.
export async function POST(req: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
  }
  try {
    const body = await req.json();
    const entries: Entry[] = Array.isArray(body?.entries) ? body.entries : [];
    if (entries.length === 0 || entries.length > 200) {
      return NextResponse.json({ error: "عدد غير صالح." }, { status: 400 });
    }

    const clean: Entry[] = [];
    for (const e of entries) {
      const id = String(e?.national_id || "");
      const path = String(e?.file_path || "");
      if (!/^[12]\d{9}$/.test(id) || !path.startsWith(`${id}/`) || path.includes("..")) {
        return NextResponse.json({ error: "بيانات غير صالحة." }, { status: 400 });
      }
      clean.push({
        national_id: id,
        course_name: String(e.course_name || "").trim().slice(0, 120) || "شهادة",
        file_path: path,
        file_name: String(e.file_name || "").slice(0, 200) || "certificate",
      });
    }

    const supabase = getSupabaseAdmin();
    const roster = await loadRoster(supabase);
    const rosterById = new Map(roster.map((r) => [r.national_id, r]));

    // الملفات يجب أن تكون مرفوعة فعلاً
    const ids = [...new Set(clean.map((c) => c.national_id))];
    const existingFiles = new Set<string>();
    for (const id of ids) {
      const { data, error } = await supabase.storage.from(BUCKET_NAME).list(id, { limit: 1000 });
      if (error) {
        return NextResponse.json({ error: "تعذر التحقق من الملفات." }, { status: 500 });
      }
      for (const f of data || []) existingFiles.add(`${id}/${f.name}`);
    }

    const failed: { national_id: string; reason: string }[] = [];
    let saved = 0;
    let created = 0;
    let skipped = 0;

    for (const id of ids) {
      const mine = clean.filter((c) => c.national_id === id);
      if (mine.some((c) => !existingFiles.has(c.file_path))) {
        failed.push({ national_id: id, reason: "لم يكتمل رفع الملف" });
        continue;
      }

      let traineeId: string | null = null;
      const { data: found } = await supabase
        .from("trainees")
        .select("id")
        .eq("national_id", id)
        .maybeSingle();

      if (found) {
        traineeId = found.id as string;
      } else {
        const r = rosterById.get(id);
        if (!r) {
          failed.push({ national_id: id, reason: "غير موجود في قوائم الشركات" });
          continue;
        }
        const { data: ins, error: insError } = await supabase
          .from("trainees")
          .insert({
            national_id: id,
            company_name: r.company,
            trainee_name_ar: r.name_ar,
            phone: r.phone || null,
            source: "import",
            status: "pending",
          })
          .select("id")
          .single();
        if (insError || !ins) {
          console.error("import trainee insert:", insError);
          failed.push({ national_id: id, reason: "تعذر إنشاء سجل المتدرب" });
          continue;
        }
        traineeId = ins.id as string;
        created++;
      }

      // حماية من التكرار: شهادة بنفس اسم الدورة موجودة للمتدرب → لا تُضاف
      let toInsert = mine;
      if (found) {
        const { data: have } = await supabase
          .from("certificates")
          .select("course_name, file_path")
          .eq("trainee_id", traineeId);
        const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
        const haveSet = new Set(onlyCerts(have).map((h) => norm(String(h.course_name || ""))));
        const dupes = mine.filter((c) => haveSet.has(norm(c.course_name)));
        if (dupes.length > 0) {
          await supabase.storage.from(BUCKET_NAME).remove(dupes.map((d) => d.file_path));
          skipped += dupes.length;
          toInsert = mine.filter((c) => !haveSet.has(norm(c.course_name)));
        }
        if (toInsert.length === 0) continue;
      }

      const { error: certError } = await supabase.from("certificates").insert(
        toInsert.map((c) => ({
          trainee_id: traineeId,
          course_name: c.course_name,
          certificate_number: null,
          file_path: c.file_path,
          file_name: c.file_name,
        }))
      );
      if (certError) {
        console.error("import cert insert:", certError);
        failed.push({ national_id: id, reason: "تعذر حفظ الشهادات" });
        continue;
      }
      saved += toInsert.length;
    }

    return NextResponse.json({ saved, created, skipped, failed });
  } catch (err) {
    console.error("import-commit error:", err);
    return NextResponse.json({ error: "طلب غير صالح." }, { status: 400 });
  }
}
