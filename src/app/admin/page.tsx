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
} from "lucide-react";

interface Certificate {
  id: string;
  course_name: string;
  certificate_number: string | null;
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
  national_id_file_path: string;
  national_id_file_name: string;
  status: "pending" | "approved" | "needs_review";
  notes: string | null;
  created_at: string;
  certificates: Certificate[];
}

interface RosterItem {
  national_id: string;
  name_ar: string;
  group_name: string | null;
}

export default function AdminDashboardPage() {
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
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState("");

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
      // عند وجود القائمة: لا يظهر إلا المتدربون المطلوبون
      const ids = new Set(list.map((r) => r.national_id));
      const all: Trainee[] = data.trainees || [];
      setTrainees(enabled ? all.filter((t) => ids.has(t.national_id)) : all);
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

  const handleDownloadZip = async () => {
    // يبني الـ ZIP داخل المتصفح: الملفات تُنزَّل مباشرة من Supabase بروابط موقّعة
    // (بدون المرور بحدود الحجم والوقت في Vercel)، وتُصدَّر المتدربين الظاهرين حالياً.
    const list = filtered;
    if (list.length === 0) return;
    setDownloadingZip(true);
    setZipProgress("جاري التجهيز...");
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();

      type Job = { path: string; zipName: string };
      const jobs: Job[] = [];
      for (const t of list) {
        const safeName = (t.trainee_name_ar || "").replace(/[\\/:*?"<>|]/g, "-").trim();
        const dir = `${t.national_id}${safeName ? " - " + safeName : ""}`;
        if (t.national_id_file_path) {
          const ext = t.national_id_file_path.split(".").pop() || "bin";
          jobs.push({
            path: t.national_id_file_path,
            zipName: `${dir}/الهوية الوطنية.${ext}`,
          });
        }
        (t.certificates || []).forEach((c, i) => {
          const ext = c.file_path.split(".").pop() || "bin";
          jobs.push({ path: c.file_path, zipName: `${dir}/شهادة ${i + 1}.${ext}` });
        });
      }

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

      let done = 0;
      let failed = 0;
      const queue = [...jobs];
      const worker = async () => {
        while (queue.length > 0) {
          const job = queue.shift()!;
          const url = urlMap.get(job.path);
          try {
            if (!url) throw new Error("no url");
            const r = await fetch(url);
            if (!r.ok) throw new Error(String(r.status));
            zip.file(job.zipName, await r.blob());
          } catch {
            failed++;
          }
          done++;
          setZipProgress(`جاري تنزيل الملفات ${done} / ${jobs.length}`);
        }
      };
      await Promise.all([worker(), worker(), worker(), worker(), worker()]);

      setZipProgress("جاري الضغط...");
      const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `BGTI-Sinopec-Trainees-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (failed > 0) alert(`تم التنزيل، لكن تعذر تنزيل ${failed} ملف.`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "تعذر إنشاء الملف المضغوط.");
    } finally {
      setDownloadingZip(false);
      setZipProgress("");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trainees.filter((t) => {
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
  }, [trainees, search, statusFilter]);

  const missing = useMemo(() => {
    if (!rosterEnabled) return [];
    const sent = new Set(trainees.map((t) => t.national_id));
    const q = search.trim().toLowerCase();
    return roster.filter(
      (r) =>
        !sent.has(r.national_id) &&
        (!q ||
          r.national_id.includes(q) ||
          r.name_ar.toLowerCase().includes(q) ||
          (r.group_name || "").toLowerCase().includes(q))
    );
  }, [roster, trainees, rosterEnabled, search]);

  const missingAll = useMemo(() => {
    const sent = new Set(trainees.map((t) => t.national_id));
    return roster.filter((r) => !sent.has(r.national_id));
  }, [roster, trainees]);

  const copyMissing = async () => {
    const text = missingAll.map((r) => `${r.name_ar}\t${r.national_id}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("تعذر النسخ.");
    }
  };

  const stats = useMemo(() => {
    const totalCerts = trainees.reduce(
      (sum, t) => sum + (t.certificates?.length || 0),
      0
    );
    const approved = trainees.filter((t) => t.status === "approved").length;
    const pending = trainees.filter((t) => t.status === "pending").length;
    return {
      totalTrainees: trainees.length,
      totalCerts,
      approved,
      pending,
    };
  }, [trainees]);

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
                متدربي شركة ساينوبك العاشرة — الشهادات والهويات الوطنية
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
              href="/api/admin/export-csv"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs sm:text-sm font-bold hover:bg-emerald-700 transition shadow-sm"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>تنزيل ملف البيانات (CSV)</span>
            </a>

            <button
              onClick={handleDownloadZip}
              disabled={downloadingZip || trainees.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-obsidian-950 text-gold-300 text-xs sm:text-sm font-bold hover:bg-obsidian-800 disabled:opacity-50 transition shadow-sm"
            >
              {downloadingZip ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FolderArchive className="w-4 h-4" />
              )}
              <span>
                {downloadingZip
                  ? zipProgress || "جاري تجهيز الملف المضغوط..."
                  : "تنزيل الملف المضغوط (ZIP)"}
              </span>
            </button>
          </div>
        </div>

        {/* قائمة المطلوبين: من أرسل ومن لم يرسل */}
        {rosterEnabled && (
          <div className="bg-white rounded-2xl border border-gold-200 p-4 sm:p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-obsidian-900">
                  تسليم الشهادات — شركة ساينوبك العاشرة
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  أرسل{" "}
                  <strong className="text-emerald-700">
                    {roster.length - missingAll.length}
                  </strong>{" "}
                  من {roster.length} — لم يرسل{" "}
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
                <a
                  href="/api/admin/export-roster"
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
                    roster.length
                      ? ((roster.length - missingAll.length) / roster.length) * 100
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

        {/* من لم يرسل */}
        {rosterEnabled && view === "missing" && (
          <div className="bg-white rounded-2xl border border-red-200 shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-red-50 border-b border-red-100">
              <h3 className="text-sm font-bold text-red-700">
                لم يرسلوا الشهادات ({missing.length})
              </h3>
              <button
                onClick={copyMissing}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-100"
              >
                {copied ? "تم النسخ ✓" : "نسخ الأسماء والهويات"}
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
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {missing.map((r, i) => (
                      <tr key={r.national_id} className="hover:bg-gray-50/70">
                        <td className="py-3 px-4 text-gray-500">{i + 1}</td>
                        <td className="py-3 px-4 font-semibold text-obsidian-900">
                          {r.name_ar}
                        </td>
                        <td className="py-3 px-4 font-mono" dir="ltr">
                          {r.national_id}
                        </td>
                        <td className="py-3 px-4 text-gray-600">{r.group_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Table */}
        <div
          className={`bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden ${
            rosterEnabled && view === "missing" ? "hidden" : ""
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
                          {t.certificates?.length || 0} شهادة
                        </span>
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
              </div>

              {/* Certificates List */}
              <div>
                <h4 className="text-xs font-bold text-gray-500 mb-2">
                  الشهادات المرفقة ({selectedTrainee.certificates?.length || 0})
                </h4>
                <div className="space-y-2.5">
                  {selectedTrainee.certificates?.map((cert, i) => (
                    <div
                      key={cert.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl border border-gray-200 bg-gray-50"
                    >
                      <div>
                        <p className="text-sm font-bold text-obsidian-900">
                          {i + 1}. {cert.course_name}
                        </p>
                        <p className="text-xs text-gray-500">
                          {cert.certificate_number
                            ? `رقم الشهادة: ${cert.certificate_number}`
                            : cert.file_name}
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
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
