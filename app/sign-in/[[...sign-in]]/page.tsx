import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      {/* <SignIn /> reads the URL, so it must stream inside a Suspense boundary. */}
      <Suspense>
        <SignIn />
      </Suspense>
    </main>
  );
}
