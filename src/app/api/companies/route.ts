import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadCompanies } from "@/lib/companies-server";
import { DEFAULT_COMPANIES } from "@/lib/company";

export const dynamic = "force-dynamic";

// الشركات المفعّلة لنموذج التسجيل
export async function GET() {
  try {
    const { companies } = await loadCompanies(getSupabaseAdmin());
    return NextResponse.json({
      companies: companies.filter((c) => c.active).map((c) => c.name),
    });
  } catch {
    return NextResponse.json({ companies: DEFAULT_COMPANIES });
  }
}
