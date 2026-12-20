import { SupabaseClient } from "@supabase/supabase-js";
import fileRoster from "@/data/roster.json";

export interface RosterRow {
  national_id: string;
  name_ar: string;
  group_name: string | null;
}

// قائمة المطلوبين: من جدول roster في Supabase إن وُجد، وإلا من الملف المرفق مع الكود.
export async function loadRoster(supabase: SupabaseClient): Promise<RosterRow[]> {
  const { data, error } = await supabase
    .from("roster")
    .select("national_id, name_ar, group_name")
    .order("group_name", { ascending: true })
    .order("name_ar", { ascending: true });

  if (!error && data && data.length > 0) return data as RosterRow[];
  return fileRoster as RosterRow[];
}
