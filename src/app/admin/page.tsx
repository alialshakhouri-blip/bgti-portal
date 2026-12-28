"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Download,
  FileSpreadsheet,
  FolderArchive,
  Search,
  LogOut,
  Eye,
  Trash2,
  Lock,
  ArrowRight,
  Users,
  Award,
  Clock,
  CheckCircle,
  X,
  ExternalLink,
  Loader2,
  RefreshCw,
  MessageCircle,
  Plus,
  Building2,
  Pencil,
  AlertTriangle,
  Filter,
} from "lucide-react";
import {
  Company,
  DEFAULT_COMPANIES,
  SINOPEC_NAME,
  canonicalCompany,
  companyFileTag,
} from "@/lib/company";
import { isValidSaPhone, normalizeSaPhone, whatsappLink } from "@/lib/phone";
import { buildWhatsappMessage, TemplateKey, WHATSAPP_TEMPLATES } from "@/lib/whatsapp-templates";
import { hasSubmitted, isStatement, onlyCerts, onlyStatements } from "@/lib/statements";
import { COMPANY_PAGES } from "@/lib/company-pages";

interface Certificate {
  id: string;
  course_name: string;
  certificate_number: string | null;
  start_date?: string | null;
  file_path: string;
  file_name: string;
  created_at: string;
}

interface Trainee {
  id: string;
  national_id: string;
  company_name: string;
  trainee_name_ar: string;
  trainee_name_en: string | null;
  phone: string | null;
  national_id_file_path: string | null;
  national_id_file_name: string | null;
  status: "pending" | "approved" | "needs_review";
  notes: string | null;
  source?: string | null;
  created_at: string;
  certificates: Certificate[];
}

interface RosterItem {
  national_id: string;
  name_ar: string;
  group_name: string | null;
  company: string;
  phone: string | null;
}

type DownloadPhase = "idle" | "links" | "files" | "zip" | "done" | "error";
interface DownloadState {
  phase: DownloadPhase;
  trainees: number;
  total: number;
  done: number;
  failed: number;
  bytes: number;
  zipPercent: number;
  startedAt: number;
  fileName: string;
  error: string;
}
const IDLE_DOWNLOAD: DownloadState = {
  phase: "idle",
  trainees: 0,
  total: 0,
  done: 0,
  failed: 0,
  bytes: 0,
  zipPercent: 0,
  startedAt: 0,
  fileName: "",
  error: "",
};

