"use client";

import React from "react";

/** لون ثابت لكل شركة في كل الرسوم. */
export const COMPANY_COLORS = ["#2563eb", "#d97706", "#0d9488", "#7c3aed"];
const SENT = "#059669";
const REST = "#e5e7eb";

const card = "bg-white rounded-2xl border border-gray-200 shadow-sm p-5";

/** حلقة: كم أرسل من الإجمالي. */
export function Donut({ sent, total }: { sent: number; total: number }) {
  const pct = total ? Math.round((sent / total) * 100) : 0;
  return (
    <div className={`${card} flex flex-col items-center gap-3`}>
      <h3 className="text-sm font-bold text-obsidian-900 self-start">نسبة الإرسال</h3>
      <svg viewBox="0 0 120 120" className="w-44 h-44" role="img" aria-label={`أرسل ${pct}%`}>
        <circle cx="60" cy="60" r="48" fill="none" stroke={REST} strokeWidth="16" />
        {pct > 0 && (
          <circle
            cx="60"
            cy="60"
            r="48"
            fill="none"
            stroke={SENT}
            strokeWidth="16"
            pathLength="100"
            strokeDasharray={`${pct} ${100 - pct}`}
            transform="rotate(-90 60 60)"
          />
        )}
        <text x="60" y="68" textAnchor="middle" fontSize="24" fontWeight="800" fill="#111827">
          {pct}%
        </text>
      </svg>
      <div className="flex gap-4 text-xs text-gray-600">
        <Legend color={SENT} label={`أرسل ${sent}`} />
        <Legend color={REST} label={`لم يرسل ${Math.max(total - sent, 0)}`} />
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="w-3 h-3 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}

/** أعمدة رأسية: المتدربون ومن أرسل في كل شركة. */
export function CompanyColumns({
  data,
}: {
  data: { name: string; roster: number; sent: number }[];
}) {
  const max = Math.max(1, ...data.map((d) => d.roster));
  return (
    <div className={`${card} lg:col-span-2 flex flex-col gap-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-obsidian-900">من خلص دورة ومن أرسل لكل شركة</h3>
        <div className="flex gap-4 text-xs text-gray-600">
          <Legend color="#9ca3af" label="خلصوا دورة" />
          <Legend color={SENT} label="أرسل" />
        </div>
      </div>
      <div className="flex items-end justify-around gap-4 h-52">
        {data.map((d) => (
          <div key={d.name} className="flex-1 h-full flex flex-col items-center justify-end gap-2">
            <div className="flex items-end gap-2 h-full">
              {[
                { value: d.roster, color: "#9ca3af" },
                { value: d.sent, color: SENT },
              ].map((bar, i) => (
                <div key={i} className="h-full flex flex-col items-center justify-end gap-1">
                  <span className="text-xs font-bold text-obsidian-900">{bar.value}</span>
                  <div
                    className="w-8 sm:w-12 rounded-t-md transition-all"
                    style={{ height: `${(bar.value / max) * 85}%`, background: bar.color }}
                  />
                </div>
              ))}
            </div>
            <span className="text-sm font-semibold text-gray-700">{d.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** أعمدة أفقية مكدسة: عدد الحاصلين على كل شهادة مقسمين حسب الشركة. */
export function CertificateBars({
  rows,
  companies,
  selected,
  onSelect,
}: {
  rows: { title: string; by: Record<string, number>; total: number }[];
  companies: string[];
  selected: string;
  onSelect: (title: string) => void;
}) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <div className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="text-sm font-bold text-obsidian-900">الشهادات (اضغط على شهادة لفلترتها)</h3>
        <div className="flex gap-4 text-xs text-gray-600">
          {companies.map((c, i) => (
            <Legend key={c} color={COMPANY_COLORS[i]} label={c} />
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-gray-500">لا توجد شهادات مرفوعة بعد.</p>
      ) : (
        <div className="max-h-80 overflow-y-auto space-y-2">
          {rows.map((r) => (
            <button
              key={r.title}
              onClick={() => onSelect(r.title)}
              aria-pressed={selected === r.title}
              title={companies.map((c) => `${c}: ${r.by[c] || 0}`).join(" — ")}
              className={`w-full grid grid-cols-[minmax(0,14rem)_1fr_3rem] items-center gap-3 rounded-lg px-2 py-1.5 text-right ${
                selected === r.title ? "bg-gold-50" : "hover:bg-gray-50"
              }`}
            >
              <span className="text-xs font-semibold text-obsidian-900 truncate">{r.title}</span>
              <span className="flex h-4 gap-0.5">
                {companies.map((c, i) =>
                  r.by[c] ? (
                    <span
                      key={c}
                      className="h-full rounded-sm"
                      style={{ width: `${(r.by[c] / max) * 100}%`, background: COMPANY_COLORS[i] }}
                    />
                  ) : null
                )}
              </span>
              <span className="text-xs font-extrabold text-obsidian-900">{r.total}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
