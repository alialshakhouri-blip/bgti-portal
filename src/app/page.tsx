"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  AlertCircle,
  Plus,
  Trash2,
  ExternalLink,
  MessageCircle,
  Loader2,
  Upload,
  ArrowRight,
  ArrowLeft,
} from "lucide-react";
import { BUCKET_NAME } from "@/lib/bucket";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { normalizeDigits } from "@/lib/utils";
import { compressFile } from "@/lib/compress";
import { OPEN_COMPANIES } from "@/lib/open-companies";
import { isValidSaPhone, normalizeSaPhone } from "@/lib/phone";

const WHATSAPP_NUMBER = "966561621173";
const WHATSAPP_DISPLAY = "0561621173";
const MANAR_URL = "https://mnar.sa/auth/registration";
const MAX_FILE_SIZE = 50 * 1024 * 1024;

interface CertItem {
  id: string;
  file: File | null;
}

const STEP_LABELS = ["الشهادة", "بياناتك", "الهوية", "الشهادات"];

export default function TraineePortal() {
  const router = useRouter();
  // 0 = سؤال منار, 1 = البيانات, 2 = الهوية, 3 = الشهادات, 4 = نجاح
  const [step, setStep] = useState(0);
  const [notDownloaded, setNotDownloaded] = useState(false);

  const [nationalId, setNationalId] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [companies, setCompanies] = useState<string[]>(OPEN_COMPANIES);
  const [idFile, setIdFile] = useState<File | null>(null);

  useEffect(() => {
    fetch("/api/companies")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d?.companies) && d.companies.length > 0) setCompanies(d.companies);
      })
      .catch(() => {});
  }, []);
  const [certs, setCerts] = useState<CertItem[]>([{ id: "1", file: null }]);

  const [error, setError] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState("");
  const [doneCount, setDoneCount] = useState(0);
  const [sentId, setSentId] = useState(false);

  const waLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
    "السلام عليكم، أحتاج مساعدة في بوابة رفع الشهادات - معهد الذهب الأسود"
  )}`;

  const cleanId = normalizeDigits(nationalId).replace(/\D/g, "");

  const goNextFromData = async () => {
    setError(null);
    if (!/^[12]\d{9}$/.test(cleanId)) {
      setError("رقم الهوية يجب أن يكون 10 أرقام.");
      return;
    }
    if (nameAr.trim().length < 3) {
      setError("اكتب اسمك الكامل بالعربي.");
      return;
    }
    if (!phone.trim()) {
      setError("اكتب رقم جوالك.");
      return;
    }
    if (!isValidSaPhone(phone)) {
      setError("رقم الجوال غير صالح. اكتبه بصيغة 05xxxxxxxx.");
      return;
    }
    if (!company) {
      setError("اختر الشركة التي تعمل بها.");
      return;
    }
    // رقم الهوية لازم يكون مسجل في قائمة الشركة المختارة
    setCheckingId(true);
    try {
      const res = await fetch("/api/check-id", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ national_id: cleanId, company_name: company }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.error || "تعذر التحقق من رقم الهوية. حاول مرة أخرى.");
        return;
      }
      setStep(2);
    } catch {
      setError("تعذر الاتصال. تأكد من الإنترنت وحاول مرة أخرى.");
    } finally {
      setCheckingId(false);
    }
  };

  const goNextFromId = () => {
    setError(null);
    // الهوية اختيارية
    if (idFile && idFile.size > MAX_FILE_SIZE) {
      setError("حجم ملف الهوية أكبر من 50 ميجابايت.");
      return;
    }
    setStep(3);
  };

  const addCert = () =>
    setCerts((p) => [...p, { id: String(Date.now() + Math.random()), file: null }]);
  const removeCert = (id: string) =>
    setCerts((p) => (p.length > 1 ? p.filter((c) => c.id !== id) : p));
  const setCertFile = (id: string, file: File | null) =>
    setCerts((p) => p.map((c) => (c.id === id ? { ...c, file } : c)));

  const handleSubmit = async () => {
    setError(null);
    const files = certs.map((c) => c.file);
    // الشهادة اختيارية: البطاقات الفارغة تُتجاهل
    const certFiles = files.filter((f): f is File => Boolean(f));
    if (certFiles.some((f) => f.size > MAX_FILE_SIZE)) {
      setError("حجم إحدى الشهادات أكبر من 50 ميجابايت.");
      return;
    }
    setSubmitting(true);
    try {
      setProgress("جاري ضغط الصور...");
      // الهوية تُرفع بجودتها الأصلية بدون ضغط حتى تبقى واضحة
      const idUp = idFile;
      const certUp = await Promise.all(certFiles.map((f) => compressFile(f)));

      setProgress("جاري التجهيز...");
      const urlRes = await fetch("/api/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          national_id: cleanId,
          company_name: company,
          id_file_name: idUp?.name || "",
          cert_file_names: certUp.map((f) => f.name),
        }),
      });
      const urlData = await urlRes.json().catch(() => null);
      if (!urlRes.ok || !urlData) {
        setError(urlData?.error || "تعذر تجهيز الرفع. حاول مرة أخرى.");
        return;
      }

      const supabase = getSupabaseBrowser();
      const upload = async (
        item: { path: string; token: string },
        file: File
      ) => {
        const { error: upErr } = await supabase.storage
          .from(BUCKET_NAME)
          .uploadToSignedUrl(item.path, item.token, file, {
            contentType: file.type || "application/octet-stream",
          });
        if (upErr) throw new Error(upErr.message);
      };

      if (idUp) {
        setProgress("جاري رفع الهوية...");
        await upload(urlData.id, idUp);
      }

      for (let i = 0; i < certUp.length; i++) {
        setProgress(`جاري رفع الشهادة ${i + 1} من ${certUp.length}...`);
        await upload(urlData.certs[i], certUp[i]);
      }

      setProgress("جاري حفظ البيانات...");
      const res = await fetch("/api/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          national_id: cleanId,
          trainee_name_ar: nameAr.trim(),
          phone: normalizeSaPhone(phone),
          company_name: company,
          id_file: idUp ? { path: urlData.id.path, name: idUp.name } : null,
          certs: certUp.map((f, i) => ({
            path: urlData.certs[i].path,
            name: f.name,
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setError(data?.error || "حدث خطأ أثناء حفظ البيانات.");
        return;
      }
      setDoneCount(data.certificates_count);
      setSentId(Boolean(idUp));
      setStep(4);
    } catch (e) {
      console.error(e);
      setError("تعذر رفع الملفات. تأكد من الإنترنت وحاول مرة أخرى.");
    } finally {
      setSubmitting(false);
      setProgress("");
    }
  };

  const reset = () => {
    setStep(0);
    setNotDownloaded(false);
    setNationalId("");
    setNameAr("");
    setPhone("");
    setCompany("");
    setIdFile(null);
    setCerts([{ id: "1", file: null }]);
    setError(null);
  };

  const bigBtn =
    "w-full py-4 rounded-2xl text-lg font-bold flex items-center justify-center gap-2 transition active:scale-[0.98]";
  const inputCls =
    "w-full px-4 py-3.5 rounded-2xl border-2 border-gray-200 focus:outline-none focus:border-gold-400 text-lg bg-white";

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA]">
      <header className="bg-obsidian-950 text-white border-b border-gold-500/30">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center gap-3">
          <div
            onDoubleClick={() => router.push("/admin")}
            className="bg-white rounded-xl p-1.5 select-none"
          >
            <img src="/bgti-logo.png" alt="BGTI" className="h-10 w-auto" />
          </div>
          <div>
            <h1 className="text-base font-bold text-gold-300">
              معهد الذهب الأسود العالي للتدريب
            </h1>
            <p className="text-xs text-gray-300">
              رفع الشهادات{company ? ` — ${company}` : ""}
            </p>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 py-6">
        {/* شريط الخطوات */}
        {step < 4 && (
          <div className="mb-6">
            <div className="flex items-center justify-between">
              {STEP_LABELS.map((label, i) => {
                const active = i === step;
                const done = i < step;
                return (
                  <React.Fragment key={label}>
                    <div className="flex flex-col items-center gap-1 w-14">
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-base ${
                          done
                            ? "bg-emerald-500 text-white"
                            : active
                            ? "bg-obsidian-900 text-gold-300 ring-4 ring-gold-200"
                            : "bg-gray-200 text-gray-500"
                        }`}
                      >
                        {done ? "✓" : i + 1}
                      </div>
                      <span
                        className={`text-xs font-semibold ${
                          active ? "text-obsidian-900" : "text-gray-500"
                        }`}
                      >
                        {label}
                      </span>
                    </div>
                    {i < STEP_LABELS.length - 1 && (
                      <div
                        className={`flex-1 h-1 rounded -mt-5 ${
                          i < step ? "bg-emerald-500" : "bg-gray-200"
                        }`}
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="mb-4 bg-red-50 border-2 border-red-200 text-red-700 rounded-2xl p-4 flex items-start gap-3 text-base font-semibold">
            <AlertCircle className="w-6 h-6 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* الخطوة 0: هل نزلت الشهادة؟ */}
        {step === 0 && (
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-sm">
            <h2 className="text-2xl font-extrabold text-obsidian-900 text-center leading-relaxed">
              هل قمت بتنزيل شهادتك من منصة منار؟
            </h2>

            {!notDownloaded ? (
              <div className="mt-6 space-y-3">
                <button
                  onClick={() => setStep(1)}
                  className={`${bigBtn} bg-emerald-600 text-white hover:bg-emerald-700`}
                >
                  نعم، نزّلتها
                </button>
                <button
                  onClick={() => setNotDownloaded(true)}
                  className={`${bigBtn} bg-white text-obsidian-900 border-2 border-gray-300 hover:bg-gray-50`}
                >
                  لا، لم أنزّلها بعد
                </button>
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                <div className="bg-gold-50 border-2 border-gold-200 rounded-2xl p-4 text-base text-obsidian-900 leading-relaxed">
                  سجّل دخولك في <strong>منصة منار</strong> ونزّل شهادتك، ثم ارجع
                  هنا وأكمل.
                </div>
                <a
                  href={MANAR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${bigBtn} bg-obsidian-900 text-gold-300 hover:bg-obsidian-800`}
                >
                  <span>الذهاب إلى منصة منار</span>
                  <ExternalLink className="w-5 h-5" />
                </a>
                <button
                  onClick={() => setStep(1)}
                  className={`${bigBtn} bg-emerald-600 text-white hover:bg-emerald-700`}
                >
                  نزّلتها، أكمل
                </button>
                <button
                  onClick={() => setStep(1)}
                  className={`${bigBtn} bg-white text-obsidian-900 border-2 border-gray-300 hover:bg-gray-50`}
                >
                  أكمل بدون شهادة
                </button>
                <button
                  onClick={() => setNotDownloaded(false)}
                  className="w-full text-sm text-gray-500 underline"
                >
                  رجوع
                </button>
              </div>
            )}
          </div>
        )}

        {/* الخطوة 1: البيانات */}
        {step === 1 && (
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-sm space-y-5">
            <h2 className="text-2xl font-extrabold text-obsidian-900">بياناتك</h2>

            <div>
              <label className="block text-base font-bold mb-2">
                رقم الهوية الوطنية (10 أرقام)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="1xxxxxxxxx"
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
                className={inputCls}
                dir="ltr"
              />
            </div>

            <div>
              <label className="block text-base font-bold mb-2">الاسم الكامل بالعربي</label>
              <input
                type="text"
                placeholder="الاسم الرباعي كما في الهوية"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-base font-bold mb-2">
                رقم الجوال <span className="text-red-600">*</span>
              </label>
              <input
                type="tel"
                inputMode="tel"
                placeholder="05xxxxxxxx"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
                dir="ltr"
              />
            </div>

            <div>
              <label htmlFor="company" className="block text-base font-bold mb-2">
                الشركة
              </label>
              <select
                id="company"
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className={`${inputCls} ${company ? "text-obsidian-900" : "text-gray-400"}`}
              >
                <option value="" disabled>
                  اختر شركتك
                </option>
                {companies.map((c) => (
                  <option key={c} value={c} className="text-obsidian-900">
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setStep(0)}
                className="px-5 py-4 rounded-2xl border-2 border-gray-300 text-lg font-bold flex items-center gap-1"
              >
                <ArrowRight className="w-5 h-5" />
                السابق
              </button>
              <button
                onClick={goNextFromData}
                disabled={checkingId}
                className={`${bigBtn} bg-obsidian-900 text-gold-300 hover:bg-obsidian-800 disabled:opacity-60`}
              >
                {checkingId ? "جاري التحقق..." : "التالي"}
                <ArrowLeft className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* الخطوة 2: الهوية */}
        {step === 2 && (
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-sm space-y-5">
            <div>
              <h2 className="text-2xl font-extrabold text-obsidian-900">
                صورة الهوية الوطنية (اختياري)
              </h2>
              <p className="text-base text-gray-600 mt-1">
                من تطبيق توكلنا أو أبشر — صورة واضحة أو PDF
              </p>
            </div>

            <label className="flex flex-col items-center justify-center border-2 border-dashed border-gold-400 rounded-2xl p-8 cursor-pointer bg-gold-50/40 hover:bg-gold-50">
              <Upload className="w-10 h-10 text-gold-600 mb-2" />
              {idFile ? (
                <div className="text-center">
                  <p className="text-base font-bold text-emerald-700 break-all">
                    ✓ {idFile.name}
                  </p>
                  <p className="text-sm text-gray-500 mt-1">اضغط لتغيير الملف</p>
                </div>
              ) : (
                <p className="text-lg font-bold text-obsidian-900">اضغط لاختيار الملف</p>
              )}
              <input
                type="file"
                accept="image/*,.pdf"
                className="hidden"
                onChange={(e) => setIdFile(e.target.files?.[0] || null)}
              />
            </label>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setStep(1)}
                className="px-5 py-4 rounded-2xl border-2 border-gray-300 text-lg font-bold flex items-center gap-1"
              >
                <ArrowRight className="w-5 h-5" />
                السابق
              </button>
              <button
                onClick={goNextFromId}
                className={`${bigBtn} bg-obsidian-900 text-gold-300 hover:bg-obsidian-800`}
              >
                {idFile ? "التالي" : "تخطي"}
                <ArrowLeft className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* الخطوة 3: الشهادات */}
        {step === 3 && (
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-sm space-y-5">
            <div>
              <h2 className="text-2xl font-extrabold text-obsidian-900">
                شهادات منصة منار (اختياري)
              </h2>
              <p className="text-base text-gray-600 mt-1">
                ارفع ملف كل شهادة (PDF أو صورة)، أو أرسل بدون شهادة
              </p>
            </div>

            <div className="space-y-4">
              {certs.map((c, idx) => (
                <div
                  key={c.id}
                  className="rounded-2xl border-2 border-gray-200 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-base font-extrabold text-gold-700">
                      شهادة {idx + 1}
                    </span>
                    {certs.length > 1 && (
                      <button
                        onClick={() => removeCert(c.id)}
                        className="text-sm text-red-600 font-semibold flex items-center gap-1"
                      >
                        <Trash2 className="w-4 h-4" />
                        حذف
                      </button>
                    )}
                  </div>
                  <label className="flex items-center justify-center gap-2 border-2 border-dashed border-gold-400 rounded-xl p-5 cursor-pointer bg-gold-50/40 hover:bg-gold-50">
                    <Upload className="w-6 h-6 text-gold-600 shrink-0" />
                    <span className="text-base font-bold text-obsidian-900 break-all">
                      {c.file ? `✓ ${c.file.name}` : "اختر ملف الشهادة"}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      className="hidden"
                      onChange={(e) => setCertFile(c.id, e.target.files?.[0] || null)}
                    />
                  </label>
                </div>
              ))}
            </div>

            <button
              onClick={addCert}
              disabled={submitting}
              className={`${bigBtn} bg-gold-50 text-gold-700 border-2 border-gold-300 hover:bg-gold-100`}
            >
              <Plus className="w-5 h-5" />
              إضافة شهادة
            </button>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setStep(2)}
                disabled={submitting}
                className="px-5 py-4 rounded-2xl border-2 border-gray-300 text-lg font-bold flex items-center gap-1 disabled:opacity-50"
              >
                <ArrowRight className="w-5 h-5" />
                السابق
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className={`${bigBtn} bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-70`}
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span className="text-base">{progress}</span>
                  </>
                ) : (
                  certs.some((c) => c.file) ? "إرسال" : "إرسال بدون شهادة"
                )}
              </button>
            </div>
          </div>
        )}

        {/* الخطوة 4: نجاح */}
        {step === 4 && (
          <div className="bg-white rounded-3xl border-2 border-emerald-200 p-8 text-center shadow-sm">
            <div className="w-20 h-20 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-12 h-12" />
            </div>
            <h2 className="text-2xl font-extrabold text-obsidian-900 mb-2">
              تم الإرسال بنجاح
            </h2>
            <p className="text-base text-gray-600 mb-6">
              {doneCount > 0
                ? sentId
                  ? `تم حفظ هويتك و${doneCount} شهادة.`
                  : `تم حفظ بياناتك و${doneCount} شهادة.`
                : sentId
                  ? "تم حفظ هويتك."
                  : "تم حفظ بياناتك."}{" "}
              شكراً لك.
            </p>
            <button
              onClick={reset}
              className={`${bigBtn} bg-obsidian-900 text-gold-300 hover:bg-obsidian-800`}
            >
              إرسال لمتدرب آخر
            </button>
          </div>
        )}

        {/* زر الواتساب */}
        <a
          href={waLink}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-6 flex items-center justify-center gap-2 py-4 rounded-2xl bg-[#25D366] text-white text-lg font-bold shadow-md hover:brightness-95"
        >
          <MessageCircle className="w-6 h-6" />
          <span>تواصل معنا واتساب</span>
          <span dir="ltr" className="font-extrabold">
            {WHATSAPP_DISPLAY}
          </span>
        </a>
      </main>

      <footer className="py-4 text-center text-xs text-gray-500 border-t border-gray-200 bg-white">
        معهد الذهب الأسود العالي للتدريب (BGTI) © {new Date().getFullYear()}
      </footer>
    </div>
  );
}