const isImported = (t: { source?: string | null }) => t.source === "import";
const safePart = (s: string) => (s || "").replace(/[\\/:*?"<>|]/g, "-").trim();
const formatMB = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;
const formatElapsed = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export default function AdminDashboardPage() {
  const [company, setCompany] = useState<string>("all");
  const [companies, setCompanies] = useState<Company[]>(
    DEFAULT_COMPANIES.map((name) => ({ name, active: true }))
  );
  const [companiesFromDb, setCompaniesFromDb] = useState(false);
  const [showCompanies, setShowCompanies] = useState(false);
  const [newCompany, setNewCompany] = useState("");
  const [companyMsg, setCompanyMsg] = useState<string | null>(null);
  const [roster, setRoster] = useState<RosterItem[]>([]);
  const [rosterEnabled, setRosterEnabled] = useState(false);
  const [view, setView] = useState<"sent" | "missing">("sent");
  const [copied, setCopied] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [trainees, setTrainees] = useState<Trainee[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedTrainee, setSelectedTrainee] = useState<Trainee | null>(null);
  // نافذة التنزيل: خيارات الفلترة ثم شريط التقدم حتى يُحفظ الملف
  const [dlOptionsOpen, setDlOptionsOpen] = useState(false);
  const [dlCompany, setDlCompany] = useState<string>("all");
  const [dlSource, setDlSource] = useState<"all" | "portal" | "import">("all");
  const [dlStatus, setDlStatus] = useState<string>("all");
  const [dl, setDl] = useState<DownloadState>(IDLE_DOWNLOAD);
  const downloadingZip = dl.phase !== "idle" && dl.phase !== "done" && dl.phase !== "error";

  const checkAuth = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/auth");
      const data = await res.json();
      setAuthenticated(Boolean(data.authenticated));
    } catch {
      setAuthenticated(false);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  const loadTrainees = useCallback(async () => {
    setLoading(true);
    setFetchError(null);
    try {
      const res = await fetch("/api/admin/trainees");
      const data = await res.json();
      if (!res.ok) {
        setFetchError(data.error || "تعذر جلب البيانات.");
        return;
      }
      const list: RosterItem[] = data.roster || [];
      const enabled = Boolean(data.rosterEnabled);
      setRoster(list);
      setRosterEnabled(enabled);
      // عند وجود قائمة ساينوبك: لا يظهر من ساينوبك إلا المتدربون المطلوبون.
      // باقي الشركات (هونداي...) تظهر كلها.
      const sinopecIds = new Set(
        list.filter((r) => r.company === SINOPEC_NAME).map((r) => r.national_id)
      );
      const all: Trainee[] = data.trainees || [];
      setTrainees(
        enabled && sinopecIds.size > 0
          ? all.filter(
              (t) =>
                canonicalCompany(t.company_name) !== SINOPEC_NAME ||
                sinopecIds.has(t.national_id)
            )
          : all
      );
      const cRes = await fetch("/api/admin/companies");
      if (cRes.ok) {
        const cData = await cRes.json();
        if (Array.isArray(cData.companies)) setCompanies(cData.companies);
        setCompaniesFromDb(Boolean(cData.fromDb));
      }
    } catch {
      setFetchError("تعذر الاتصال بالخادم.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (authenticated) {
      loadTrainees();
    }
  }, [authenticated, loadTrainees]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || "كلمة المرور غير صحيحة.");
        return;
      }
      setAuthenticated(true);
      setPassword("");
    } catch {
      setLoginError("تعذر الاتصال بالخادم.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
    setTrainees([]);
  };

  const updateStatus = async (id: string, status: Trainee["status"]) => {
    try {
      const res = await fetch("/api/admin/trainees", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (res.ok) {
        setTrainees((prev) =>
          prev.map((t) => (t.id === id ? { ...t, status } : t))
        );
        if (selectedTrainee?.id === id) {
          setSelectedTrainee({ ...selectedTrainee, status });
        }
      }
    } catch {
      // ignore
    }
  };

  const deleteTrainee = async (id: string, nationalId: string) => {
    if (!confirm(`هل أنت متأكد من حذف سجل المتدرب (${nationalId}) وجميع ملفاته؟`)) {
      return;
    }
    const res = await fetch(`/api/admin/trainees?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setTrainees((prev) => prev.filter((t) => t.id !== id));
      if (selectedTrainee?.id === id) setSelectedTrainee(null);
    }
  };

  const deleteCertificate = async (cert: Certificate) => {
    if (!confirm(`حذف الملف «${cert.course_name}» نهائياً؟ لا يمكن استرجاعه.`)) return;
    const res = await fetch(`/api/admin/certificates?id=${encodeURIComponent(cert.id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "تعذر حذف الملف.");
      return;
    }
    const without = (t: Trainee) => ({
      ...t,
      certificates: t.certificates.filter((c) => c.id !== cert.id),
    });
    setTrainees((prev) => prev.map(without));
    setSelectedTrainee((t) => (t ? without(t) : t));
  };

  const openDownloadOptions = () => {
    setDlCompany(company);
    setDlStatus(statusFilter);
    setDlSource("all");
    setDlOptionsOpen(true);
  };

  // تنزيل سريع: كل ملفات الشركة المعروضة حالياً بدون أي اختيار
  const quickDownload = () =>
    handleDownloadZip({ company, status: "all", source: "all" });

  const handleDownloadZip = async (
    opts?: { company: string; status: string; source: "all" | "portal" | "import" }
  ) => {
    // يبني الـ ZIP داخل المتصفح: الملفات تُنزَّل مباشرة من Supabase بروابط موقّعة
    // (بدون المرور بحدود الحجم والوقت في Vercel).
    const o = opts ?? { company: dlCompany, status: dlStatus, source: dlSource };
    const list = opts
      ? trainees.filter(
          (t) =>
            (o.company === "all" || canonicalCompany(t.company_name) === o.company) &&
            (o.status === "all" || t.status === o.status) &&
            (o.source === "all" || (o.source === "import" ? isImported(t) : !isImported(t)))
        )
      : downloadList;
    if (list.length === 0) return;
    setDlOptionsOpen(false);
    const tag = companyFileTag(o.company);
    const srcTag = o.source === "import" ? "-Imported" : o.source === "portal" ? "-Portal" : "";
    const fileName = `BGTI-${tag}${srcTag}-Trainees-${new Date().toISOString().slice(0, 10)}.zip`;
    const byCompany = o.company === "all";
    setDl({ ...IDLE_DOWNLOAD, phase: "links", trainees: list.length, startedAt: Date.now(), fileName });
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();

      type Job = { path: string; zipName: string };
      const jobs: Job[] = [];
      for (const t of list) {
        const safeName = safePart(t.trainee_name_ar);
        const base = `${t.national_id}${safeName ? " - " + safeName : ""}`;
        // عند تنزيل كل الشركات: مجلد لكل شركة حتى لا تختلط الملفات
        const dir = byCompany ? `${safePart(canonicalCompany(t.company_name))}/${base}` : base;
        if (t.national_id_file_path) {
          const ext = t.national_id_file_path.split(".").pop() || "bin";
          jobs.push({
            path: t.national_id_file_path,
            zipName: `${dir}/الهوية الوطنية.${ext}`,
          });
        }
        const addFiles = (files: Certificate[], label: string) =>
          files.forEach((c, i) => {
            const ext = c.file_path.split(".").pop() || "bin";
            jobs.push({ path: c.file_path, zipName: `${dir}/${label} ${i + 1}.${ext}` });
          });
        addFiles(onlyCerts(t.certificates), "شهادة");
        addFiles(onlyStatements(t.certificates), "إفادة");
      }

      setDl((d) => ({ ...d, total: jobs.length }));
      // روابط التنزيل على دفعات
      const urlMap = new Map<string, string>();
      for (let i = 0; i < jobs.length; i += 100) {
        const chunk = jobs.slice(i, i + 100).map((j) => j.path);
        const res = await fetch("/api/admin/signed-urls", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paths: chunk }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "تعذر تجهيز الروابط.");
        for (const item of data.urls as { path: string; url: string }[]) {
          urlMap.set(item.path, item.url);
        }
      }

      setDl((d) => ({ ...d, phase: "files" }));
      let done = 0;
      let failed = 0;
      let bytes = 0;
      const queue = [...jobs];
      const worker = async () => {
        while (queue.length > 0) {
          const job = queue.shift()!;
          const url = urlMap.get(job.path);
          try {
            if (!url) throw new Error("no url");
            const r = await fetch(url);
            if (!r.ok) throw new Error(String(r.status));
            const b = await r.blob();
            bytes += b.size;
            zip.file(job.zipName, b);
          } catch {
            failed++;
          }
          done++;
          setDl((d) => ({ ...d, done, failed, bytes }));
        }
      };
      await Promise.all([worker(), worker(), worker(), worker(), worker()]);

      setDl((d) => ({ ...d, phase: "zip", zipPercent: 0 }));
      let lastPct = -1;
      const blob = await zip.generateAsync({ type: "blob", compression: "STORE" }, (meta) => {
        const p = Math.floor(meta.percent);
        if (p !== lastPct) {
          lastPct = p;
          setDl((d) => ({ ...d, zipPercent: p }));
        }
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 120000);
      setDl((d) => ({ ...d, phase: "done", bytes: blob.size }));
    } catch (e) {
      setDl((d) => ({
        ...d,
        phase: "error",
        error: e instanceof Error ? e.message : "تعذر إنشاء الملف المضغوط.",
      }));
    }
  };

  // تحذير عند محاولة إغلاق الصفحة أثناء التنزيل
  useEffect(() => {
    if (!downloadingZip) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [downloadingZip]);

  // عدّاد الوقت أثناء التنزيل
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!downloadingZip) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [downloadingZip]);

  // من أرسل فعلاً (سجل الإفادة وحدها لا يُحسب إرسالاً)
  const submitted = useMemo(() => trainees.filter(hasSubmitted), [trainees]);

  // المتدربون وقائمة المطلوبين للشركة المختارة
  const companyTrainees = useMemo(
    () =>
      company === "all"
        ? submitted
        : submitted.filter((t) => canonicalCompany(t.company_name) === company),
    [submitted, company]
  );
  const companyRoster = useMemo(
    () => (company === "all" ? roster : roster.filter((r) => r.company === company)),
    [roster, company]
  );
  const companyCounts = useMemo(() => {
    const c: Record<string, number> = { all: submitted.length };
    for (const t of submitted) {
      const k = canonicalCompany(t.company_name);
      c[k] = (c[k] || 0) + 1;
    }
    return c;
  }, [submitted]);
  const companyQuery = company === "all" ? "" : `?company=${encodeURIComponent(company)}`;
  const companyTitle = company === "all" ? "كل الشركات" : company;
  // التبويبات: الشركات المسجلة + أي شركة لها متدربون وليست في القائمة
  const companyTabs = useMemo(() => {
    const names = companies.map((c) => c.name);
    for (const k of Object.keys(companyCounts)) if (k !== "all" && !names.includes(k)) names.push(k);
    return ["all", ...names];
  }, [companies, companyCounts]);

  const addCompany = async () => {
    setCompanyMsg(null);
    const res = await fetch("/api/admin/companies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newCompany }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCompanyMsg(data.error || "تعذر إضافة الشركة.");
      return;
    }
    setNewCompany("");
    setCompanies((prev) => [...prev.filter((c) => c.name !== data.company.name), data.company]);
    setCompaniesFromDb(true);
  };

  const toggleCompany = async (c: Company) => {
    if (!c.id) return;
    const res = await fetch("/api/admin/companies", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: c.id, active: !c.active }),
    });
    if (res.ok) {
      setCompanies((prev) => prev.map((x) => (x.id === c.id ? { ...x, active: !c.active } : x)));
    }
  };

  // تحديث رقم الجوال (يُحفظ في قاعدة البيانات ويُستخدم لزر الواتساب)
  const editPhone = async (r: RosterItem) => {
    const input = prompt(`رقم جوال ${r.name_ar} (05xxxxxxxx):`, r.phone || "");
    if (input === null) return;
    if (!isValidSaPhone(input)) {
      alert("الرقم غير صالح. اكتبه بصيغة 05xxxxxxxx، ولا يقبل رقم ينتهي بـ 000.");
      return;
    }
    const res = await fetch("/api/admin/contacts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ national_id: r.national_id, phone: input }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error || "تعذر حفظ الرقم.");
      return;
    }
    setRoster((prev) =>
      prev.map((x) => (x.national_id === r.national_id ? { ...x, phone: data.phone } : x))
    );
  };

  const [template, setTemplate] = useState<TemplateKey>("reminder");

  const sendWhatsapp = (r: { name_ar: string; company: string; phone: string | null }) => {
    const msg = buildWhatsappMessage(template, r.name_ar, r.company, window.location.origin);
    const link = whatsappLink(r.phone, msg);
    if (!link) {
      alert(
        r.phone
          ? `الرقم ${r.phone} غير صالح. حدّث الرقم أولاً.`
          : "لا يوجد رقم جوال لهذا المتدرب. أضف الرقم أولاً من زر «تحديث الرقم»."
      );
      return;
    }
    window.open(link, "_blank", "noopener,noreferrer");
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companyTrainees.filter((t) => {
      const matchesStatus = statusFilter === "all" || t.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        t.national_id.includes(q) ||
        t.trainee_name_ar.toLowerCase().includes(q) ||
        (t.trainee_name_en || "").toLowerCase().includes(q) ||
        (t.phone || "").includes(q)
      );
    });
  }, [companyTrainees, search, statusFilter]);

  // المتدربون حسب خيارات نافذة التنزيل
  const downloadList = useMemo(
    () =>
      trainees.filter(
        (t) =>
          (dlCompany === "all" || canonicalCompany(t.company_name) === dlCompany) &&
          (dlStatus === "all" || t.status === dlStatus) &&
          (dlSource === "all" || (dlSource === "import" ? isImported(t) : !isImported(t)))
      ),
    [trainees, dlCompany, dlStatus, dlSource]
  );
  const downloadFileCount = useMemo(
    () =>
      downloadList.reduce(
        (n, t) => n + (t.national_id_file_path ? 1 : 0) + (t.certificates?.length || 0),
        0
      ),
    [downloadList]
  );

  const missing = useMemo(() => {
    if (!rosterEnabled) return [];
    const sent = new Set(submitted.map((t) => t.national_id));
    const q = search.trim().toLowerCase();
    return companyRoster.filter(
      (r) =>
        !sent.has(r.national_id) &&
        (!q ||
          r.national_id.includes(q) ||
          r.name_ar.toLowerCase().includes(q) ||
          (r.group_name || "").toLowerCase().includes(q))
    );
  }, [companyRoster, submitted, rosterEnabled, search]);

  const missingAll = useMemo(() => {
    const sent = new Set(submitted.map((t) => t.national_id));
    return companyRoster.filter((r) => !sent.has(r.national_id));
  }, [companyRoster, submitted]);

  const copyMissing = async () => {
    const text = missingAll
      .map((r) => `${r.name_ar}\t${r.national_id}\t${r.phone || ""}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("تعذر النسخ.");
    }
  };

  const stats = useMemo(() => {
    const totalCerts = companyTrainees.reduce(
      (sum, t) => sum + onlyCerts(t.certificates).length,
      0
    );
    const approved = companyTrainees.filter((t) => t.status === "approved").length;
    const pending = companyTrainees.filter((t) => t.status === "pending").length;
    return {
      totalTrainees: companyTrainees.length,
      totalCerts,
      approved,
      pending,
    };
  }, [companyTrainees]);

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA]">
        <Loader2 className="w-8 h-8 animate-spin text-gold-600" />
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] px-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col items-center text-center mb-6">
            <img
              src="/bgti-logo.png"
              alt="BGTI"
              className="h-14 w-auto object-contain mb-3"
            />
            <h1 className="text-lg font-bold text-obsidian-900">
              لوحة إدارة معهد الذهب الأسود
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              أدخل كلمة مرور الإدارة لعرض البيانات وتصدير الملفات
            </p>
          </div>

          {loginError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
              {loginError}
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-obsidian-800 mb-1.5">
                كلمة المرور
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute right-3 top-3" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pr-10 pl-3 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-400"
                  dir="ltr"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full py-2.5 rounded-xl bg-obsidian-950 text-gold-300 font-bold text-sm hover:bg-obsidian-900 transition flex items-center justify-center gap-2"
            >
              {loggingIn ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <span>دخول</span>
              )}
            </button>
          </form>

          <div className="mt-5 text-center">
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-obsidian-900"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>العودة لنموذج المتدربين</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col">
      {/* Top Navbar */}
      <header className="bg-obsidian-950 text-white border-b border-gold-500/30">
        <div className="max-w-6xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-white rounded-lg p-1">
              <img
                src="/bgti-logo.png"
                alt="BGTI"
                className="h-9 w-auto object-contain"
              />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-gold-300">
                لوحة الإدارة — معهد الذهب الأسود العالي للتدريب
              </h1>
              <p className="text-xs text-gray-300">
                متدربو الشركات — الشهادات والهويات الوطنية
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/dashboard"
              className="text-xs px-3 py-1.5 rounded-lg border border-gold-500 text-gold-300 hover:bg-obsidian-800 transition"
            >
              أرقام الإدارة
            </Link>
            {Object.entries(COMPANY_PAGES).map(([slug, name]) => (
              <Link
                key={slug}
                href={`/admin/company/${slug}`}
                className="text-xs px-3 py-1.5 rounded-lg border border-gold-500 text-gold-300 hover:bg-obsidian-800 transition"
              >
                {name}: الشهادات والإفادات
              </Link>
            ))}
            <Link
              href="/"
              className="text-xs px-3 py-1.5 rounded-lg border border-gray-700 text-gray-200 hover:bg-obsidian-800 transition"
            >
              نموذج المتدربين
            </Link>
            <button
              onClick={handleLogout}
              className="text-xs px-3 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 hover:bg-red-500/20 transition inline-flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto px-4 py-6 space-y-6 flex-1">
        {/* اختيار الشركة */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="الشركة">
          {companyTabs.map((key) => (
            <button
              key={key}
              role="tab"
              aria-selected={company === key}
              onClick={() => {
                setCompany(key);
                setView("sent");
              }}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition ${
                company === key
                  ? "bg-obsidian-950 text-gold-300 border-obsidian-950"
                  : "bg-white text-obsidian-900 border-gray-300 hover:bg-gray-50"
              }`}
            >
              <span>{key === "all" ? "كل الشركات" : key}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] ${
                  company === key ? "bg-gold-300/20" : "bg-gray-100 text-gray-600"
                }`}
              >
                {companyCounts[key] || 0}
              </span>
            </button>
          ))}
          <button
            onClick={() => setShowCompanies((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-bold border border-dashed border-gold-400 text-gold-700 hover:bg-gold-50"
          >
            <Building2 className="w-4 h-4" />
            <span>إدارة الشركات</span>
          </button>
        </div>

        {/* إدارة الشركات: تظهر في نموذج التسجيل */}
        {showCompanies && (
          <div className="bg-white rounded-2xl border border-gold-200 p-4 sm:p-5 shadow-sm space-y-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-obsidian-900">
                الشركات في نموذج التسجيل
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                المتدرب يختار شركته من هذه القائمة. الشركة المخفية لا تظهر في النموذج، وتبقى
                ملفاتها في اللوحة.
              </p>
            </div>
            {!companiesFromDb && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  القائمة الحالية افتراضية. لإضافة شركات أو إخفائها شغّل ملف
                  supabase/migrations/2026-12-21-multi-company.sql في Supabase.
                </span>
              </div>
            )}
            <ul className="divide-y divide-gray-100 border border-gray-200 rounded-xl">
              {companies.map((c) => (
                <li key={c.name} className="flex items-center justify-between px-3 py-2.5">
                  <span
                    className={`text-sm font-semibold ${
                      c.active ? "text-obsidian-900" : "text-gray-400 line-through"
                    }`}
                  >
                    {c.name}
                  </span>
                  {c.id && (
                    <button
                      onClick={() => toggleCompany(c)}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-lg border ${
                        c.active
                          ? "border-gray-300 text-gray-700 hover:bg-gray-50"
                          : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                      }`}
                    >
                      {c.active ? "إخفاء من النموذج" : "إظهار في النموذج"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addCompany();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
                placeholder="اسم الشركة الجديدة"
                aria-label="اسم الشركة الجديدة"
                className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-400"
              />
              <button
                type="submit"
                disabled={newCompany.trim().length < 2}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-obsidian-950 text-gold-300 text-sm font-bold disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة</span>
              </button>
            </form>
            {companyMsg && <p className="text-xs text-red-600">{companyMsg}</p>}
          </div>
        )}

        {/* Export Action Bar */}
        <div className="bg-white rounded-2xl border border-gold-200 p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-obsidian-900">
              تصدير البيانات والملفات
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              تحميل ملف البيانات (CSV / Excel) أو ملف مضغوط (ZIP) يحتوي مجلداً لكل
              متدرب برقم هويته وبداخله الهوية والشهادات
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={`/api/admin/export-csv${companyQuery}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تنزيل ملف البيانات (CSV)</span>
            </a>

            <button
              onClick={quickDownload}
              disabled={downloadingZip || trainees.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-obsidian-950 text-gold-300 text-xs sm:text-sm font-bold hover:bg-obsidian-800 disabled:opacity-50 transition shadow-sm"
            >
              {downloadingZip ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderArchive className="w-4 h-4" />
              )}
              <span>{downloadingZip ? "جاري التنزيل..." : "تنزيل"}</span>
            </button>
            <button
              onClick={openDownloadOptions}
              disabled={downloadingZip || trainees.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-obsidian-900 border border-gray-300 text-xs sm:text-sm font-bold hover:bg-gray-50 disabled:opacity-50 transition"
            >
              <Filter className="w-4 h-4" />
              <span>تنزيل مخصص (فلترة)</span>
            </button>
          </div>
        </div>

        {/* قائمة المطلوبين: من أرسل ومن لم يرسل */}
        {rosterEnabled && companyRoster.length > 0 && (
          <div className="bg-white rounded-2xl border border-gold-200 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-obsidian-900">
                  تسليم الشهادات — {companyTitle}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  أرسل{" "}
                  <strong className="text-emerald-700">
                    {companyRoster.length - missingAll.length}
                  </strong>{" "}
                  من {companyRoster.length} — لم يرسل{" "}
                  <strong className="text-red-600">{missingAll.length}</strong>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setView(view === "missing" ? "sent" : "missing")}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold border transition ${
                    view === "missing"
                      ? "bg-red-600 text-white border-red-600"
                      : "bg-red-50 text-red-700 border-red-200 hover:bg-red-100"
                  }`}
                >
                  <Users className="w-4 h-4" />
                  <span>
                    {view === "missing"
                      ? "الرجوع لمن أرسل"
                      : `من لم يرسل (${missingAll.length})`}
                  </span>
                </button>
                <Link
                  href="/admin/import"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gold-50 text-gold-700 border border-gold-300 text-xs sm:text-sm font-bold hover:bg-gold-100 transition"
                >
                  <FolderArchive className="w-4 h-4" />
                  <span>رفع شهادات بالجملة</span>
                </Link>
                <a
                  href={`/api/admin/export-roster${companyQuery}`}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition shadow-sm"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>تنزيل Excel (من أرسل ومن لم يرسل)</span>
                </a>
              </div>
            </div>
            <div className="h-2.5 rounded-full bg-red-100 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{
                  width: `${
                    companyRoster.length
                      ? ((companyRoster.length - missingAll.length) / companyRoster.length) * 100
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gold-50 text-gold-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">إجمالي المتدربين</p>
              <p className="text-xl font-extrabold text-obsidian-900">
                {stats.totalTrainees}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">إجمالي الشهادات</p>
              <p className="text-xl font-extrabold text-obsidian-900">
                {stats.totalCerts}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">قيد المراجعة</p>
              <p className="text-xl font-extrabold text-obsidian-900">
                {stats.pending}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-gray-500">معتمد</p>
              <p className="text-xl font-extrabold text-obsidian-900">
                {stats.approved}
              </p>
            </div>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute right-3.5 top-3" />
            <input
              type="text"
              placeholder="ابحث برقم الهوية أو الاسم أو الجوال..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pr-10 pl-3 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-gold-400"
            />
          </div>

          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gold-400"
            >
              <option value="all">كل الحالات</option>
              <option value="pending">قيد المراجعة</option>
              <option value="approved">معتمد</option>
              <option value="needs_review">يحتاج مراجعة</option>
            </select>

            <button
              onClick={loadTrainees}
              className="p-2 rounded-xl border border-gray-300 hover:bg-gray-50 text-gray-600"
              title="تحديث"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* قالب رسالة واتساب المستخدم في أزرار الإرسال */}
        <label className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row gap-2 sm:items-center text-sm">
          <span className="font-bold text-obsidian-900 flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-emerald-600" />
            قالب رسالة واتساب
          </span>
          <select
            value={template}
            onChange={(e) => setTemplate(e.target.value as TemplateKey)}
            className="flex-1 px-3 py-2 rounded-xl border border-gray-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-gold-400"
          >
            {WHATSAPP_TEMPLATES.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        {/* من لم يرسل */}
        {rosterEnabled && companyRoster.length > 0 && view === "missing" && (
          <div className="bg-white rounded-2xl border border-red-200 shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-red-50 border-b border-red-100">
              <h3 className="text-sm font-bold text-red-700">
                لم يرسلوا الشهادات ({missing.length})
              </h3>
              <button
                onClick={copyMissing}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-100"
              >
                {copied ? "تم النسخ ✓" : "نسخ الأسماء والهويات والجوالات"}
              </button>
            </div>
            {missing.length === 0 ? (
              <div className="p-10 text-center text-emerald-700 text-sm font-semibold">
                الجميع أرسل شهاداته 🎉
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600">
                    <tr>
                      <th className="py-3 px-4 font-bold">#</th>
                      <th className="py-3 px-4 font-bold">الاسم</th>
                      <th className="py-3 px-4 font-bold">رقم الهوية</th>
                      <th className="py-3 px-4 font-bold">المجموعة</th>
                      {company === "all" && <th className="py-3 px-4 font-bold">الشركة</th>}
                      <th className="py-3 px-4 font-bold">الجوال</th>
                      <th className="py-3 px-4 font-bold text-center">تواصل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {missing.map((r, i) => {
                      const valid = isValidSaPhone(r.phone);
                      return (
                        <tr key={r.national_id} className="hover:bg-gray-50/70">
                          <td className="py-3 px-4 text-gray-500">{i + 1}</td>
                          <td className="py-3 px-4 font-semibold text-obsidian-900">
                            {r.name_ar}
                          </td>
                          <td className="py-3 px-4 font-mono" dir="ltr">
                            {r.national_id}
                          </td>
                          <td className="py-3 px-4 text-gray-600">{r.group_name}</td>
                          {company === "all" && (
                            <td className="py-3 px-4 text-gray-600">{r.company}</td>
                          )}
                          <td className="py-3 px-4">
                            {r.phone ? (
                              <span
                                className={`font-mono ${valid ? "text-obsidian-900" : "text-red-600"}`}
                                dir="ltr"
                              >
                                {valid ? normalizeSaPhone(r.phone) : r.phone}
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400">لا يوجد</span>
                            )}
                            {!valid && (
                              <div className="text-[11px] font-semibold text-red-600 flex items-center gap-1 mt-0.5">
                                <AlertTriangle className="w-3 h-3" />
                                الرقم غير صالح
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                onClick={() => sendWhatsapp(r)}
                                aria-disabled={!valid}
                                title={valid ? "إرسال تذكير واتساب" : "حدّث الرقم أولاً"}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                                  valid
                                    ? "bg-[#25D366] text-white hover:brightness-95"
                                    : "bg-gray-100 text-gray-400 cursor-not-allowed"
                                }`}
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>واتساب</span>
                              </button>
                              <button
                                onClick={() => editPhone(r)}
                                title="تحديث الرقم"
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                                  valid
                                    ? "border-gray-300 text-gray-600 hover:bg-gray-50"
                                    : "border-red-300 text-red-700 bg-red-50 hover:bg-red-100"
                                }`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>تحديث الرقم</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Table */}
        <div
          className={`bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden ${
            rosterEnabled && companyRoster.length > 0 && view === "missing" ? "hidden" : ""
          }`}
        >
          {fetchError ? (
            <div className="p-8 text-center text-red-600 text-sm">{fetchError}</div>
          ) : loading && trainees.length === 0 ? (
            <div className="p-10 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-gold-600" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center text-gray-500 text-sm">
              لا توجد بيانات مطابقة حالياً.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600">
                  <tr>
                    <th className="py-3 px-4 font-bold">#</th>
                    <th className="py-3 px-4 font-bold">رقم الهوية</th>
                    <th className="py-3 px-4 font-bold">الاسم</th>
                    <th className="py-3 px-4 font-bold">الشركة</th>
                    <th className="py-3 px-4 font-bold">الشهادات</th>
                    <th className="py-3 px-4 font-bold">الحالة</th>
                    <th className="py-3 px-4 font-bold">التاريخ</th>
                    <th className="py-3 px-4 font-bold text-center">إجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map((t, idx) => (
                    <tr key={t.id} className="hover:bg-gray-50/70">
                      <td className="py-3 px-4 text-gray-500">{idx + 1}</td>
                      <td className="py-3 px-4 font-mono font-semibold text-obsidian-900" dir="ltr">
                        {t.national_id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-obsidian-900">
                          {t.trainee_name_ar}
                        </div>
                        {t.trainee_name_en && (
                          <div className="text-xs text-gray-500" dir="ltr">
                            {t.trainee_name_en}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-gray-700">{t.company_name}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gold-50 text-gold-700 border border-gold-200">
                          {onlyCerts(t.certificates).length} شهادة
                        </span>
                        {onlyStatements(t.certificates).length > 0 && (
                          <span className="inline-flex items-center px-2.5 py-0.5 mr-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-600">
                            {onlyStatements(t.certificates).length} إفادة
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={t.status}
                          onChange={(e) =>
                            updateStatus(t.id, e.target.value as Trainee["status"])
                          }
                          className={`text-xs font-semibold px-2.5 py-1 rounded-lg border focus:outline-none ${
                            t.status === "approved"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : t.status === "needs_review"
                                ? "bg-red-50 text-red-700 border-red-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                        >
                          <option value="pending">قيد المراجعة</option>
                          <option value="approved">معتمد</option>
                          <option value="needs_review">يحتاج مراجعة</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs text-gray-500" dir="ltr">
                        {t.created_at?.slice(0, 10)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() =>
                              sendWhatsapp({
                                name_ar: t.trainee_name_ar,
                                company: canonicalCompany(t.company_name),
                                phone: isValidSaPhone(t.phone)
                                  ? t.phone
                                  : roster.find((r) => r.national_id === t.national_id)?.phone || t.phone,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#25D366] text-white text-xs font-semibold hover:brightness-95"
                            title="إرسال رسالة واتساب"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>واتساب</span>
                          </button>
                          <button
                            onClick={() => setSelectedTrainee(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-obsidian-900 text-gold-300 text-xs font-semibold hover:bg-obsidian-800"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>الملفات</span>
                          </button>
                          <button
                            onClick={() => deleteTrainee(t.id, t.national_id)}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                            title="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Trainee Files Modal */}
      {selectedTrainee && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-gray-200 px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-obsidian-900">
                  {selectedTrainee.trainee_name_ar}
                </h3>
                <p className="text-xs text-gray-500 font-mono" dir="ltr">
                  ID: {selectedTrainee.national_id}
                </p>
              </div>
              <button
                onClick={() => setSelectedTrainee(null)}
                className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* National ID File */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 mb-2">
                  ملف الهوية الوطنية (توكلنا / أبشر)
                </h4>
                {!selectedTrainee.national_id_file_path ? (
                  <div className="p-3 rounded-xl border border-dashed border-gray-300 text-xs text-gray-500">
                    لم يُرفق ملف هوية
                  </div>
                ) : (
                <div className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-gray-50">
                  <span className="text-sm font-medium text-obsidian-900 truncate">
                    {selectedTrainee.national_id_file_name}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`/api/admin/file?path=${encodeURIComponent(selectedTrainee.national_id_file_path)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold hover:bg-gray-50"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>معاينة</span>
                    </a>
                    <a
                      href={`/api/admin/file?path=${encodeURIComponent(selectedTrainee.national_id_file_path)}&download=1`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-obsidian-900 text-gold-300 text-xs font-semibold hover:bg-obsidian-800"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تحميل</span>
                    </a>
                  </div>
                </div>
                )}
              </div>

              {/* Certificates List */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 mb-2">
                  الشهادات المرفقة ({onlyCerts(selectedTrainee.certificates).length})
                  {onlyStatements(selectedTrainee.certificates).length > 0 &&
                    ` — الإفادات (${onlyStatements(selectedTrainee.certificates).length})`}
                </h4>
                <div className="space-y-2.5">
                  {selectedTrainee.certificates?.map((cert, i) => (
                    <div
                      key={cert.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-gray-200 bg-gray-50"
                    >
                      <div>
                        <p className="text-sm font-bold text-obsidian-900">
                          {i + 1}. {isStatement(cert) ? "إفادة: " : ""}
                          {cert.course_name}
                        </p>
                        <p className="text-xs text-gray-500">
                          {cert.certificate_number
                            ? `رقم الشهادة: ${cert.certificate_number}`
                            : cert.file_name}
                          {cert.start_date ? ` — تاريخ البداية: ${cert.start_date} هـ` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={`/api/admin/file?path=${encodeURIComponent(cert.file_path)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold hover:bg-gray-50"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>معاينة</span>
                        </a>
                        <a
                          href={`/api/admin/file?path=${encodeURIComponent(cert.file_path)}&download=1`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-obsidian-900 text-gold-300 text-xs font-semibold hover:bg-obsidian-800"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>تحميل</span>
                        </a>
                        <button
                          onClick={() => deleteCertificate(cert)}
                          className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                          title="حذف الملف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة خيارات التنزيل */}
      {dlOptionsOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white rounded-2xl w-full max-w-md p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-obsidian-900">تنزيل الملفات (ZIP)</h3>
              <button
                onClick={() => setDlOptionsOpen(false)}
                aria-label="إغلاق"
                className="p-1 rounded-lg hover:bg-gray-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="block text-sm">
              <span className="font-semibold text-gray-700">الشركة</span>
              <select
                value={dlCompany}
                onChange={(e) => setDlCompany(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-300"
              >
                {companyTabs.map((c) => (
                  <option key={c} value={c}>
                    {c === "all" ? "كل الشركات (مجلد لكل شركة)" : c} ({companyCounts[c] || 0})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm">
              <span className="font-semibold text-gray-700">مصدر الملفات</span>
              <select
                value={dlSource}
                onChange={(e) => setDlSource(e.target.value as typeof dlSource)}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-300"
              >
                <option value="all">الكل</option>
                <option value="portal">رفعها المتدرب من البوابة</option>
                <option value="import">مستوردة من ملفات الشركة</option>
              </select>
            </label>

            <label className="block text-sm">
              <span className="font-semibold text-gray-700">الحالة</span>
              <select
                value={dlStatus}
                onChange={(e) => setDlStatus(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl border border-gray-300"
              >
                <option value="all">كل الحالات</option>
                <option value="pending">قيد المراجعة</option>
                <option value="approved">معتمد</option>
                <option value="needs_review">يحتاج مراجعة</option>
              </select>
            </label>

            <div className="rounded-xl bg-gold-50 border border-gold-200 p-3 text-sm text-obsidian-900">
              سيتم تنزيل <strong>{downloadList.length}</strong> متدرب و{" "}
              <strong>{downloadFileCount}</strong> ملف.
            </div>

            <button
              onClick={() => handleDownloadZip()}
              disabled={downloadList.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-obsidian-950 text-gold-300 font-bold disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>ابدأ التنزيل</span>
            </button>
          </div>
        </div>
      )}

      {/* نافذة تقدّم التنزيل: لا تُغلق حتى يُحفظ الملف */}
      {dl.phase !== "idle" && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-xl text-center">
            {dl.phase === "done" ? (
              <CheckCircle className="w-12 h-12 text-emerald-600 mx-auto" />
            ) : dl.phase === "error" ? (
              <AlertTriangle className="w-12 h-12 text-red-600 mx-auto" />
            ) : (
              <Loader2 className="w-12 h-12 text-gold-600 mx-auto animate-spin" />
            )}

            <h3 className="font-bold text-lg text-obsidian-900">
              {dl.phase === "links" && "جاري تجهيز روابط الملفات..."}
              {dl.phase === "files" && "جاري تنزيل الملفات..."}
              {dl.phase === "zip" && "جاري ضغط الملفات..."}
              {dl.phase === "done" && "تم التنزيل"}
              {dl.phase === "error" && "تعذر التنزيل"}
            </h3>

            {(dl.phase === "files" || dl.phase === "links" || dl.phase === "zip") && (
              <>
                {(() => {
                  const pct =
                    dl.phase === "zip"
                      ? 90 + Math.round(dl.zipPercent / 10)
                      : dl.total
                        ? Math.round((dl.done / dl.total) * 90)
                        : 0;
                  return (
                    <div>
                      <div className="w-full h-3 rounded-full bg-gray-200 overflow-hidden">
                        <div
                          className="h-full bg-gold-500 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="mt-2 text-2xl font-bold text-obsidian-900">{pct}%</p>
                    </div>
                  );
                })()}
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div className="rounded-xl bg-gray-50 p-2">
                    <div className="text-gray-500">الملفات</div>
                    <div className="font-bold text-sm">
                      {dl.done} / {dl.total}
                    </div>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-2">
                    <div className="text-gray-500">الحجم</div>
                    <div className="font-bold text-sm">{formatMB(dl.bytes)}</div>
                  </div>
                  <div className="rounded-xl bg-gray-50 p-2">
                    <div className="text-gray-500">الوقت</div>
                    <div className="font-bold text-sm">{formatElapsed(now - dl.startedAt)}</div>
                  </div>
                </div>
                <p className="text-xs text-red-600 font-semibold">
                  لا تغلق الصفحة ولا تحدّثها حتى ينتهي التنزيل.
                </p>
              </>
            )}

            {dl.phase === "done" && (
              <div className="space-y-2 text-sm text-gray-700">
                <p>
                  حُفظ الملف في مجلد <strong>التنزيلات</strong>:
                </p>
                <p className="font-mono text-xs bg-gray-50 rounded-lg p-2 break-all" dir="ltr">
                  {dl.fileName}
                </p>
                <p>
                  {dl.trainees} متدرب — {dl.total - dl.failed} ملف — {formatMB(dl.bytes)}
                </p>
                {dl.failed > 0 && (
                  <p className="text-red-600 font-semibold">تعذر تنزيل {dl.failed} ملف.</p>
                )}
              </div>
            )}

            {dl.phase === "error" && <p className="text-sm text-red-600">{dl.error}</p>}

            {(dl.phase === "done" || dl.phase === "error") && (
              <button
                onClick={() => setDl(IDLE_DOWNLOAD)}
                className="w-full px-4 py-3 rounded-xl bg-obsidian-950 text-gold-300 font-bold"
              >
                إغلاق
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
