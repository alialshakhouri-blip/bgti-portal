import { SupabaseClient } from "@supabase/supabase-js";
import { loadRoster } from "@/lib/roster";
import { canonicalCompany } from "@/lib/company";
import { OPEN_COMPANIES } from "@/lib/open-companies";

export type AccessResult =
  | { ok: true; company: string }
  | { ok: false; reason: "not_found" | "other_company" | "closed"; message: string };

export const ACCESS_MESSAGES = {
  not_found:
    "رقم الهوية غير مسجل في قوائم المتدربين المعتمدة. تأكد من الرقم أو تواصل مع المعهد.",
  other_company: "رقم الهوية غير مسجل في هذه الشركة. تأكد من اختيار شركتك الصحيحة.",
} as const;

// لا يُسمح بالرفع إلا لرقم هوية موجود في قائمة الشركة المختارة
// (قوائم الشركات في لوحة الإدارة)، أو لمتدرب مسجل سابقاً في نفس الشركة.
export async function checkTraineeAccess(
  supabase: SupabaseClient,
  nationalId: string,
  company: string
): Promise<AccessResult> {
  const wanted = canonicalCompany(company);
  if (!OPEN_COMPANIES.includes(wanted)) {
    return { ok: false, reason: "closed", message: "الرفع مغلق حالياً لهذه الشركة. تواصل مع المعهد." };
  }
  // ربط رقم الهوية بقائمة الشركة موقوف بطلب الإدارة: يُقبل أي رقم هوية.
  // لإعادة الشرط غيّر القيمة إلى true.
  const REQUIRE_ROSTER: boolean = false;
  if (!REQUIRE_ROSTER) return { ok: true, company: wanted };

  const roster = await loadRoster(supabase);
  const rows = roster.filter((r) => r.national_id === nationalId);
  if (rows.some((r) => r.company === wanted)) return { ok: true, company: wanted };

  const { data: existing } = await supabase
    .from("trainees")
    .select("company_name")
    .eq("national_id", nationalId)
    .maybeSingle();
  if (existing && canonicalCompany(existing.company_name) === wanted) {
    return { ok: true, company: wanted };
  }

  if (rows.length > 0 || existing) {
    return { ok: false, reason: "other_company", message: ACCESS_MESSAGES.other_company };
  }

  // شركة أضافتها الإدارة ولم تُرفع لها قائمة أسماء بعد: نسمح بالتسجيل
  // (وإلا لن يستطيع أي متدرب من هذه الشركة المتابعة).
  const companyHasRoster = roster.some((r) => r.company === wanted);
  if (!companyHasRoster) return { ok: true, company: wanted };

  return { ok: false, reason: "not_found", message: ACCESS_MESSAGES.not_found };
}
