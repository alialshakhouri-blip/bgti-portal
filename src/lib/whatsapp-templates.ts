// قوالب رسائل واتساب التي يختار منها المشرف قبل الإرسال.
export const WHATSAPP_TEMPLATES = [
  {
    key: "reminder",
    label: "تذكير: لم يصلنا رفع الشهادات",
    body: (company: string) =>
      `لم يصلنا منك رفع شهادات منصة منار (${company}).\nنرجو رفعها مع صورة الهوية عبر الرابط:`,
  },
  {
    key: "remaining",
    label: "الرجاء إرسال باقي الشهادات",
    body: (company: string) =>
      `الرجاء إرسال باقي شهادات منصة منار (${company}).\nارفعها عبر رابط النموذج:`,
  },
  {
    key: "resend",
    label: "الرجاء إعادة رفع الشهادة (غير واضحة)",
    body: (company: string) =>
      `الملف الذي وصلنا منك غير واضح (${company}).\nنرجو إعادة رفعه بصورة واضحة أو PDF عبر الرابط:`,
  },
] as const;

export type TemplateKey = (typeof WHATSAPP_TEMPLATES)[number]["key"];

export function buildWhatsappMessage(
  key: TemplateKey,
  name: string,
  company: string,
  formUrl: string
): string {
  const t = WHATSAPP_TEMPLATES.find((x) => x.key === key) ?? WHATSAPP_TEMPLATES[0];
  return (
    `السلام عليكم ${name}،\n` +
    `معك معهد الذهب الأسود العالي للتدريب. ${t.body(company)}\n${formUrl}\nوشكراً لك.`
  );
}
