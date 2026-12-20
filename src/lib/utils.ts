export function normalizeDigits(value: string): string {
  const arabicNums = "٠١٢٣٤٥٦٧٨٩";
  const persianNums = "۰۱۲۳۴۵۶۷۸۹";
  return value
    .replace(/[٠-٩]/g, (d) => String(arabicNums.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(persianNums.indexOf(d)))
    .trim();
}

export function getFileExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx === -1) return "bin";
  return filename.slice(idx + 1).toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
}

export function sanitizeSegment(text: string): string {
  return text
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function csvEscape(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
