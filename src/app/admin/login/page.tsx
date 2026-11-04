import type { Metadata } from "next";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Admin sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <main className="flex min-h-dvh flex-col">
      <div className="brand-band px-4 pt-14 pb-10 text-center">
        <p className="text-sm font-semibold tracking-widest text-gold uppercase">Committee</p>
        <h1 className="mt-1 text-2xl font-extrabold">Love &amp; Money Admin</h1>
      </div>
      <div className="mx-auto -mt-6 w-full max-w-sm px-4">
        <LoginForm next={next} />
      </div>
    </main>
  );
}
