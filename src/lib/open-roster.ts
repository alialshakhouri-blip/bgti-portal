// للخادم فقط (يحمل قوائم الأسماء): من كان رقم هويته في قائمة شركة واحدة
// فشركته هي شركة القائمة، حتى لو أرسل باسم شركة ثانية.
// من كان في قائمتين أو أكثر يبقى على الشركة التي اختارها.
import rList from "@/data/roster.json";
import rListHyundai from "@/data/roster-hyundai.json";
import rListDaya from "@/data/roster-daya.json";
import rListAlico from "@/data/roster-alico.json";
import rListAic from "@/data/roster-aic.json";
import rListAmana from "@/data/roster-amana.json";
import rListSamsung from "@/data/roster-samsung.json";
import rListSinopec4 from "@/data/roster-sinopec4.json";
import rListShinbo from "@/data/roster-shinbo.json";
import rListAlfa from "@/data/roster-alfa.json";
import rListUnitedCaravan from "@/data/roster-united-caravan.json";
import rListDongYeong from "@/data/roster-dong-yeong.json";
import rListWison from "@/data/roster-wison.json";
import rListSepco from "@/data/roster-sepco.json";
import rListSaipem from "@/data/roster-saipem.json";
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

type Row = { national_id: string; company_name?: string | null };

const lists: [Row[], string][] = [
  [rList as Row[], SINOPEC_NAME],
  [rListHyundai as Row[], HYUNDAI_NAME],
  [rListDaya as Row[], "دايا"],
  [rListAlico as Row[], "اليكو"],
  [rListAic as Row[], AIC_NAME],
  [rListAmana as Row[], AMANA_NAME],
  [rListSamsung as Row[], SAMSUNG_NAME],
  [rListSinopec4 as Row[], SINOPEC4_NAME],
  [rListShinbo as Row[], SHINBO_NAME],
  [rListAlfa as Row[], ALFA_NAME],
  [rListUnitedCaravan as Row[], CARAVAN_NAME],
  [rListDongYeong as Row[], DONG_YEONG_NAME],
  [rListWison as Row[], WISON_NAME],
  [rListSepco as Row[], SEPCO_NAME],
  [rListSaipem as Row[], SAIPEM_NAME],
];

const companiesById = new Map<string, Set<string>>();
for (const [list, fallback] of lists) {
  for (const r of list) {
    const id = String(r.national_id);
    if (!companiesById.has(id)) companiesById.set(id, new Set());
    companiesById.get(id)!.add(canonicalCompany(r.company_name || fallback));
  }
}

export function rosterCompany(nationalId: string): string | undefined {
  const found = companiesById.get(String(nationalId));
  return found && found.size === 1 ? [...found][0] : undefined;
}
