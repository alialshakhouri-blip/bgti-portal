// استيراد شهادات شركة (مثل هونداي) إلى البوابة بنفس أسلوب رفع المتدربين:
// كل متدرب سجل في جدول trainees، وكل شهادة ملف في مجلد رقم هويته داخل
// trainee-documents وسطر في جدول certificates.
//
// الاستخدام (من مجلد المشروع، بعد تشغيل supabase/migrations/2026-12-21-multi-company.sql):
//   node scripts/import-company.mjs "<مسار ملف manifest.json>" --dry-run
//   node scripts/import-company.mjs "<مسار ملف manifest.json>"
//
// يقرأ NEXT_PUBLIC_SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY من .env.local.
// آمن لإعادة التشغيل: يستبدل شهادات الاستيراد السابقة للمتدرب نفسه فقط،
// ولا يلمس أي متدرب مسجل باسم شركة أخرى (يطبعه في قائمة التعارضات).

import { createClient } from "@supabase/supabase-js";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const BUCKET = "trainee-documents";
const args = process.argv.slice(2);
const manifestPath = args.find((a) => !a.startsWith("--"));
const dryRun = args.includes("--dry-run");

if (!manifestPath) {
  console.error('الاستخدام: node scripts/import-company.mjs "<manifest.json>" [--dry-run]');
  process.exit(1);
}

function loadEnv(file) {
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnv(path.resolve(".env.local"));
loadEnv(path.resolve(".env"));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("ضع NEXT_PUBLIC_SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY في ملف .env.local");
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const company = manifest.company;
const tag = manifest.file_tag; // يدخل في أسماء الملفات المرفوعة لتمييزها
const baseDir = path.dirname(path.resolve(manifestPath));
if (!company || !tag || !Array.isArray(manifest.trainees)) {
  console.error("ملف manifest غير صالح (company, file_tag, trainees).");
  process.exit(1);
}

// تأكد من وجود كل الملفات قبل البدء
const missingFiles = [];
for (const t of manifest.trainees)
  for (const c of t.certificates) {
    c.abs = path.resolve(baseDir, c.file);
    if (!existsSync(c.abs)) missingFiles.push(c.abs);
  }
if (missingFiles.length) {
  console.error(`ملفات غير موجودة (${missingFiles.length}):\n` + missingFiles.join("\n"));
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: existingRows, error: exErr } = await supabase
  .from("trainees")
  .select("id, national_id, company_name, source, certificates(id, file_path)");
if (exErr) {
  console.error("تعذر قراءة المتدربين:", exErr.message);
  console.error("هل شغّلت ملف migrations/2026-12-21-multi-company.sql؟");
  process.exit(1);
}
const existing = new Map(existingRows.map((t) => [t.national_id, t]));

const conflicts = [];
let traineesDone = 0;
let certsDone = 0;

for (const t of manifest.trainees) {
  const prev = existing.get(t.national_id);
  if (prev && prev.company_name !== company) {
    conflicts.push(`${t.national_id} مسجل باسم «${prev.company_name}» — لم يُستورد`);
    continue;
  }
  const prefix = `${t.national_id}/${tag}-`;
  const oldCerts = (prev?.certificates || []).filter((c) => c.file_path.startsWith(prefix));

  console.log(
    `${dryRun ? "[تجربة] " : ""}${t.national_id}  ${t.name_ar}  — ${t.certificates.length} شهادة` +
      (prev ? " (تحديث)" : " (جديد)")
  );
  if (dryRun) {
    traineesDone++;
    certsDone += t.certificates.length;
    continue;
  }

  const { data: row, error: upErr } = await supabase
    .from("trainees")
    .upsert(
      {
        national_id: t.national_id,
        company_name: company,
        trainee_name_ar: t.name_ar,
        trainee_name_en: t.name_en || null,
        phone: t.phone || null,
        email: t.email || null,
        notes: t.notes || null,
        source: "import",
        ...(prev ? {} : { status: "pending" }),
      },
      { onConflict: "national_id" }
    )
    .select("id")
    .single();
  if (upErr || !row) {
    console.error("  خطأ في حفظ المتدرب:", upErr?.message);
    continue;
  }

  // استبدال شهادات الاستيراد السابقة لهذا المتدرب
  if (oldCerts.length) {
    await supabase.from("certificates").delete().in("id", oldCerts.map((c) => c.id));
    await supabase.storage.from(BUCKET).remove(oldCerts.map((c) => c.file_path));
  }

  const rows = [];
  for (let i = 0; i < t.certificates.length; i++) {
    const c = t.certificates[i];
    const ext = path.extname(c.abs).slice(1).toLowerCase() || "pdf";
    const storagePath = `${prefix}${i + 1}.${ext}`;
    const { error: upFileErr } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, readFileSync(c.abs), {
        upsert: true,
        contentType: ext === "pdf" ? "application/pdf" : `image/${ext}`,
      });
    if (upFileErr) {
      console.error(`  تعذر رفع ${path.basename(c.abs)}:`, upFileErr.message);
      continue;
    }
    rows.push({
      trainee_id: row.id,
      course_name: c.course_name,
      certificate_number: c.certificate_number || null,
      start_date: c.start_date || null,
      file_path: storagePath,
      file_name: path.basename(c.abs),
    });
  }
  if (rows.length) {
    const { error: insErr } = await supabase.from("certificates").insert(rows);
    if (insErr) console.error("  خطأ في تسجيل الشهادات:", insErr.message);
    else certsDone += rows.length;
  }
  traineesDone++;
}

console.log(
  `\n${dryRun ? "تجربة فقط — لم يُرفع شيء. " : ""}المتدربون: ${traineesDone}، الشهادات: ${certsDone}`
);
if (conflicts.length) console.log(`\nتعارضات (${conflicts.length}):\n` + conflicts.join("\n"));
