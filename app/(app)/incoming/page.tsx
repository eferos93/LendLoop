import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { IncomingRequests } from "@/components/loans/incoming-requests";

export const metadata: Metadata = { title: "Incoming requests" };

export default async function Page() {
  await auth.protect();
  return <IncomingRequests />;
}
