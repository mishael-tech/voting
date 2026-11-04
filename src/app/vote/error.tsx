"use client";

import { Button } from "@/components/ui";

export default function VoteError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-4 py-20 text-center">
      <h1 className="text-2xl font-extrabold">Something went wrong</h1>
      <p className="mt-2 text-muted">Your picks are saved on this phone. Please try again.</p>
      <Button size="lg" className="mt-8 w-full" onClick={reset}>
        Try again
      </Button>
    </main>
  );
}
