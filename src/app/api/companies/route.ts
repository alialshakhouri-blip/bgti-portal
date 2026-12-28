import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import { loadCompanies } from "@/lib/companies-server";
import { OPEN_COMPANIES } from "@/lib/open-companies";

export const dynamic = "force-dynamic";

// الشركات المفعّلة لنموذج التسجيل
export async function GET() {
  try {
    const { companies } = await loadCompanies(getSupabaseAdmin());
    return NextResponse.json({
      companies: companies.filter((c) => c.active && OPEN_COMPANIES.includes(c.name)).map((c) => c.name),
    });
  } catch {
    return NextResponse.json({ companies: OPEN_COMPANIES });
  }
}
