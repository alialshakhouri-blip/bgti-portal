import { notFound, redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/auth";
import { COMPANY_PAGES } from "@/lib/company-pages";
import CompanyFiles from "./company-files";
// يُحمّل في الخادم فقط حتى لا تظهر أرقام الهوية في ملفات المتصفح العامة
import courseStatus from "@/data/course-status.json";

export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  const { slug } = await params;
  if (!Object.hasOwn(COMPANY_PAGES, slug)) notFound();
  return (
    <CompanyFiles
      key={slug}
      slug={slug}
      company={COMPANY_PAGES[slug]}
      evaluated={courseStatus.evaluated.concat(courseStatus.required)}
      required={courseStatus.required}
    />
  );
}
