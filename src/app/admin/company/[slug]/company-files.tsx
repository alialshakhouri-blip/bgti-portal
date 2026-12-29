"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import AdminHeader from "../../admin-header";
import { AdminFile, useAdminData } from "../../use-admin-data";
import { BUCKET_NAME } from "@/lib/bucket";
import { canonicalCompany } from "@/lib/company";
import { getSupabaseBrowser } from "@/lib/supabase-browser";
import { isStatement, onlyCerts, onlyStatements } from "@/lib/statements";
import { normalizeDigits } from "@/lib/utils";
import { isValidSaPhone, whatsappLink } from "@/lib/phone";
import { buildWhatsappMessage, TemplateKey, WHATSAPP_TEMPLATES } from "@/lib/whatsapp-templates";

const MAX_FILE_SIZE = 50 * 1024 * 1024;
type Section = "certs" | "statements";

interface Person {
  national_id: string;
  name: string;
  group: string;
  phone: string | null;
  inRoster: boolean;
  certs: AdminFile[];
  statements: AdminFile[];
}

// ترتيب الصفحة: من نكلمه أولاً، ومن دورته سارية في الأسفل
const GROUPS = {
  due: { order: 0, label: "خلص وما أرسل — كلّمه", style: "bg-red-50 text-red-700 border-red-200" },
  sent: { order: 1, label: "أرسل شهادة", style: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  unknown: { order: 2, label: "دورته لم تُفحص", style: "bg-gray-50 text-gray-600 border-gray-200" },
  running: { order: 3, label: "دورته سارية", style: "bg-sky-50 text-sky-700 border-sky-200" },
} as const;
type Group = keyof typeof GROUPS;

// دورات تُختار عند رفع شهادة، حتى تتعرف اللوحة على الشهادة بدل اسم الملف العشوائي
const COURSES = [
  "إدارة الموارد البشرية",
  "Effective communication skills in English",
  "المبادئ الأساسية للإدارة المكتبية و السكرتارية",
  "المهارات الاساسية في الاكسل",
  "اساسيات اللحام بالقوس الكهربي",
  "أساسيات الصيانة الميكانيكية",
  "المهارات الأساسية في تمديد الأنابيب",
  "السلامة والصحة المهنية وفقاً لمعايير الاوشا",
];

/** رفع ملف لمتدرب: تحدد نوعه (شهادة أو إفادة)، وللشهادة تحدد الدورة. */
function RowUpload({
  section,
  busy,
  disabled,
  onUpload,
}: {
  section: Section;
  busy: boolean;
  disabled: boolean;
  onUpload: (file: File, kind: Section, course: string) => void;
}) {
  const [picked, setPicked] = useState<Section | null>(null);
  const [course, setCourse] = useState("");
  const kind = picked ?? section;
  const needsCourse = kind === "certs" && !course;
  const field = "px-2 py-1 rounded-lg border border-gray-300 text-xs bg-white";

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <select aria-label="نوع الملف" value={kind} onChange={(e) => setPicked(e.target.value as Section)} className={field}>
        <option value="certs">شهادة</option>
        <option value="statements">إفادة</option>
      </select>
      {kind === "certs" && (
        <select aria-label="الدورة" value={course} onChange={(e) => setCourse(e.target.value)} className={`${field} max-w-[13rem]`}>
          <option value="">اختر الدورة...</option>
          {COURSES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      )}
      <label
        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gold-50 text-gold-700 border border-gold-300 text-xs font-semibold ${
          disabled || needsCourse ? "opacity-50" : "cursor-pointer hover:bg-gold-100"
        }`}
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
        {kind === "certs" ? "رفع شهادة" : "رفع إفادة"}
        <input
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp"
          className="sr-only"
          disabled={disabled || needsCourse}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) onUpload(file, kind, course);
          }}
        />
      </label>
    </div>
  );
}

const fileUrl = (path: string, download?: boolean) =>
  `/api/admin/file?path=${encodeURIComponent(path)}${download ? "&download=1" : ""}`;

export default function CompanyFiles({
  slug,
  company,
  evaluated,
  required,
}: {
  slug: string;
  company: string;
  evaluated: string[];
  required: string[];
}) {
  const { trainees, roster, loading, loaded, error, load } = useAdminData();
  const [section, setSection] = useState<Section>("certs");
  const [search, setSearch] = useState("");
  const [onlyWithFiles, setOnlyWithFiles] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // قائمة الشركة، ومعها من أرسل باسم الشركة وليس في القائمة
  const people = useMemo(() => {
    const byId = new Map(trainees.map((t) => [t.national_id, t]));
    const make = (
      id: string,
      name: string,
      group: string,
      inRoster: boolean,
      rosterPhone: string | null
    ): Person => {
      const files = byId.get(id)?.certificates || [];
      const own = byId.get(id)?.phone || null;
      return {
        national_id: id,
        name,
        group,
        phone: isValidSaPhone(own) ? own : rosterPhone || own,
        inRoster,
        certs: onlyCerts(files),
        statements: onlyStatements(files),
      };
    };
    const mine = roster.filter((r) => r.company === company);
    const inRoster = new Set(mine.map((r) => r.national_id));
    return [
      ...mine.map((r) => make(r.national_id, r.name_ar, r.group_name || "", true, r.phone)),
      ...trainees
        .filter((t) => canonicalCompany(t.company_name) === company && !inRoster.has(t.national_id))
        .map((t) => make(t.national_id, t.trainee_name_ar, "", false, null)),
    ];
  }, [trainees, roster, company]);

  const totals = useMemo(
    () => ({
      certs: people.reduce((n, p) => n + p.certs.length, 0),
      certPeople: people.filter((p) => p.certs.length).length,
      statements: people.reduce((n, p) => n + p.statements.length, 0),
      statementPeople: people.filter((p) => p.statements.length).length,
    }),
    [people]
  );

  const groupOf = useMemo(() => {
    const checked = new Set(evaluated);
    const due = new Set(required);
    return new Map<string, Group>(
      people.map((p) => {
        const id = p.national_id;
        if (p.certs.length) return [id, "sent"];
        if (due.has(id)) return [id, "due"];
        return [id, checked.has(id) ? "running" : "unknown"];
      })
    );
  }, [people, evaluated, required]);

  const shown = useMemo(() => {
    const q = normalizeDigits(search).toLowerCase();
    const list = people.filter(
      (p) =>
        (!onlyWithFiles || p[section].length > 0) &&
        (!q ||
          p.national_id.includes(q) ||
          p.name.toLowerCase().includes(q) ||
          p.group.toLowerCase().includes(q))
    );
    const rank = (p: Person) => GROUPS[groupOf.get(p.national_id)!].order;
    return list.sort((a, b) => rank(a) - rank(b));
  }, [people, search, onlyWithFiles, section, groupOf]);

  const [template, setTemplate] = useState<TemplateKey>("remaining");

  // رفع برقم الهوية دون البحث في الجدول
  const [uploadId, setUploadId] = useState("");
  const typedId = normalizeDigits(uploadId).replace(/\D/g, "").slice(0, 10);
  const target = typedId.length === 10 ? people.find((p) => p.national_id === typedId) : undefined;

  const sendWhatsapp = (person: Person) => {
    const link = whatsappLink(
      person.phone,
      buildWhatsappMessage(template, person.name, company, window.location.origin)
    );
    if (link) window.open(link, "_blank", "noopener,noreferrer");
  };

  const uploadCertificate = async (person: Person, file: File, course: string) => {
    const post = async (url: string, body: object) => {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر رفع الشهادة.");
      return data;
    };
    const urls = await post("/api/admin/import-upload-urls", {
      items: [{ national_id: person.national_id, file_name: file.name }],
    });
    const target = urls.items[0];
    const { error: upErr } = await getSupabaseBrowser()
      .storage.from(BUCKET_NAME)
      .uploadToSignedUrl(target.path, target.token, file, {
        contentType: file.type || "application/octet-stream",
      });
    if (upErr) throw new Error(upErr.message);
    const result = await post("/api/admin/import-commit", {
      entries: [
        { national_id: person.national_id, course_name: course, file_path: target.path, file_name: file.name },
      ],
    });
    if (!result.saved) {
      throw new Error(result.failed?.[0]?.reason || "هذه الشهادة موجودة من قبل.");
    }
  };

  const upload = async (person: Person, file: File, kind: Section, course: string) => {
    setMessage(null);
    if (file.size > MAX_FILE_SIZE) {
      setMessage({ ok: false, text: "حجم الملف أكبر من 50 ميجابايت." });
      return;
    }
    setBusyId(person.national_id);
    try {
      if (kind === "certs") {
        await uploadCertificate(person, file, course);
        setMessage({ ok: true, text: `تم رفع شهادة ${person.name}.` });
        await load();
        return;
      }
      const call = async (method: string, body: object) => {
        const res = await fetch("/api/admin/statements", {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "تعذر رفع الإفادة.");
        return data;
      };
      const target = await call("POST", { national_id: person.national_id, file_name: file.name });
      const { error: upErr } = await getSupabaseBrowser()
        .storage.from(BUCKET_NAME)
        .uploadToSignedUrl(target.path, target.token, file, {
          contentType: file.type || "application/octet-stream",
        });
      if (upErr) throw new Error(upErr.message);
      await call("PUT", {
        national_id: person.national_id,
        company_name: company,
        path: target.path,
        file_name: file.name,
      });
      setMessage({ ok: true, text: `تم رفع إفادة ${person.name}.` });
      await load();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "تعذر رفع الإفادة." });
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (person: Person, file: AdminFile) => {
    if (!isStatement(file) || !confirm(`حذف إفادة ${person.name} (${file.file_name})؟`)) return;
    setMessage(null);
    const res = await fetch(`/api/admin/statements?id=${encodeURIComponent(file.id)}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage({ ok: false, text: data.error || "تعذر الحذف." });
      return;
    }
    await load();
  };

  const tabs = [
    { key: "certs" as const, label: "الشهادات", icon: Award, files: totals.certs, people: totals.certPeople },
    {
      key: "statements" as const,
      label: "الإفادات",
      icon: FileText,
      files: totals.statements,
      people: totals.statementPeople,
    },
  ];

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <AdminHeader title={`${company} — الشهادات والإفادات`} current={`/admin/company/${slug}`} />

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gold-50 text-gold-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">المتدربون</p>
              <p className="text-xl font-extrabold text-obsidian-900">{loaded ? people.length : "—"}</p>
            </div>
          </div>
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setSection(t.key)}
              aria-pressed={section === t.key}
              className={`text-right bg-white rounded-2xl border-2 p-4 flex items-center gap-3 ${
                section === t.key ? "border-gold-500" : "border-gray-200 hover:bg-gray-50"
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <t.icon className="w-5 h-5" />
              </div>
              <div>
                <p className="text-xs text-gray-500">{t.label}</p>
                <p className="text-xl font-extrabold text-obsidian-900">{loaded ? t.files : "—"}</p>
                {loaded && <p className="text-[11px] text-gray-500">لـ {t.people} متدرب</p>}
              </div>
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row gap-3 sm:items-center">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute right-3.5 top-3" />
            <input
              type="text"
              placeholder="ابحث بالاسم أو رقم الهوية أو المجموعة..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pr-10 pl-3 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-400"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={onlyWithFiles}
              onChange={(e) => setOnlyWithFiles(e.target.checked)}
            />
            من لديه {section === "certs" ? "شهادات" : "إفادات"} فقط
          </label>
          <button
            onClick={load}
            className="p-2 rounded-xl border border-gray-300 hover:bg-gray-50 text-gray-600"
            title="تحديث"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        <label className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row gap-2 sm:items-center text-sm">
          <span className="font-bold text-obsidian-900">قالب رسالة واتساب</span>
          <select
            value={template}
            onChange={(e) => setTemplate(e.target.value as TemplateKey)}
            className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white"
          >
            {WHATSAPP_TEMPLATES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        {loaded && (
          <div className="bg-white rounded-2xl border-2 border-gold-300 p-4 space-y-2 text-sm">
            <p className="font-bold text-obsidian-900">رفع ملف برقم الهوية</p>
            <input
              aria-label="رقم الهوية للرفع"
              inputMode="numeric"
              dir="ltr"
              value={uploadId}
              onChange={(e) => setUploadId(e.target.value)}
              placeholder="1XXXXXXXXX"
              className="w-full sm:w-64 px-3 py-2 rounded-xl border border-gray-300 font-mono focus:outline-none focus:ring-2 focus:ring-gold-400"
            />
            {typedId.length === 10 &&
              (target ? (
                <>
                  <p className="font-semibold text-emerald-700">
                    {target.name} — لديه {target.certs.length} شهادة و{target.statements.length} إفادة
                  </p>
                  <RowUpload
                    key={target.national_id}
                    section={section}
                    busy={busyId === target.national_id}
                    disabled={busyId !== null}
                    onUpload={(file, kind, course) => upload(target, file, kind, course)}
                  />
                </>
              ) : (
                <p className="text-red-600">هذه الهوية ليست في {company}.</p>
              ))}
          </div>
        )}

        {message && (
          <div
            role="status"
            className={`p-3 rounded-xl border text-sm ${
              message.ok
                ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            {message.text}
          </div>
        )}

        {loaded && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(Object.keys(GROUPS) as Group[]).map((key) => (
              <div key={key} className={`rounded-2xl border p-3 ${GROUPS[key].style}`}>
                <p className="text-xs font-semibold">{GROUPS[key].label}</p>
                <p className="text-2xl font-extrabold">
                  {people.filter((p) => groupOf.get(p.national_id) === key).length}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
          {error ? (
            <div className="p-8 text-center text-red-600 text-sm">{error}</div>
          ) : !loaded ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-gold-600" />
            </div>
          ) : shown.length === 0 ? (
            <div className="p-10 text-center text-gray-500 text-sm">لا توجد بيانات مطابقة حالياً.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600">
                  <tr>
                    <th className="py-3 px-4 font-bold">#</th>
                    <th className="py-3 px-4 font-bold">الاسم</th>
                    <th className="py-3 px-4 font-bold">رقم الهوية</th>
                    <th className="py-3 px-4 font-bold">المجموعة</th>
                    <th className="py-3 px-4 font-bold">{section === "certs" ? "الشهادات" : "الإفادات"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {shown.map((p, i) => (
                    <tr key={p.national_id} className="hover:bg-gray-50/70 align-top">
                      <td className="py-3 px-4 text-gray-500">{i + 1}</td>
                      <td className="py-3 px-4 font-semibold text-obsidian-900">
                        {p.name}
                        <span
                          className={`block w-fit mt-1 px-2 py-0.5 rounded-lg border text-[11px] ${GROUPS[groupOf.get(p.national_id)!].style}`}
                        >
                          {GROUPS[groupOf.get(p.national_id)!].label}
                        </span>
                        <div className="mt-1">
                          <button
                            onClick={() => sendWhatsapp(p)}
                            disabled={!isValidSaPhone(p.phone)}
                            title={isValidSaPhone(p.phone) ? "إرسال رسالة واتساب" : "لا يوجد رقم صالح"}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#25D366] text-white text-xs font-semibold disabled:bg-gray-100 disabled:text-gray-400"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            واتساب
                          </button>
                        </div>
                        {!p.inRoster && (
                          <div className="text-[11px] font-semibold text-amber-700">خارج قائمة الشركة</div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono" dir="ltr">
                        {p.national_id}
                      </td>
                      <td className="py-3 px-4 text-gray-600">{p.group}</td>
                      <td className="py-3 px-4 space-y-1.5">
                        {p[section].length === 0 && <div className="text-xs text-gray-400">لا يوجد</div>}
                        {p[section].map((f) => (
                          <div key={f.id} className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs text-obsidian-900 break-all">{f.course_name}</span>
                            <a
                              href={fileUrl(f.file_path)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-300 text-xs font-semibold hover:bg-gray-50"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              معاينة
                            </a>
                            <a
                              href={fileUrl(f.file_path, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-obsidian-900 text-gold-300 text-xs font-semibold hover:bg-obsidian-800"
                            >
                              <Download className="w-3.5 h-3.5" />
                              تحميل
                            </a>
                            {section === "statements" && (
                              <button
                                onClick={() => remove(p, f)}
                                className="p-1 rounded-lg text-red-600 hover:bg-red-50"
                                title="حذف الإفادة"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ))}
                        <RowUpload
                          section={section}
                          busy={busyId === p.national_id}
                          disabled={busyId !== null}
                          onUpload={(file, kind, course) => upload(p, file, kind, course)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
