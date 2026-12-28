"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileUp, Loader2, CheckCircle2, AlertCircle, Upload } from "lucide-react";
import { BUCKET_NAME } from "@/lib/bucket";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { compressFile } from "@/lib/compress";
import { courseFromPath, idFromFileName, idFromText } from "@/lib/cert-parse";
import { onlyCerts } from "@/lib/statements";

interface RosterItem {
  national_id: string;
  name_ar: string;
  company: string;
}
interface TraineeLite {
  national_id: string;
  trainee_name_ar: string;
  company_name: string;
  certificates: { file_name: string; file_path: string; course_name?: string }[];
}

type RowStatus = "ok" | "dup" | "nomatch" | "noid" | "conflict";

interface Row {
  key: string;
  path: string; // المسار داخل ZIP أو اسم الملف
  name: string; // اسم الملف فقط
  getBlob: () => Promise<Blob>;
  id: string | null;
  course: string;
  who: string;
  company: string;
  status: RowStatus;
  include: boolean;
}

const STATUS_LABEL: Record<RowStatus, string> = {
  ok: "جاهز",
  dup: "مكرر (موجود مسبقاً)",
  nomatch: "الهوية غير موجودة في القوائم",
  noid: "تعذّر قراءة رقم الهوية",
  conflict: "تعارض: الهوية داخل الشهادة تختلف عن اسم الملف",
};

const isPdf = (n: string) => /\.pdf$/i.test(n);
const isImg = (n: string) => /\.(png|jpe?g|webp)$/i.test(n);
const isZip = (n: string) => /\.zip$/i.test(n);

