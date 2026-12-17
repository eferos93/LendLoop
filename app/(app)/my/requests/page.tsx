import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { MyRequests } from "@/components/loans/my-requests";

export const metadata: Metadata = { title: "My requests" };

export default async function Page() {
  await auth.protect();
  return <MyRequests />;
}
