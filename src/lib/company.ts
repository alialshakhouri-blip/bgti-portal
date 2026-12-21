// الشركات التي يخدمها المعهد. القائمة الفعلية في جدول companies بقاعدة البيانات
// (تُدار من لوحة الإدارة)، وهذه القائمة الافتراضية تُستخدم إذا لم يُنشأ الجدول بعد.
export const SINOPEC_NAME = "شركة ساينوبك العاشرة";
export const HYUNDAI_NAME = "هونداي";

export const SINOPEC4_NAME = "شركة ساينوبك الرابعة";
export const SHINBO_NAME = "شينبو";
export const AIC_NAME = "العربية (AIC)";
export const AMANA_NAME = "أمانة";
export const SAMSUNG_NAME = "سامسونج";

export const DEFAULT_COMPANIES = [
  SINOPEC_NAME,
  HYUNDAI_NAME,
  "اليكو",
  "دايا",
  AIC_NAME,
  AMANA_NAME,
  SAMSUNG_NAME,
  SINOPEC4_NAME,
  SHINBO_NAME,
];

export interface Company {
  id?: string;
  name: string;
  active: boolean;
  sort_order?: number;
}

// أسماء قديمة أو مكتوبة بطرق مختلفة لنفس الشركة
const ALIASES: { match: RegExp; name: string; tag: string }[] = [
  // الرابعة قبل العاشرة: الاسم العام "ساينوبك" يُعتبر العاشرة
  { match: /الرابعة|sinopec\s*-?\s*(4|100)\b/i, name: SINOPEC4_NAME, tag: "Sinopec4" },
  { match: /ساينوبك|سينوبك|sinopec/i, name: SINOPEC_NAME, tag: "Sinopec" },
  { match: /هونداي|hyundai/i, name: HYUNDAI_NAME, tag: "Hyundai" },
  { match: /اليكو|أليكو|alico/i, name: "اليكو", tag: "Alico" },
  { match: /دايا|daya/i, name: "دايا", tag: "Daya" },
  { match: /\bAIC\b|العربية/i, name: AIC_NAME, tag: "AIC" },
  { match: /أمانة|امانة|amana/i, name: AMANA_NAME, tag: "Amana" },
  { match: /سامسونج|سامسونغ|samsung/i, name: SAMSUNG_NAME, tag: "Samsung" },
  { match: /شينبو|shinbo/i, name: SHINBO_NAME, tag: "Shinbo" },
];

/** يحوّل اسم الشركة المخزن إلى الاسم المعتمد (فارغ = ساينوبك، كما كان النظام سابقاً). */
export function canonicalCompany(name: string | null | undefined): string {
  const n = (name || "").trim();
  if (!n) return SINOPEC_NAME;
  return ALIASES.find((a) => a.match.test(n))?.name || n;
}

/** اسم قصير بالإنجليزية لأسماء الملفات المصدَّرة. */
export function companyFileTag(name: string | null | undefined): string {
  if (!name || name === "all") return "All";
  return ALIASES.find((a) => a.match.test(name))?.tag || "Company";
}
