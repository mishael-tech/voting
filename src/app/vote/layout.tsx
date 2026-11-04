import type { Metadata } from "next";
import { BrandStyle } from "@/components/BrandStyle";
import { getActiveElection } from "@/lib/election";
import { OfflineBanner } from "./OfflineBanner";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const e = await getActiveElection().catch(() => null);
  return { title: { absolute: e ? `Vote · ${e.title}` : "Vote" } };
}

export default async function VoteLayout({ children }: { children: React.ReactNode }) {
  const election = await getActiveElection().catch(() => null);
  return (
    <>
      <BrandStyle accent={election?.accentColor} />
      <OfflineBanner />
      {children}
    </>
  );
}
