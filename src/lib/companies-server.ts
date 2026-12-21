import { SupabaseClient } from "@supabase/supabase-js";
import { Company, DEFAULT_COMPANIES } from "@/lib/company";

/** قائمة الشركات من جدول companies، أو القائمة الافتراضية إن لم يوجد الجدول. */
export async function loadCompanies(
  supabase: SupabaseClient
): Promise<{ companies: Company[]; fromDb: boolean }> {
  const { data, error } = await supabase
    .from("companies")
    .select("id, name, active, sort_order")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (!error && data && data.length > 0) return { companies: data as Company[], fromDb: true };
  return {
    companies: DEFAULT_COMPANIES.map((name, i) => ({ name, active: true, sort_order: i + 1 })),
    fromDb: false,
  };
}
