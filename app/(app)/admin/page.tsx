import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { AdminDashboard } from "@/components/admin/admin-dashboard";

export const metadata: Metadata = { title: "Admin" };

export default async function Page() {
  await auth.protect();
  return <AdminDashboard />;
}
