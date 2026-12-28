// للخادم فقط (يحمل قوائم الأسماء): من كان رقم هويته في قائمة دايا أو اليكو
// فشركته هي شركة القائمة، حتى لو أرسل باسم شركة ثانية.
import dayaRoster from "@/data/roster-daya.json";
import alicoRoster from "@/data/roster-alico.json";

const companyById = new Map<string, string>([
  ...(dayaRoster as { national_id: string }[]).map((r) => [String(r.national_id), "دايا"] as const),
  ...(alicoRoster as { national_id: string }[]).map((r) => [String(r.national_id), "اليكو"] as const),
]);

export const rosterCompany = (nationalId: string) => companyById.get(String(nationalId));
