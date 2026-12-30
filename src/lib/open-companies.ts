// الشركات المفتوحة للرفع من رابط المتدربين. لإقفال شركة استثنها هنا.
// لا يؤثر على لوحة الإدارة ولا على البيانات المحفوظة.
import { DEFAULT_COMPANIES, SINOPEC4_NAME } from "@/lib/company";

export const OPEN_COMPANIES: string[] = DEFAULT_COMPANIES.filter((name) => name !== SINOPEC4_NAME);
