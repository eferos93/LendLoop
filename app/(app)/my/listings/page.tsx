import { auth } from "@clerk/nextjs/server";
import type { Metadata } from "next";
import { MyListings } from "@/components/tools/my-listings";

export const metadata: Metadata = { title: "My listings" };

export default async function Page() {
  await auth.protect();
  return <MyListings />;
}
