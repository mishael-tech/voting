import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass, Card } from "@/components/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getDb, schema } from "@/lib/db";
import { getActiveElection } from "@/lib/election";
import { toWATInput } from "@/lib/time";
import { AccessForm, AdminsPanel, BallotOptionsForm, BrandingForm } from "./SettingsClient";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireAdmin();
  const election = await getActiveElection();
  if (!election) return <Card>Create the election from the Overview tab first.</Card>;
  const isOwner = me.role === "owner";
  const admins = isOwner
    ? await getDb()
        .select({ id: schema.admins.id, name: schema.admins.name, email: schema.admins.email, role: schema.admins.role, mustChangePassword: schema.admins.mustChangePassword })
        .from(schema.admins)
        .orderBy(asc(schema.admins.createdAt))
    : [];

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Settings</h1>
      <AccessForm
        isOwner={isOwner}
        initial={{
          accessMode: election.accessMode as "code" | "link",
          opensAt: toWATInput(election.opensAt),
          closesAt: toWATInput(election.closesAt),
          linkMaxBallotsPerIpPerHour: election.linkMaxBallotsPerIpPerHour,
          codePrefix: election.codePrefix,
        }}
      />
      <BallotOptionsForm
        initial={{
          allowSkip: election.allowSkip,
          shuffleNominees: election.shuffleNominees,
          showVoteCountsOnReveal: election.showVoteCountsOnReveal,
        }}
      />
      <BrandingForm
        initial={{
          title: election.title,
          tagline: election.tagline ?? "",
          accentColor: election.accentColor,
          doneMessage: election.doneMessage,
          logoUrl: election.logoUrl,
        }}
      />
      {isOwner && <AdminsPanel admins={admins} meId={me.id} />}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-extrabold">Your account</h2>
          <p className="text-sm text-muted">{me.email}</p>
        </div>
        <Link href="/admin/change-password" className={buttonClass("secondary", "sm")}>
          Change password
        </Link>
      </Card>
    </div>
  );
}
