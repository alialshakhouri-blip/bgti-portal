import React from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { COMPANY_PAGES } from "@/lib/company-pages";

/** روابط الصفحات الفرعية في لوحة الإدارة. */
export default function AdminHeader({ title, current }: { title: string; current: string }) {
  const links = [
    { href: "/admin/dashboard", label: "أرقام الإدارة" },
    ...Object.entries(COMPANY_PAGES).map(([slug, name]) => ({
      href: `/admin/company/${slug}`,
      label: name,
    })),
  ];
  const cls = "text-xs px-3 py-1.5 rounded-lg border transition inline-flex items-center gap-1";
  return (
    <header className="bg-obsidian-950 text-white border-b border-gold-500/30">
      <div className="max-w-6xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-sm sm:text-base font-bold text-gold-300">{title}</h1>
        <nav className="flex flex-wrap items-center gap-2">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={current === l.href ? "page" : undefined}
              className={`${cls} ${
                current === l.href
                  ? "border-gold-500 text-gold-300"
                  : "border-gray-700 text-gray-200 hover:bg-obsidian-800"
              }`}
            >
              {l.label}
            </Link>
          ))}
          <Link href="/admin" className={`${cls} border-gray-700 text-gray-200 hover:bg-obsidian-800`}>
            <ArrowRight className="w-3.5 h-3.5" />
            لوحة الإدارة
          </Link>
        </nav>
      </div>
    </header>
  );
}
