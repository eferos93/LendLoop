import { BellRing, CalendarRange, HandHeart } from "lucide-react";
import { HeaderAuthControls, HeroCta } from "@/components/auth-controls";
import { Logo } from "@/components/brand/logo";
import { PublicToolList } from "@/components/public-tool-list";

const steps = [
  {
    icon: HandHeart,
    title: "List what you don't use every day",
    body: "Drills, ladders, tents, stand mixers: add them in seconds.",
  },
  {
    icon: CalendarRange,
    title: "Request dates, owners approve",
    body: "Pick a date range; the owner approves or declines with one click.",
  },
  {
    icon: BellRing,
    title: "Automatic updates and reminders",
    body: "Everyone gets an email when something changes, and a nudge if a loan runs late.",
  },
];

export default function LandingPage() {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4">
          <Logo />
          <HeaderAuthControls />
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto w-full max-w-6xl px-4 pt-16 pb-12 text-center sm:pt-24">
          <p className="mb-3 text-sm font-medium text-primary">Your neighbourhood tool library</p>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Borrow what you need. Lend what you don&apos;t.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-pretty text-muted-foreground">
            LendLoop helps neighbours share tools instead of buying ones they&apos;ll use twice a
            year. Free, friendly and simple.
          </p>
          <div className="mt-8 flex justify-center">
            <HeroCta />
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 pb-16" aria-labelledby="available-heading">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 id="available-heading" className="text-lg font-semibold">
              Available right now
            </h2>
            <p className="text-sm text-muted-foreground">Sign in to see details and request dates.</p>
          </div>
          <PublicToolList />
        </section>

        <section className="border-t bg-muted/40">
          <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-12 sm:grid-cols-3">
            {steps.map(({ icon: Icon, title, body }) => (
              <div key={title} className="space-y-2">
                <Icon className="size-5 text-primary" aria-hidden />
                <h3 className="font-medium">{title}</h3>
                <p className="text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 text-xs text-muted-foreground">
          LendLoop is a demo project. Emails are delivered to a local Mailpit inbox.
        </div>
      </footer>
    </>
  );
}
