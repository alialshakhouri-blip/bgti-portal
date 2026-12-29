import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/auth";
import Numbers from "./numbers";
// يُحمّل في الخادم فقط حتى لا تظهر أرقام الهوية في ملفات المتصفح العامة
import courseStatus from "@/data/course-status.json";
import list from "@/data/dashboard-list.json";

export default async function DashboardPage() {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  return <Numbers courseStatus={courseStatus} list={list} />;
}
