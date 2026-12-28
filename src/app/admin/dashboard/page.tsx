import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "@/lib/auth";
import Numbers from "./numbers";

export default async function DashboardPage() {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  return <Numbers />;
}
