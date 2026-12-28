import { notFound, redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/auth";
import { COMPANY_PAGES } from "@/lib/company-pages";
import CompanyFiles from "./company-files";

export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  const { slug } = await params;
  if (!Object.hasOwn(COMPANY_PAGES, slug)) notFound();
  return <CompanyFiles key={slug} slug={slug} company={COMPANY_PAGES[slug]} />;
}
