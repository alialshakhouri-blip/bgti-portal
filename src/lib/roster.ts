import { SupabaseClient } from "@supabase/supabase-js";
import fileRoster from "@/data/roster.json";
import hyundaiRoster from "@/data/roster-hyundai.json";
import dayaRoster from "@/data/roster-daya.json";
import alicoRoster from "@/data/roster-alico.json";
import aicRoster from "@/data/roster-aic.json";
import amanaRoster from "@/data/roster-amana.json";
import samsungRoster from "@/data/roster-samsung.json";
import sinopec4Roster from "@/data/roster-sinopec4.json";
import shinboRoster from "@/data/roster-shinbo.json";
import alfaRoster from "@/data/roster-alfa.json";
import caravanRoster from "@/data/roster-united-caravan.json";
import dongYeongRoster from "@/data/roster-dong-yeong.json";
import wisonRoster from "@/data/roster-wison.json";
import sepcoRoster from "@/data/roster-sepco.json";
import saipemRoster from "@/data/roster-saipem.json";
import dashboardList from "@/data/dashboard-list.json";
import {
  AIC_NAME,
  ALFA_NAME,
  AMANA_NAME,
  CARAVAN_NAME,
  DONG_YEONG_NAME,
  HYUNDAI_NAME,
  SAIPEM_NAME,
  SAMSUNG_NAME,
  SEPCO_NAME,
  SHINBO_NAME,
  SINOPEC4_NAME,
  SINOPEC_NAME,
  WISON_NAME,
  canonicalCompany,
} from "@/lib/company";

export interface RosterRow {
  national_id: string;
  name_ar: string;
  group_name: string | null;
  company: string;
  phone: string | null;
}

type RawRow = {
  national_id: string;
  name_ar: string;
  group_name?: string | null;
  phone?: string | null;
  company_name?: string | null;
};

// قائمة المطلوبين لكل شركة.
// ساينوبك: من جدول roster في Supabase إن وُجد، وإلا من الملف المرفق مع الكود.
// هونداي ودايا واليكو: من القوائم المرفقة مع الكود (src/data/roster-*.json).
// أرقام الجوال المحدَّثة من لوحة الإدارة (contact_overrides) تتقدم على أرقام القوائم.
export async function loadRoster(supabase: SupabaseClient): Promise<RosterRow[]> {
  const { data, error } = await supabase.from("roster").select("*");
  const sinopec = (!error && data && data.length > 0 ? data : fileRoster) as RawRow[];

  const { data: overrides } = await supabase.from("contact_overrides").select("national_id, phone");
  const phoneOf = new Map<string, string>(
    ((overrides || []) as { national_id: string; phone: string }[]).map((o) => [o.national_id, o.phone])
  );

  // جدول roster في Supabase قد لا يحوي الجوال؛ نكمله من ملف ساينوبك المرفق
  const filePhone = new Map<string, string>();
  for (const r of fileRoster as RawRow[]) if (r.phone) filePhone.set(String(r.national_id), r.phone);

  const toRow = (r: RawRow, fallbackCompany: string): RosterRow => ({
    national_id: String(r.national_id),
    name_ar: r.name_ar,
    group_name: r.group_name ?? null,
    company: canonicalCompany(r.company_name || fallbackCompany),
    phone:
      phoneOf.get(String(r.national_id)) ||
      r.phone ||
      filePhone.get(String(r.national_id)) ||
      null,
  });

  const rows = [
    ...sinopec.map((r) => toRow(r, SINOPEC_NAME)),
    ...(hyundaiRoster as RawRow[]).map((r) => toRow(r, HYUNDAI_NAME)),
    ...(dayaRoster as RawRow[]).map((r) => toRow(r, "دايا")),
    ...(alicoRoster as RawRow[]).map((r) => toRow(r, "اليكو")),
    ...(aicRoster as RawRow[]).map((r) => toRow(r, AIC_NAME)),
    ...(amanaRoster as RawRow[]).map((r) => toRow(r, AMANA_NAME)),
    ...(samsungRoster as RawRow[]).map((r) => toRow(r, SAMSUNG_NAME)),
    ...(sinopec4Roster as RawRow[]).map((r) => toRow(r, SINOPEC4_NAME)),
    ...(shinboRoster as RawRow[]).map((r) => toRow(r, SHINBO_NAME)),
    ...(alfaRoster as RawRow[]).map((r) => toRow(r, ALFA_NAME)),
    ...(caravanRoster as RawRow[]).map((r) => toRow(r, CARAVAN_NAME)),
    ...(dongYeongRoster as RawRow[]).map((r) => toRow(r, DONG_YEONG_NAME)),
    ...(wisonRoster as RawRow[]).map((r) => toRow(r, WISON_NAME)),
    ...(sepcoRoster as RawRow[]).map((r) => toRow(r, SEPCO_NAME)),
    ...(saipemRoster as RawRow[]).map((r) => toRow(r, SAIPEM_NAME)),
  ];
  // أسماء في ملفات المتابعة وليست في أي قائمة شركة: تُضاف حتى تُقبل ملفاتهم
  const listed = new Set(rows.map((r) => r.national_id));
  const extra = (dashboardList as (RawRow & { company: string })[])
    .filter((r) => !listed.has(r.national_id))
    .map((r) => toRow(r, r.company));
  return [...rows, ...extra].sort((a, b) => (a.group_name || "").localeCompare(b.group_name || "") || a.name_ar.localeCompare(b.name_ar));
}

export function filterRoster(roster: RosterRow[], company: string | null): RosterRow[] {
  if (!company || company === "all") return roster;
  return roster.filter((r) => r.company === company);
}
