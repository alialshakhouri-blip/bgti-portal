// تحليل شهادات منصة منار لاستخراج رقم الهوية (يعمل في المتصفح وفي Node للاختبار).

const ID_RE = /(?<!\d)[12]\d{9}(?!\d)/;

export function toLatinDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
}

// من اسم الملف (مثل 1125081974.pdf أو 1118264702-2.pdf)
export function idFromFileName(name: string): string | null {
  const base = toLatinDigits(name.split(/[\\/]/).pop() || name);
  const m = base.match(ID_RE);
  return m ? m[0] : null;
}

// من نص الشهادة: الرقم يأتي بعد "الهوية رقم" وقد يكون مكتوباً معكوساً (ترتيب بصري).
// نختار بين الرقم وعكسه بما هو موجود في القوائم المعروفة.
export function idFromText(text: string, known: Set<string>): string | null {
  const norm = toLatinDigits(text.normalize("NFKC"));
  // نبدأ من موضع كلمة "الهوية" إن وُجدت لتجنّب أرقام الشهادة والرخصة
  const at = norm.indexOf("الهوية");
  const zones = at >= 0 ? [norm.slice(at, at + 80), norm] : [norm];

  for (const zone of zones) {
    const runs = zone.match(/\d{10}/g) || [];
    const cands: string[] = [];
    for (const r of runs) {
      cands.push(r, r.split("").reverse().join(""));
    }
    const hits = cands.filter((c) => known.has(c));
    const uniq = [...new Set(hits)];
    if (uniq.length === 1) return uniq[0];
    if (uniq.length > 1) continue; // غامض: جرّب نطاقاً أضيق/أوسع
  }
  return null;
}

// اسم الدورة من مسار داخل ZIP: .../<الدورة>/<الهوية>.pdf
export function courseFromPath(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean);
  if (parts.length >= 2) return parts[parts.length - 2].trim();
  return "";
}
