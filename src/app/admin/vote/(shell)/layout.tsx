import { BrandStyle } from "@/components/BrandStyle";
import { Icon } from "@/components/Icon";
import { logoutAction } from "@/lib/admin/actions/auth-actions";
import { requireAdmin } from "@/lib/admin/auth";
import { getActiveElection } from "@/lib/election";
import { Toaster } from "@/components/client";
import { BottomTabs, SideNav } from "./AdminNav";

export const dynamic = "force-dynamic";

export default async function AdminShell({ children }: { children: React.ReactNode }) {
  const me = await requireAdmin();
  const election = await getActiveElection();
  return (
    <div className="min-h-dvh">
      <BrandStyle accent={election?.accentColor} />
      <header className="brand-band sticky top-0 z-20">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold">{election?.title ?? "Voting admin"}</p>
            <p className="truncate text-xs text-white/75">
              {me.name} · {me.role === "owner" ? "Owner" : "Admin"}
            </p>
          </div>
          <form action={logoutAction}>
            <button
              type="submit"
              className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold text-white hover:bg-white/10"
            >
              <Icon name="logout" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </form>
        </div>
      </header>
      <div className="mx-auto flex max-w-6xl gap-6 px-4 pt-4 pb-28 md:pb-10">
        <aside className="sticky top-18 hidden h-fit w-52 shrink-0 md:block">
          <SideNav />
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <BottomTabs />
      <Toaster />
    </div>
  );
}
