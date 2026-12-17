import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { BrowseTools } from "@/components/tools/browse-tools";

export const metadata: Metadata = { title: "Browse tools" };

export default async function ToolsPage() {
  await auth.protect();
  return <BrowseTools />;
}
