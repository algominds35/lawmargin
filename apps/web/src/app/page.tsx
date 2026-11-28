import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col px-6 py-10">
      <header className="flex items-center justify-between">
        <p className="font-serif text-2xl font-semibold tracking-tight text-brand">
          LawMargin
        </p>
        <Link href="/login">
          <Button variant="secondary" size="sm">
            Sign in
          </Button>
        </Link>
      </header>

      <section className="mt-24 flex flex-1 flex-col justify-center gap-8 pb-24">
        <h1 className="max-w-3xl font-serif text-5xl font-semibold leading-tight tracking-tight text-slate-900 md:text-6xl">
          Compensation credits from Clio collections — without guessing.
        </h1>
        <p className="max-w-2xl text-lg text-slate-600">
          Connect Clio read-only, sync bills and allocations, run a versioned
          collected-fees policy, and flag partial payments for review instead of
          inventing fee/cost splits.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/login">
            <Button size="lg">Open the app</Button>
          </Link>
          <a
            href="https://github.com/algominds35/lawmargin"
            className="inline-flex h-11 items-center rounded-md border border-slate-300 px-8 text-sm font-medium text-slate-700 hover:bg-white/60"
          >
            View repository
          </a>
        </div>
      </section>
    </main>
  );
}
