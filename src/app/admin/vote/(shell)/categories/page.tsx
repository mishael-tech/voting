import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Alert, buttonClass, Card } from "@/components/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { isBallotLocked } from "@/lib/admin/context";
import { getActiveElection, getBallot } from "@/lib/election";
import { CategoryEditor } from "./CategoryEditor";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  await requireAdmin();
  const election = await getActiveElection();
  if (!election) return <Card>Create the election from the Overview tab first.</Card>;
  const [ballot, locked] = await Promise.all([getBallot(election.id), isBallotLocked(election.id)]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-extrabold">Categories</h1>
        <Link href="/vote?preview=1" target="_blank" className={buttonClass("secondary", "sm")}>
          <Icon name="eye" /> Preview ballot
        </Link>
      </div>
      {locked && (
        <Alert tone="warning">
          <strong>Voting has started.</strong> Categories and nominees are locked. You can still fix typos and add
          photos, but you can&apos;t add, delete or reorder.
        </Alert>
      )}
      <CategoryEditor categories={ballot} locked={locked} />
    </div>
  );
}
