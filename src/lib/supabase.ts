import { createClient, SupabaseClient } from "@supabase/supabase-js";

import { BUCKET_NAME } from "./bucket";
export { BUCKET_NAME };

let cachedClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "بيانات الربط مع قاعدة البيانات (Supabase) غير مكتملة في ملف البيئة."
    );
  }

  cachedClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedClient;
}
