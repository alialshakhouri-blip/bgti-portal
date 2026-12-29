"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, FileSpreadsheet, Loader2, RefreshCw, Search } from "lucide-react";
import AdminHeader from "../admin-header";
import { AdminFile, useAdminData } from "../use-admin-data";
import { CertificateBars, CompanyColumns, Donut } from "./charts";
import { companyNumbers, CompanyNumbers } from "@/lib/company-stats";
import { COMPANY_PAGES } from "@/lib/company-pages";
import { hasSubmitted, isStatement, onlyCerts } from "@/lib/statements";
import { normalizeDigits } from "@/lib/utils";

/** اسم من ملفات المتابعة (الإكسل)، وهي وحدها ما تعرضه اللوحة. */
export interface ListRow {
  national_id: string;
  name_ar: string;
  phone: string;
  company: string;
}

const REVIEW = {
  pending: { label: "تحت المراجعة", style: "bg-amber-50 text-amber-700 border-amber-200" },
  approved: { label: "معتمد", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  needs_review: { label: "يحتاج مراجعة", style: "bg-red-50 text-red-700 border-red-200" },
} as const;
type Review = keyof typeof REVIEW;

// حالة شهادة دورة الموارد البشرية مقارنة بما في الإفادة
const STATE = {
  missing: { label: "ناقصة شهادة الموارد البشرية", style: "bg-red-50 text-red-700 border-red-200" },
  check: { label: "ملف غير واضح - يراجع", style: "bg-amber-50 text-amber-700 border-amber-200" },
  done: { label: "خلص وشهادته موجودة", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  running: { label: "ما خلص دورة للحين", style: "bg-sky-50 text-sky-700 border-sky-200" },
  unchecked: { label: "إفادته لم تُفحص", style: "bg-gray-50 text-gray-700 border-gray-200" },
  none: { label: "بدون إفادة", style: "bg-gray-50 text-gray-500 border-gray-200" },
} as const;
type State = keyof typeof STATE;

export interface CourseStatus {
  evaluated: string[]; // فُحصت إفاداتهم
  finished: string[]; // خلصوا دورة الموارد البشرية
  hr: string[]; // روجعت ملفاتهم ووُجدت الشهادة
  noHr: string[]; // روجع ملفهم الوحيد وليس شهادة الموارد البشرية
  required: string[]; // خلصوا دورة واحدة على الأقل، فالمطلوب منهم إرسال الشهادة
}

/** اسم الشهادة بدون أرقام الهوية وترقيم النسخ، حتى تتجمع ملفات الدورة الواحدة. */
function certName(c: AdminFile): string {
  const name = normalizeDigits(c.course_name || "")
    .replace(/\d{10}/g, " ")
    .replace(/\(\s*\d+\s*\)/g, " ")
    .replace(/[_\-–—]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[A-Za-z\u0621-\u064A]{3}/.test(name) ? name : "بدون اسم دورة";
}

interface Person {
  national_id: string;
  name: string;
  company: string;
  group: string;
  id?: string; // سجل المتدرب في قاعدة البيانات، إن وُجد
  review?: Review; // حالة المراجعة لمن أرسل
  certs: (AdminFile & { title: string })[];
  statements: AdminFile[];
  state: State;
}

const card = "bg-white rounded-2xl border border-gray-200 shadow-sm";
const select =
  "px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gold-400";
const fileUrl = (path: string, download?: boolean) =>
  `/api/admin/file?path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`;

/** نسبة من لديهم إفادة من أصل الأسماء المعروضة. */
function StatementRate({ people }: { people: Person[] }) {
  const have = people.filter((p) => p.statements.length).length;
  const rate = people.length ? Math.floor((have / people.length) * 100) : 0;
  return (
    <div className="space-y-1.5 mb-2">
      <div className="flex items-baseline justify-between text-xs font-semibold text-sky-700">
        <span>
          اكتمال الإفادات: {have} من {people.length}
        </span>
        <span className="text-base font-extrabold">{rate}%</span>
      </div>
      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
        <div className="h-full bg-sky-500" style={{ width: `${rate}%` }} />
      </div>
    </div>
  );
}

const KINDS = { all: "الكل", statements: "الإفادات", certs: "الشهادات" } as const;
type Kind = keyof typeof KINDS;

/** تنزيل ملفات شركة واحدة في ZIP، مجلد لكل متدرب. يُبنى في المتصفح بروابط موقّعة. */
function CompanyDownload({ company, people }: { company: string; people: Person[] }) {
  const [kind, setKind] = useState<Kind>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const clean = (v: string) => v.replace(/[\\/:*?"<>|]+/g, " ").trim();

  const download = async () => {
    const jobs: { path: string; name: string }[] = [];
    for (const p of people) {
      const folder = clean(`${p.national_id} - ${p.name}`);
      const add = (files: AdminFile[], label: string) =>
        files.forEach((f, i) => {
          const ext = f.file_path.split(".").pop() || "pdf";
          jobs.push({ path: f.file_path, name: `${folder}/${label} ${i + 1}.${ext}` });
        });
      if (kind !== "certs") add(p.statements, "إفادة");
      if (kind !== "statements") add(p.certs, "شهادة");
    }
    if (!jobs.length) {
      setMessage("لا توجد ملفات للتنزيل.");
      return;
    }
    setMessage(null);
    setBusy("تجهيز...");
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const urls = new Map<string, string>();
      for (let i = 0; i < jobs.length; i += 100) {
        const res = await fetch("/api/admin/signed-urls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths: jobs.slice(i, i + 100).map((j) => j.path) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر تجهيز الروابط.");
        for (const u of data.urls as { path: string; url: string }[]) urls.set(u.path, u.url);
      }
      const queue = [...jobs];
      let done = 0;
      let failed = 0;
      const worker = async () => {
        for (let job = queue.shift(); job; job = queue.shift()) {
          try {
            const res = await fetch(urls.get(job.path)!);
            if (!res.ok) throw new Error();
            zip.file(job.name, await res.arrayBuffer());
          } catch {
            failed++;
          }
          setBusy(`${++done} / ${jobs.length}`);
        }
      };
      await Promise.all(Array.from({ length: 6 }, worker));
      setBusy("ضغط الملفات...");
      const url = URL.createObjectURL(await zip.generateAsync({ type: "blob", compression: "STORE" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${clean(company)} - ${KINDS[kind]} - ${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage(failed ? `تعذر تنزيل ${failed} ملف.` : `تم: ${jobs.length} ملف في مجلد التنزيلات.`);
    } catch (e) {
      setMessage(e instanceof Error && e.message ? e.message : "تعذر التنزيل.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-3 space-y-1.5">
      <div className="flex gap-2">
        <select
          aria-label={`نوع ملفات ${company}`}
          value={kind}
          disabled={!!busy}
          onChange={(e) => setKind(e.target.value as Kind)}
          className={`${select} flex-1 min-w-0`}
        >
          {(Object.keys(KINDS) as Kind[]).map((k) => (
            <option key={k} value={k}>
              {KINDS[k]}
            </option>
          ))}
        </select>
        <button
          onClick={download}
          disabled={!!busy}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {busy || "تنزيل"}
        </button>
      </div>
      {message && <p className="text-xs text-gray-600">{message}</p>}
    </div>
  );
}

/** النسبة على من خلص دورة فقط؛ من لم يخلص لا شهادة عليه. */
function certificateRate(people: Person[], required: Set<string>) {
  const due = people.filter((p) => required.has(p.national_id));
  const sent = due.filter((p) => p.certs.length).length;
  return {
    due: due.length,
    sent,
    excluded: people.length - due.length,
    rate: due.length ? Math.floor((sent / due.length) * 100) : 0,
  };
}

export default function Numbers({ courseStatus, list }: { courseStatus: CourseStatus; list: ListRow[] }) {
  const { trainees, roster, loading, loaded, error, load } = useAdminData();
  // الشركات الموجودة في ملفات المتابعة فقط
  const PAGES = useMemo(
    () => Object.entries(COMPANY_PAGES).filter(([, name]) => list.some((r) => r.company === name)),
    [list]
  );
  const NAMES = useMemo(() => PAGES.map(([, name]) => name), [PAGES]);
  const [company, setCompany] = useState("all");
  const [cert, setCert] = useState("all");
  const [status, setStatus] = useState<"all" | "has" | "missing">("all");
  const [state, setState] = useState<"all" | State>("all");
  const [search, setSearch] = useState("");
  const [review, setReview] = useState<"all" | Review>("all");
  const [saveError, setSaveError] = useState<string | null>(null);

  const data = useMemo(() => {
    const inPortal = new Map(roster.map((r) => [r.national_id, r]));
    const myRoster = list.map((r) => ({
      national_id: r.national_id,
      name_ar: r.name_ar || inPortal.get(r.national_id)?.name_ar || "",
      group_name: inPortal.get(r.national_id)?.group_name ?? null,
      company: r.company,
      phone: inPortal.get(r.national_id)?.phone || r.phone || null,
    }));
    const companyOf = new Map(myRoster.map((r) => [r.national_id, r.company]));
    const myTrainees = trainees
      .filter((t) => companyOf.has(t.national_id))
      .map((t) => ({ ...t, company_name: companyOf.get(t.national_id)! }));
    const byId = new Map(myTrainees.map((t) => [t.national_id, t]));
    const evaluated = new Set(courseStatus.evaluated);
    const finished = new Set(courseStatus.finished);
    const reviewedHr = new Set(courseStatus.hr);
    const reviewedOther = new Set(courseStatus.noHr);
    const stateOf = (id: string): State => {
      const files = byId.get(id)?.certificates || [];
      if (!files.some(isStatement)) return "none";
      if (!evaluated.has(id)) return "unchecked";
      if (!finished.has(id)) return "running";
      const certs = onlyCerts(files);
      if (certs.some((c) => `${c.course_name} ${c.file_name}`.includes("الموارد"))) return "done";
      if (certs.length && reviewedHr.has(id)) return "done";
      if (!certs.length || (certs.length === 1 && reviewedOther.has(id))) return "missing";
      return "check";
    };
    const make = (id: string, name: string, comp: string, group: string): Person => ({
      statements: (byId.get(id)?.certificates || []).filter(isStatement),
      state: stateOf(id),
      national_id: id,
      name,
      company: comp,
      group,
      id: byId.get(id)?.id,
      review: (() => {
        const t = byId.get(id);
        return t && hasSubmitted(t) ? t.status || "pending" : undefined;
      })(),
      certs: onlyCerts(byId.get(id)?.certificates).map((c) => ({ ...c, title: certName(c) })),
    });
    const people = myRoster.map((r) => make(r.national_id, r.name_ar, r.company, r.group_name || ""));
    return { people, ...companyNumbers(myTrainees, myRoster) };
  }, [trainees, roster, courseStatus, list]);

  const inCompany = useMemo(
    () => data.people.filter((p) => company === "all" || p.company === company),
    [data.people, company]
  );

  // كل شهادة وعدد من لديه منها في كل شركة
  const certRows = useMemo(() => {
    const map = new Map<string, Record<string, number>>();
    for (const p of data.people) {
      for (const title of new Set(p.certs.map((c) => c.title))) {
        const row = map.get(title) || {};
        row[p.company] = (row[p.company] || 0) + 1;
        map.set(title, row);
      }
    }
    return [...map.entries()]
      .map(([title, by]) => ({ title, by, total: Object.values(by).reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.total - a.total);
  }, [data.people]);

  const shown = useMemo(() => {
    const q = normalizeDigits(search).trim().toLowerCase();
    return inCompany.filter((p) => {
      const has = cert === "all" ? p.certs.length > 0 : p.certs.some((c) => c.title === cert);
      if (status === "has" && !has) return false;
      if (status === "missing" && has) return false;
      if (review !== "all" && p.review !== review) return false;
      if (state !== "all" && p.state !== state) return false;
      return !q || p.national_id.includes(q) || p.name.toLowerCase().includes(q);
    });
  }, [inCompany, cert, status, search, review, state]);

  const setTraineeReview = async (id: string, next: Review) => {
    setSaveError(null);
    const res = await fetch("/api/admin/trainees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: next }),
    }).catch(() => null);
    if (!res?.ok) {
      setSaveError("تعذر حفظ الحالة. حاول مرة أخرى.");
      return;
    }
    await load();
  };

  const required = useMemo(() => new Set(courseStatus.required), [courseStatus]);
  const overall = certificateRate(inCompany, required);

  const summary = company === "all" ? data.total : data.companies.find((c) => c.company === company);
  const withCert =
    cert === "all"
      ? inCompany.filter((p) => p.certs.length).length
      : inCompany.filter((p) => p.certs.some((c) => c.title === cert)).length;

  const exportCsv = () => {
    const cell = (v: string) => `"${(/^[=+\-@]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;
    const rows = [
      ["الشركة", "الاسم", "رقم الهوية", "المجموعة", "الحالة", "عدد الإفادات", "عدد الشهادات", "الشهادات"],
      ...shown.map((p) => [
        p.company,
        p.name,
        p.national_id,
        p.group,
        STATE[p.state].label,
        String(p.statements.length),
        String(p.certs.length),
        p.certs.map((c) => c.title).join("، "),
      ]),
    ];
    const blob = new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `certificates-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const kpis = summary
    ? [
        { label: "مطلوب منهم", value: overall.due },
        { label: "أرسل", value: overall.sent, color: "text-emerald-700" },
        { label: "لم يرسل", value: overall.due - overall.sent, color: "text-red-600" },
        { label: "الشهادات", value: summary.certs },
        { label: "الإفادات", value: summary.statements },
      ]
    : [];

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <AdminHeader title="متابعة العربية وساينوبك وشينبو" current="/admin/dashboard" />

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        {error ? (
          <div className="p-8 text-center text-red-600 text-sm">{error}</div>
        ) : !loaded ? (
          <div className="p-10 flex justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-gold-600" />
          </div>
        ) : (
          <>
            {/* تحديث الأرقام من القاعدة دون إعادة فتح الصفحة */}
            <button
              onClick={load}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-obsidian-950 text-gold-300 text-base font-bold shadow-sm hover:bg-obsidian-800 disabled:opacity-60"
            >
              <RefreshCw className={`w-5 h-5 ${loading ? "animate-spin" : ""}`} />
              {loading ? "جاري التحديث..." : "تحديث الصفحة"}
            </button>

            {/* بطاقة لكل شركة، والضغط عليها يفلتر اللوحة */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {PAGES.map(([slug, name]) => {
                const r = certificateRate(data.people.filter((p) => p.company === name), required);
                const active = company === name;
                return (
                  <div key={slug} className={`${card} p-4 ${active ? "ring-2 ring-gold-500" : ""}`}>
                    <StatementRate people={data.people.filter((p) => p.company === name)} />
                    <button
                      onClick={() => setCompany(active ? "all" : name)}
                      aria-pressed={active}
                      className="w-full text-right space-y-2"
                    >
                      <div className="flex items-baseline justify-between">
                        <span className="text-base font-bold text-obsidian-900">{name}</span>
                        <span className="text-2xl font-extrabold text-gold-700">{r.rate}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${r.rate}%` }} />
                      </div>
                      <p className="text-xs font-semibold text-emerald-700">
                        أرسل {r.sent} من {r.due} خلصوا دورة
                      </p>
                      <p className="text-xs text-gray-500">غير محسوبين (ما خلصوا أو بلا إفادة): {r.excluded}</p>
                    </button>
                    <Link
                      href={`/admin/company/${slug}`}
                      className="inline-block mt-2 text-xs font-semibold text-gold-700 underline"
                    >
                      صفحة الشهادات والإفادات
                    </Link>
                    <CompanyDownload company={name} people={data.people.filter((p) => p.company === name)} />
                  </div>
                );
              })}
            </div>

            <div className={`${card} p-4`}>
              <StatementRate people={inCompany} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              <Donut sent={overall.sent} total={overall.due} />
              <CompanyColumns
                data={NAMES.map((name) => {
                  const r = certificateRate(data.people.filter((p) => p.company === name), required);
                  return { name, roster: r.due, sent: r.sent };
                })}
              />
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {kpis.map((k) => (
                <div key={k.label} className={`${card} p-4`}>
                  <p className="text-xs text-gray-500">{k.label}</p>
                  <p className={`text-2xl font-extrabold ${k.color || "text-obsidian-900"}`}>{k.value}</p>
                </div>
              ))}
            </div>

            {/* حالة المراجعة لمن أرسل، والضغط يفلتر القائمة */}
            <div className="grid grid-cols-3 gap-3">
              {(Object.keys(REVIEW) as Review[]).map((key) => (
                <button
                  key={key}
                  onClick={() => setReview(review === key ? "all" : key)}
                  aria-pressed={review === key}
                  className={`rounded-2xl border p-4 text-right ${REVIEW[key].style} ${
                    review === key ? "ring-2 ring-gold-500" : ""
                  }`}
                >
                  <p className="text-xs font-semibold">{REVIEW[key].label}</p>
                  <p className="text-2xl font-extrabold">
                    {inCompany.filter((p) => p.review === key).length}
                  </p>
                </button>
              ))}
            </div>
            {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}

            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
              {(Object.keys(STATE) as State[]).map((key) => (
                <button
                  key={key}
                  onClick={() => setState(state === key ? "all" : key)}
                  aria-pressed={state === key}
                  className={`rounded-2xl border p-3 text-right ${STATE[key].style} ${
                    state === key ? "ring-2 ring-gold-500" : ""
                  }`}
                >
                  <p className="text-xs font-semibold">{STATE[key].label}</p>
                  <p className="text-2xl font-extrabold">
                    {inCompany.filter((p) => p.state === key).length}
                  </p>
                </button>
              ))}
            </div>

            <div className={`${card} p-4 flex flex-col lg:flex-row lg:flex-wrap gap-3 lg:items-center`}>
              <select
                aria-label="الشركة"
                className={select}
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              >
                <option value="all">كل الشركات المتابعة</option>
                {NAMES.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              <select
                aria-label="الشهادة"
                className={`${select} lg:max-w-xs`}
                value={cert}
                onChange={(e) => setCert(e.target.value)}
              >
                <option value="all">كل الشهادات</option>
                {certRows.map((r) => (
                  <option key={r.title} value={r.title}>
                    {r.title} ({r.total})
                  </option>
                ))}
              </select>
              <select
                aria-label="الحالة"
                className={select}
                value={status}
                onChange={(e) => setStatus(e.target.value as typeof status)}
              >
                <option value="all">الجميع</option>
                <option value="has">لديه الشهادة</option>
                <option value="missing">ليست لديه</option>
              </select>
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute right-3.5 top-3" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو رقم الهوية..."
                  className="w-full pr-10 pl-3 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-400"
                />
              </div>
              <button
                onClick={exportCsv}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700"
              >
                <FileSpreadsheet className="w-4 h-4" />
                تنزيل Excel
              </button>
              <button
                onClick={load}
                title="تحديث"
                className="p-2 rounded-xl border border-gray-300 text-gray-600 hover:bg-gray-50"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>

            <CertificateBars
              rows={certRows}
              companies={NAMES}
              selected={cert}
              onSelect={(title) => setCert(cert === title ? "all" : title)}
            />
            <div className={`${card} overflow-hidden`}>
              <p className="px-4 py-3 border-b border-gray-100 text-sm text-gray-600">
                النتائج: <strong>{shown.length}</strong> — لديهم الشهادة المختارة:{" "}
                <strong className="text-emerald-700">{withCert}</strong> من {inCompany.length}
              </p>
              <div className="overflow-auto max-h-[70vh]">
                <table className="w-full text-sm text-right">
                  <thead className="bg-gray-50 text-xs text-gray-600 sticky top-0">
                    <tr>
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">الاسم</th>
                      <th className="py-3 px-4">رقم الهوية</th>
                      <th className="py-3 px-4">الشركة</th>
                      <th className="py-3 px-4">الحالة</th>
                      <th className="py-3 px-4">الإفادات</th>
                      <th className="py-3 px-4">الشهادات</th>
                      <th className="py-3 px-4">المراجعة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {shown.map((p, i) => {
                      const files = p.certs.filter((c) => cert === "all" || c.title === cert);
                      return (
                        <tr key={p.national_id} className="hover:bg-gray-50/70 align-top">
                          <td className="py-2.5 px-4 text-gray-500">{i + 1}</td>
                          <td className="py-2.5 px-4 font-semibold text-obsidian-900">{p.name}</td>
                          <td className="py-2.5 px-4 font-mono" dir="ltr">
                            {p.national_id}
                          </td>
                          <td className="py-2.5 px-4 text-gray-600">{p.company}</td>
                          <td className="py-2.5 px-4">
                            <span className={`text-xs font-semibold px-2 py-1 rounded-lg border whitespace-nowrap ${STATE[p.state].style}`}>
                              {STATE[p.state].label}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 space-y-1">
                            {p.statements.map((f, n) => (
                              <div key={f.id} className="flex items-center gap-2">
                                <span className="text-xs">إفادة {n + 1}</span>
                                <a href={fileUrl(f.file_path)} target="_blank" rel="noopener noreferrer" title={f.file_name}>
                                  <ExternalLink className="w-3.5 h-3.5 text-gray-600" />
                                </a>
                                <a href={fileUrl(f.file_path, true)} title="تحميل">
                                  <Download className="w-3.5 h-3.5 text-gray-600" />
                                </a>
                              </div>
                            ))}
                          </td>
                          <td className="py-2.5 px-4 space-y-1">
                            {files.length === 0 && <span className="text-xs text-red-600">لا يوجد</span>}
                            {files.map((f) => (
                              <div key={f.id} className="flex items-center gap-2">
                                <span className="text-xs">{f.title}</span>
                                <a
                                  href={fileUrl(f.file_path)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="معاينة"
                                  className="text-gray-600 hover:text-obsidian-900"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                                <a
                                  href={fileUrl(f.file_path, true)}
                                  title="تحميل"
                                  className="text-gray-600 hover:text-obsidian-900"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            ))}
                          </td>
                          <td className="py-2.5 px-4">
                            {p.id && p.review ? (
                              <select
                                aria-label={`حالة ${p.name}`}
                                value={p.review}
                                onChange={(e) => setTraineeReview(p.id!, e.target.value as Review)}
                                className={`text-xs font-semibold px-2 py-1 rounded-lg border ${REVIEW[p.review].style}`}
                              >
                                {(Object.keys(REVIEW) as Review[]).map((key) => (
                                  <option key={key} value={key}>
                                    {REVIEW[key].label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs text-gray-400">لم يرسل</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
