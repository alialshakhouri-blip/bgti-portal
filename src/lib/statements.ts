// الإفادات تُحفظ في جدول certificates نفسه (بدون تعديل قاعدة البيانات)،
// وتُميَّز باسم الملف في التخزين: <رقم الهوية>/ifada-....
export const STATEMENT_PREFIX = "ifada-";

/** مصدر سجل متدرب أنشأته الإدارة لرفع إفادة، ولم يرسل المتدرب شيئاً بعد. */
export const STATEMENT_SOURCE = "statement";

export const isStatement = (c: { file_path?: string | null }) =>
  (c.file_path || "").split("/").pop()!.startsWith(STATEMENT_PREFIX);

export const onlyCerts = <T extends { file_path?: string | null }>(list: T[] | null | undefined) =>
  (list || []).filter((c) => !isStatement(c));

export const onlyStatements = <T extends { file_path?: string | null }>(
  list: T[] | null | undefined
) => (list || []).filter(isStatement);

/** هل أرسل المتدرب فعلاً؟ السجل الذي لا يحوي إلا إفادة من الإدارة لا يُحسب إرسالاً. */
export function hasSubmitted(t: {
  source?: string | null;
  national_id_file_path?: string | null;
  certificates?: { file_path?: string | null }[] | null;
}): boolean {
  return (
    t.source !== STATEMENT_SOURCE ||
    Boolean(t.national_id_file_path) ||
    onlyCerts(t.certificates).length > 0
  );
}
