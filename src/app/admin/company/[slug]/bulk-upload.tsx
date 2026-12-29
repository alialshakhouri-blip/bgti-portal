"use client";

import React, { useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { courseFromPath, idFromFileName, idFromText } from "@/lib/cert-parse";

export type UploadKind = "certs" | "statements";

interface Item {
  path: string;
  name: string;
  blob: () => Promise<Blob>;
}

const ALLOWED = /\.(pdf|png|jpe?g|webp)$/i;

/** رفع ملف أو عدة ملفات أو ZIP، ويوزَّع كل ملف على صاحبه برقم الهوية. */
export default function BulkUpload({
  courses,
  ids,
  onUpload,
  onDone,
}: {
  courses: string[];
  ids: Set<string>;
  /** يرفع ملفاً واحداً ويرمي خطأً بسبب واضح إن رُفض. */
  onUpload: (nationalId: string, file: File, kind: UploadKind, course: string) => Promise<void>;
  onDone: () => Promise<void> | void;
}) {
  const [kind, setKind] = useState<UploadKind>("certs");
  const [course, setCourse] = useState("");
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{ saved: number; failed: string[] } | null>(null);

  const collect = async (files: File[]) => {
    const items: Item[] = [];
    for (const f of files) {
      if (/\.zip$/i.test(f.name)) {
        const JSZip = (await import("jszip")).default;
        const zip = await JSZip.loadAsync(f);
        zip.forEach((path, entry) => {
          const name = path.split(/[\\/]/).pop() || path;
          if (!entry.dir && ALLOWED.test(name)) items.push({ path, name, blob: () => entry.async("blob") });
        });
      } else if (ALLOWED.test(f.name)) {
        items.push({ path: f.name, name: f.name, blob: async () => f });
      }
    }
    return items;
  };

  const start = async (files: File[]) => {
    setResult(null);
    setProgress("فتح الملفات...");
    let saved = 0;
    const failed: string[] = [];
    try {
      const items = await collect(files);
      if (!items.length) failed.push("لا توجد ملفات PDF أو صور. ملفات RAR حوّلها إلى ZIP.");
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        setProgress(`${i + 1} / ${items.length}`);
        try {
          const blob = await item.blob();
          const isPdf = /\.pdf$/i.test(item.name);
          let text = "";
          if (isPdf) {
            try {
              const { readPdfText } = await import("@/lib/pdf-text");
              text = await readPdfText(await blob.arrayBuffer());
            } catch {
              /* ملف ممسوح ضوئياً: نعتمد على اسم الملف */
            }
          }
          const fromName = idFromFileName(item.name);
          const fromText = text ? idFromText(text, ids) : null;
          if (fromName && fromText && fromName !== fromText) {
            throw new Error("الهوية داخل الملف تختلف عن اسمه.");
          }
          const id = fromName || fromText;
          if (!id) throw new Error("ما قدرت أقرأ رقم الهوية.");
          if (!ids.has(id)) throw new Error("الهوية ليست في هذه الشركة.");
          const plain = text.normalize("NFKC");
          const title =
            course ||
            courseFromPath(item.path) ||
            courses.find((c) => plain.includes(c)) ||
            item.name.replace(/\.[^.]+$/, "");
          const type = blob.type || (isPdf ? "application/pdf" : "image/jpeg");
          await onUpload(id, new File([blob], item.name, { type }), kind, title);
          saved++;
        } catch (e) {
          failed.push(`${item.name}: ${e instanceof Error ? e.message : "تعذر الرفع."}`);
        }
      }
      await onDone();
    } catch {
      failed.push("تعذر فتح الملف.");
    } finally {
      setProgress(null);
      setResult({ saved, failed });
    }
  };

  const field = "px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white";

  return (
    <div className="bg-white rounded-2xl border-2 border-gold-300 p-4 space-y-3 text-sm">
      <p className="font-bold text-obsidian-900">رفع ملفات أو ملف مضغوط (ZIP)</p>
      <p className="text-xs text-gray-500">كل ملف يتوزع على صاحبه برقم الهوية في اسم الملف.</p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="نوع الملفات" value={kind} onChange={(e) => setKind(e.target.value as UploadKind)} className={field}>
          <option value="certs">شهادات</option>
          <option value="statements">إفادات</option>
        </select>
        {kind === "certs" && (
          <select aria-label="دورة الملفات" value={course} onChange={(e) => setCourse(e.target.value)} className={field}>
            <option value="">الدورة من الملف أو المجلد</option>
            {courses.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
        <label
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold ${
            progress ? "opacity-60" : "cursor-pointer hover:bg-emerald-700"
          }`}
        >
          {progress ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {progress || "اختر الملفات"}
          <input
            type="file"
            multiple
            accept=".pdf,.png,.jpg,.jpeg,.webp,.zip"
            className="sr-only"
            disabled={!!progress}
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = "";
              if (files.length) start(files);
            }}
          />
        </label>
      </div>
      {result && (
        <div role="status" className="text-sm">
          <p className="font-semibold text-emerald-700">انرفع: {result.saved}</p>
          {result.failed.length > 0 && (
            <ul className="mt-1 max-h-40 overflow-auto text-xs text-red-600 space-y-0.5">
              {result.failed.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
