"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { Loader2, RefreshCw } from "lucide-react";
import AdminHeader from "../admin-header";
import { useAdminData } from "../use-admin-data";
import { CompanyNumbers, companyNumbers } from "@/lib/company-stats";
import { COMPANY_PAGES } from "@/lib/company-pages";

const COLUMNS: { key: Exclude<keyof CompanyNumbers, "company">; label: string; color?: string }[] = [
  { key: "roster", label: "عدد القائمة" },
  { key: "sent", label: "أرسل", color: "text-emerald-700" },
  { key: "notSent", label: "لم يرسل", color: "text-red-600" },
  { key: "outside", label: "أرسل من خارج القائمة" },
  { key: "certs", label: "الشهادات" },
  { key: "statements", label: "الإفادات" },
  { key: "ids", label: "الهويات المرفوعة" },
  { key: "phones", label: "جوالات صالحة" },
];

const slugOf = (company: string) =>
  Object.keys(COMPANY_PAGES).find((s) => COMPANY_PAGES[s] === company);

export default function Numbers() {
  const { trainees, roster, loading, loaded, error, load } = useAdminData();
  const { companies, total } = useMemo(() => companyNumbers(trainees, roster), [trainees, roster]);

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <AdminHeader title="أرقام الإدارة — متابعة الشركات" current="/admin/dashboard" />

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        <div className="flex justify-end">
          <button
            onClick={load}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-300 bg-white text-sm text-gray-700 hover:bg-gray-50"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            تحديث
          </button>
        </div>

        {error ? (
          <div className="p-8 text-center text-red-600 text-sm">{error}</div>
        ) : !loaded ? (
          <div className="p-10 flex justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-gold-600" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              {COLUMNS.map((c) => (
                <div key={c.key} className="bg-white rounded-2xl border border-gray-200 p-4">
                  <p className="text-xs text-gray-500">{c.label}</p>
                  <p className={`text-2xl font-extrabold ${c.color || "text-obsidian-900"}`}>
                    {total[c.key]}
                  </p>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="bg-gray-50 border-b border-gray-200 text-xs text-gray-600">
                  <tr>
                    <th className="py-3 px-4 font-bold">الشركة</th>
                    {COLUMNS.map((c) => (
                      <th key={c.key} className="py-3 px-4 font-bold">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {[...companies, total].map((row) => {
                    const slug = slugOf(row.company);
                    return (
                      <tr
                        key={row.company}
                        className={row === total ? "bg-gold-50 font-extrabold" : "hover:bg-gray-50/70"}
                      >
                        <th scope="row" className="py-3 px-4 font-semibold text-obsidian-900">
                          {slug ? (
                            <Link href={`/admin/company/${slug}`} className="underline text-gold-700">
                              {row.company}
                            </Link>
                          ) : (
                            row.company
                          )}
                        </th>
                        {COLUMNS.map((c) => (
                          <td key={c.key} className={`py-3 px-4 ${c.color || "text-obsidian-900"}`}>
                            {row[c.key]}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