export default function BulkImportPage() {
  const [authState, setAuthState] = useState<"checking" | "no" | "yes">("checking");
  const [roster, setRoster] = useState<RosterItem[]>([]);
  const [trainees, setTrainees] = useState<TraineeLite[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [rows, setRows] = useState<Row[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState("");
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<{
    saved: number;
    created: number;
    skipped?: number;
    failed: { national_id: string; reason: string }[];
  } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const a = await fetch("/api/admin/auth").then((r) => r.json());
      if (!a.authenticated) {
        setAuthState("no");
        return;
      }
      setAuthState("yes");
      const res = await fetch("/api/admin/trainees");
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data.error || "تعذر جلب البيانات.");
        return;
      }
      setRoster(data.roster || []);
      setTrainees(data.trainees || []);
    } catch {
      setLoadError("تعذر الاتصال بالخادم.");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rosterById = useMemo(() => new Map(roster.map((r) => [r.national_id, r])), [roster]);
  const traineeById = useMemo(
    () => new Map(trainees.map((t) => [t.national_id, t])),
    [trainees]
  );
  const known = useMemo(() => {
    const s = new Set<string>(roster.map((r) => r.national_id));
    for (const t of trainees) s.add(t.national_id);
    return s;
  }, [roster, trainees]);

  const analyze = async (files: File[]) => {
    setResult(null);
    setAnalyzing(true);
    try {
      type Item = { path: string; name: string; getBlob: () => Promise<Blob> };
      const items: Item[] = [];

      for (const f of files) {
        if (isZip(f.name)) {
          setProgress(`فتح ${f.name}...`);
          const JSZip = (await import("jszip")).default;
          const zip = await JSZip.loadAsync(f);
          zip.forEach((relPath, entry) => {
            if (entry.dir) return;
            const name = relPath.split(/[\\/]/).pop() || relPath;
            if (!isPdf(name) && !isImg(name)) return;
            items.push({ path: relPath, name, getBlob: () => entry.async("blob") });
          });
        } else if (isPdf(f.name) || isImg(f.name)) {
          items.push({ path: f.name, name: f.name, getBlob: async () => f });
        }
      }

      const out: Row[] = [];
      const seen = new Set<string>();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (i % 10 === 0) setProgress(`تحليل الشهادات ${i + 1} / ${items.length}`);

        let id = idFromFileName(it.name);
        let conflict = false;
        if (isPdf(it.name)) {
          // نقرأ نص الشهادة دائماً: إما لاستخراج الهوية، أو للتأكد أنها تطابق اسم الملف
          try {
            const { readPdfText } = await import("@/lib/pdf-text");
            const buf = await (await it.getBlob()).arrayBuffer();
            const textId = idFromText(await readPdfText(buf), known);
            if (!id) id = textId;
            else if (textId && textId !== id) conflict = true;
          } catch {
            /* ملف ممسوح ضوئياً بلا نص: نعتمد على اسم الملف */
          }
        }

        const course = courseFromPath(it.path) || it.name.replace(/\.[^.]+$/, "");
        let status: RowStatus = "ok";
        let who = "";
        let company = "";

        if (!id) {
          status = "noid";
        } else if (conflict) {
          status = "conflict";
          who = rosterById.get(id)?.name_ar || traineeById.get(id)?.trainee_name_ar || "";
        } else {
          const r = rosterById.get(id);
          const t = traineeById.get(id);
          if (!r && !t) {
            status = "nomatch";
          } else {
            who = r?.name_ar || t?.trainee_name_ar || "";
            company = r?.company || t?.company_name || "";
            const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
            const dupExisting = onlyCerts(t?.certificates).some(
              (c) =>
                c.file_name === it.name ||
                (c.course_name && norm(c.course_name) === norm(course))
            );
            const k = `${id}|${course}|${it.name}`;
            if (dupExisting || seen.has(k)) status = "dup";
            seen.add(k);
          }
        }
        out.push({
          key: `${i}-${it.path}`,
          path: it.path,
          name: it.name,
          getBlob: it.getBlob,
          id,
          course,
          who,
          company,
          status,
          include: status === "ok",
        });
      }
      setRows(out);
    } finally {
      setAnalyzing(false);
      setProgress("");
    }
  };

  const onFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    analyze(Array.from(list));
  };

  const counts = useMemo(() => {
    const c = { ok: 0, dup: 0, nomatch: 0, noid: 0, conflict: 0, selected: 0, people: 0 };
    const ppl = new Set<string>();
    for (const r of rows) {
      c[r.status]++;
      if (r.include && r.id) {
        c.selected++;
        ppl.add(r.id);
      }
    }
    c.people = ppl.size;
    return c;
  }, [rows]);

  const startImport = async () => {
    const chosen = rows.filter((r) => r.include && r.id);
    if (chosen.length === 0) return;
    setImporting(true);
    setResult(null);
    const total = { saved: 0, created: 0, skipped: 0, failed: [] as { national_id: string; reason: string }[] };
    try {
      const supabase = getSupabaseBrowser();
      const BATCH = 40;
      for (let b = 0; b < chosen.length; b += BATCH) {
        const batch = chosen.slice(b, b + BATCH);
        setProgress(`رفع ${Math.min(b + BATCH, chosen.length)} / ${chosen.length}`);

        // الصور تُضغط، والـ PDF كما هو
        const prepared: { row: Row; file: File }[] = [];
        for (const row of batch) {
          const blob = await row.getBlob();
          let file = new File([blob], row.name, {
            type: blob.type || (isPdf(row.name) ? "application/pdf" : "application/octet-stream"),
          });
          if (isImg(row.name)) file = await compressFile(file);
          prepared.push({ row, file });
        }

        const urlRes = await fetch("/api/admin/import-upload-urls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: prepared.map((p) => ({ national_id: p.row.id, file_name: p.file.name })),
          }),
        });
        const urls = await urlRes.json();
        if (!urlRes.ok) throw new Error(urls.error || "تعذر تجهيز الرفع.");

        // رفع متوازٍ (4 في المرة)
        const queue = prepared.map((p, i) => ({ p, u: urls.items[i] as { path: string; token: string } }));
        const entries: {
          national_id: string;
          course_name: string;
          file_path: string;
          file_name: string;
        }[] = [];
        const worker = async () => {
          while (queue.length) {
            const { p, u } = queue.shift()!;
            const { error } = await supabase.storage
              .from(BUCKET_NAME)
              .uploadToSignedUrl(u.path, u.token, p.file, {
                contentType: p.file.type || "application/octet-stream",
              });
            if (error) {
              total.failed.push({ national_id: p.row.id!, reason: "فشل الرفع" });
            } else {
              entries.push({
                national_id: p.row.id!,
                course_name: p.row.course,
                file_path: u.path,
                file_name: p.row.name,
              });
            }
          }
        };
        await Promise.all([worker(), worker(), worker(), worker()]);

        if (entries.length > 0) {
          const cRes = await fetch("/api/admin/import-commit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entries }),
          });
          const c = await cRes.json();
          if (!cRes.ok) throw new Error(c.error || "تعذر الحفظ.");
          total.saved += c.saved;
          total.created += c.created;
          total.skipped += c.skipped || 0;
          total.failed.push(...c.failed);
        }
      }
      setResult(total);
      setRows([]);
      load(); // تحديث البيانات (لمنع التكرار عند إعادة الاستيراد)
    } catch (e) {
      setResult({ ...total, failed: [...total.failed, { national_id: "-", reason: e instanceof Error ? e.message : "خطأ" }] });
    } finally {
      setImporting(false);
      setProgress("");
    }
  };

  const toggle = (key: string) =>
    setRows((p) =>
      p.map((r) =>
        r.key === key && r.id && r.status !== "nomatch" && r.status !== "conflict"
          ? { ...r, include: !r.include }
          : r
      )
    );

  if (authState === "checking") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA]">
        <Loader2 className="w-8 h-8 animate-spin text-gold-600" />
      </div>
    );
  }
  if (authState === "no") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] px-4">
        <div className="bg-white rounded-2xl border border-gray-200 p-6 text-center max-w-sm">
          <p className="text-sm text-gray-700 mb-4">سجّل الدخول إلى لوحة الإدارة أولاً.</p>
          <Link href="/admin" className="px-4 py-2 rounded-xl bg-obsidian-950 text-gold-300 text-sm font-bold">
            لوحة الإدارة
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <header className="bg-obsidian-950 text-white border-b border-gold-500/30">
        <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <h1 className="text-sm sm:text-base font-bold text-gold-300">
            رفع الشهادات بالجملة وتوزيعها على المتدربين
          </h1>
          <Link
            href="/admin"
            className="text-xs px-3 py-1.5 rounded-lg border border-gray-700 text-gray-200 hover:bg-obsidian-800 inline-flex items-center gap-1"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            لوحة الإدارة
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        {loadError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{loadError}</div>
        )}

        <div className="bg-white rounded-2xl border border-gold-200 p-4 sm:p-5 shadow-sm text-sm text-gray-700 leading-relaxed">
          ارفع ملفات الشهادات (PDF أو صور) أو ملف <strong>ZIP</strong>. يقرأ الموقع رقم الهوية من اسم
          الملف، وإن لم يوجد يقرؤه من نص الشهادة، ثم يطابقه مع قوائم الشركات ويوزّع كل شهادة على
          متدربها. ستشاهد <strong>معاينة</strong> قبل أي حفظ.
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            onFiles(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
            dragOver ? "border-gold-500 bg-gold-50" : "border-gold-300 bg-white hover:bg-gold-50/40"
          }`}
        >
          <FileUp className="w-10 h-10 text-gold-600 mx-auto mb-2" />
          <p className="font-bold text-obsidian-900">اسحب الملفات هنا أو اضغط للاختيار</p>
          <p className="text-xs text-gray-500 mt-1">PDF / صور / ZIP — يمكن اختيار مئات الملفات</p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.zip,image/*"
            className="hidden"
            onChange={(e) => {
              onFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {(analyzing || importing) && (
          <div className="flex items-center gap-2 text-sm text-obsidian-900 font-semibold bg-white rounded-xl border border-gray-200 p-3">
            <Loader2 className="w-4 h-4 animate-spin text-gold-600" />
            {progress || "جاري العمل..."}
          </div>
        )}

        {result && (
          <div
            className={`rounded-2xl border p-4 text-sm ${
              result.failed.length ? "bg-amber-50 border-amber-200" : "bg-emerald-50 border-emerald-200"
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-obsidian-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              تم حفظ {result.saved} شهادة
              {result.created > 0 && <span>— وإنشاء {result.created} سجل متدرب جديد</span>}
              {!!result.skipped && <span>— وتخطّي {result.skipped} مكررة</span>}
            </div>
            {result.failed.length > 0 && (
              <div className="mt-2 text-amber-800">
                <div className="font-semibold">لم يكتمل ({result.failed.length}):</div>
                <ul className="list-disc pr-5 mt-1 space-y-0.5">
                  {result.failed.slice(0, 20).map((f, i) => (
                    <li key={i}>
                      <span dir="ltr">{f.national_id}</span> — {f.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {rows.length > 0 && !analyzing && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm space-x-3 space-x-reverse">
                <span className="font-bold text-emerald-700">جاهز: {counts.ok}</span>
                <span className="text-gray-500">مكرر: {counts.dup}</span>
                <span className="text-red-600">غير مطابق: {counts.nomatch}</span>
                <span className="text-red-600">بدون هوية: {counts.noid}</span>
                <span className="text-red-600">تعارض: {counts.conflict}</span>
              </div>
              <button
                onClick={startImport}
                disabled={importing || counts.selected === 0}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50"
              >
                {importing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                رفع {counts.selected} شهادة لـ {counts.people} متدرب
              </button>
            </div>
            <div className="overflow-x-auto max-h-[60vh]">
              <table className="w-full text-sm text-right">
                <thead className="bg-gray-50 text-xs text-gray-600 sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3"></th>
                    <th className="py-2.5 px-3 font-bold">الملف</th>
                    <th className="py-2.5 px-3 font-bold">الهوية</th>
                    <th className="py-2.5 px-3 font-bold">المتدرب</th>
                    <th className="py-2.5 px-3 font-bold">الدورة</th>
                    <th className="py-2.5 px-3 font-bold">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((r) => (
                    <tr key={r.key} className={r.status === "ok" ? "" : "bg-gray-50/60"}>
                      <td className="py-2 px-3">
                        <input
                          type="checkbox"
                          checked={r.include}
                          disabled={!r.id || r.status === "nomatch" || r.status === "conflict"}
                          onChange={() => toggle(r.key)}
                        />
                      </td>
                      <td className="py-2 px-3 font-mono text-xs break-all" dir="ltr">
                        {r.name}
                      </td>
                      <td className="py-2 px-3 font-mono" dir="ltr">
                        {r.id || "—"}
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-obsidian-900">{r.who || "—"}</div>
                        <div className="text-xs text-gray-500">{r.company}</div>
                      </td>
                      <td className="py-2 px-3 text-gray-700">{r.course}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            r.status === "ok"
                              ? "text-emerald-700"
                              : r.status === "dup"
                                ? "text-gray-500"
                                : "text-red-600"
                          }`}
                        >
                          {r.status !== "ok" && r.status !== "dup" && <AlertCircle className="w-3.5 h-3.5" />}
                          {STATUS_LABEL[r.status]}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
