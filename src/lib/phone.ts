import { normalizeDigits } from "@/lib/utils";

/** يوحّد رقم الجوال السعودي إلى صيغة 05xxxxxxxx (أو يعيده كما هو إن لم يمكن). */
export function normalizeSaPhone(raw: string | null | undefined): string {
  let d = normalizeDigits(String(raw || "")).replace(/\D/g, "");
  if (d.startsWith("00966")) d = d.slice(5);
  else if (d.startsWith("966")) d = d.slice(3);
  if (d.length === 9 && d.startsWith("5")) d = "0" + d;
  return d;
}

/**
 * رقم صالح للتواصل: جوال سعودي 05xxxxxxxx، وليس رقماً مؤقتاً ينتهي بـ 000.
 * الأرقام المنتهية بـ 000 تُعامل كغير صالحة حتى يُحدَّث الرقم.
 */
export function isValidSaPhone(raw: string | null | undefined): boolean {
  const p = normalizeSaPhone(raw);
  return /^05\d{8}$/.test(p) && !p.endsWith("000");
}

/** رابط واتساب برسالة جاهزة، أو null إن كان الرقم غير صالح. */
export function whatsappLink(raw: string | null | undefined, message: string): string | null {
  if (!isValidSaPhone(raw)) return null;
  const p = normalizeSaPhone(raw);
  return `https://wa.me/966${p.slice(1)}?text=${encodeURIComponent(message)}`;
}
