import { SupabaseClient } from "@supabase/supabase-js";

const PAGE = 1000;

/** كل المتدربين مع ملفاتهم. Supabase يقصّ النتيجة عند 1000 صف، لذلك نقرأ على دفعات. */
export async function fetchAllTrainees(supabase: SupabaseClient, ascending = false) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const all: any[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("trainees")
      .select("*, certificates(*)")
      .order("created_at", { ascending })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) return { data: null, error };
    all.push(...(data || []));
    if (!data || data.length < PAGE) return { data: all, error: null };
  }
}
