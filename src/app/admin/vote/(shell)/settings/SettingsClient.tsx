"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ConfirmButton, toast, useAction } from "@/components/client";
import { Icon } from "@/components/Icon";
import { Alert, Badge, Button, Card, cn, Field, Input } from "@/components/ui";
import { createAdminAction, removeAdminAction, resetAdminPasswordAction } from "@/lib/admin/actions/admin-actions";
import { saveAccessAction, saveBallotOptionsAction, saveBrandingAction } from "@/lib/admin/actions/election-actions";
import { accentReport } from "@/lib/color";
import { uploadImageFile } from "@/lib/image-client";

function Toggle({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex min-h-12 cursor-pointer items-start justify-between gap-4 py-2">
      <span>
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input id={id} type="checkbox" role="switch" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-7 w-12 rounded-full bg-line transition peer-checked:bg-accent peer-focus-visible:outline-3 peer-focus-visible:outline-ring" />
        <span className="absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function AccessForm({
  isOwner,
  initial,
}: {
  isOwner: boolean;
  initial: { accessMode: "code" | "link"; opensAt: string; closesAt: string; linkMaxBallotsPerIpPerHour: number; codePrefix: string };
}) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [v, setV] = useState(initial);
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((s) => ({ ...s, [k]: val }));

  return (
    <Card>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveAccessAction(v), { onOk: () => router.refresh() });
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-extrabold">Access &amp; voting window</h2>
          {!isOwner && <Badge>Owner only</Badge>}
        </div>
        <fieldset disabled={!isOwner} className="space-y-4">
          <div role="radiogroup" aria-label="Access mode" className="grid gap-2 sm:grid-cols-2">
            {(["code", "link"] as const).map((m) => (
              <label
                key={m}
                className={cn(
                  "flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border-2 p-3",
                  v.accessMode === m ? "border-ring bg-accent-soft" : "border-line",
                )}
              >
                <input type="radio" name="accessMode" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={v.accessMode === m} onChange={() => set("accessMode", m)} />
                <span>
                  <span className="block font-semibold">{m === "code" ? "One-time codes" : "Open link"}</span>
                  <span className="block text-xs text-muted">
                    {m === "code" ? "Fair: each printed code votes once. Recommended." : "Anyone with the link; one ballot per device."}
                  </span>
                </span>
              </label>
            ))}
          </div>
          {v.accessMode === "link" && (
            <Alert tone="warning">
              Link mode is easy to cheat (incognito mode, multiple phones). Use codes for fair results.
            </Alert>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Opens (WAT)" htmlFor="opensAt" hint="Leave empty to open as soon as it's saved.">
              <Input id="opensAt" type="datetime-local" value={v.opensAt} onChange={(e) => set("opensAt", e.target.value)} />
            </Field>
            <Field label="Closes (WAT)" htmlFor="closesAt" hint="Required. Results unlock at this time.">
              <Input id="closesAt" type="datetime-local" value={v.closesAt} onChange={(e) => set("closesAt", e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Code prefix" htmlFor="codePrefix" hint="1–4 letters. Only affects new codes.">
              <Input id="codePrefix" value={v.codePrefix} onChange={(e) => set("codePrefix", e.target.value.toUpperCase())} maxLength={4} className="font-mono uppercase" />
            </Field>
            {v.accessMode === "link" && (
              <Field label="Max ballots per network per hour" htmlFor="ipcap" hint="0 = off. Venue Wi-Fi can put many people behind one network, so keep this off or high.">
                <Input id="ipcap" type="number" min={0} inputMode="numeric" value={v.linkMaxBallotsPerIpPerHour} onChange={(e) => set("linkMaxBallotsPerIpPerHour", Number(e.target.value))} />
              </Field>
            )}
          </div>
          {isOwner && (
            <Button type="submit" disabled={pending}>
              Save access settings
            </Button>
          )}
        </fieldset>
      </form>
    </Card>
  );
}

export function BallotOptionsForm({ initial }: { initial: { allowSkip: boolean; shuffleNominees: boolean; showVoteCountsOnReveal: boolean } }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [v, setV] = useState(initial);
  return (
    <Card>
      <h2 className="font-extrabold">Ballot options</h2>
      <div className="mt-2 divide-y divide-line">
        <Toggle id="allowSkip" label="Voters may skip categories" checked={v.allowSkip} onChange={(x) => setV({ ...v, allowSkip: x })} />
        <Toggle
          id="shuffle"
          label="Shuffle nominee order"
          hint="Each voter sees a different, stable order. Reduces position bias."
          checked={v.shuffleNominees}
          onChange={(x) => setV({ ...v, shuffleNominees: x })}
        />
        <Toggle
          id="showCounts"
          label="Show vote counts on the reveal screen"
          checked={v.showVoteCountsOnReveal}
          onChange={(x) => setV({ ...v, showVoteCountsOnReveal: x })}
        />
      </div>
      <Button className="mt-3" disabled={pending} onClick={() => run(() => saveBallotOptionsAction(v), { onOk: () => router.refresh() })}>
        Save ballot options
      </Button>
    </Card>
  );
}

export function BrandingForm({
  initial,
}: {
  initial: { title: string; tagline: string; accentColor: string; doneMessage: string; logoUrl: string | null };
}) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [v, setV] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const valid = /^#[0-9a-fA-F]{6}$/.test(v.accentColor);
  const report = valid ? accentReport(v.accentColor) : null;

  return (
    <Card>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => saveBrandingAction({ ...v, tagline: v.tagline || null }), { onOk: () => router.refresh() });
        }}
      >
        <h2 className="font-extrabold">Branding</h2>
        <Field label="Program name" htmlFor="title">
          <Input id="title" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} maxLength={80} required />
        </Field>
        <Field label="Tagline" htmlFor="tagline">
          <Input id="tagline" value={v.tagline} onChange={(e) => setV({ ...v, tagline: e.target.value })} maxLength={120} />
        </Field>
        <Field label="Accent colour" htmlFor="accent" error={valid ? null : "Use a 6-digit hex colour like #7A1E48."}>
          <div className="flex items-center gap-3">
            <input
              type="color"
              aria-label="Pick accent colour"
              value={valid ? v.accentColor : "#7a1e48"}
              onChange={(e) => setV({ ...v, accentColor: e.target.value.toUpperCase() })}
              className="h-11 w-14 cursor-pointer rounded-lg border border-line bg-surface"
            />
            <Input id="accent" value={v.accentColor} onChange={(e) => setV({ ...v, accentColor: e.target.value })} className="max-w-36 font-mono" maxLength={7} />
            {report && (
              <span className="rounded-lg px-3 py-2 text-sm font-semibold" style={{ background: v.accentColor, color: report.ink }}>
                Submit my votes
              </span>
            )}
          </div>
        </Field>
        {report && (
          <p className={cn("text-xs", report.passes ? "text-success" : "text-danger")}>
            {report.passes ? "✓ Passes" : "✗ Fails"} AA: {report.ratio.toFixed(1)}:1 with {report.ink === "#FFFFFF" ? "white" : "black"} text (vs white{" "}
            {report.onWhite.toFixed(1)}:1, vs black {report.onBlack.toFixed(1)}:1). Text colour is chosen automatically.
          </p>
        )}
        <Field label="Closing line on the 'done' screen" htmlFor="done">
          <Input id="done" value={v.doneMessage} onChange={(e) => setV({ ...v, doneMessage: e.target.value })} maxLength={120} required />
        </Field>
        <div className="space-y-2">
          <p className="text-sm font-semibold">Logo (optional)</p>
          <div className="flex items-center gap-3">
            {v.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={v.logoUrl} alt="Current logo" className="h-12 max-w-40 rounded-lg bg-wine object-contain p-1" />
            ) : (
              <span className="text-sm text-muted">No logo</span>
            )}
            <Button type="button" variant="secondary" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
              <Icon name="camera" /> {uploading ? "Uploading…" : "Upload"}
            </Button>
            {v.logoUrl && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setV({ ...v, logoUrl: null })}>
                Remove
              </Button>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setUploading(true);
                try {
                  const url = await uploadImageFile(f, "logo");
                  setV((s) => ({ ...s, logoUrl: url }));
                  toast("Logo uploaded. Save branding to apply it.");
                } catch (err) {
                  toast((err as Error).message, "danger");
                } finally {
                  setUploading(false);
                }
              }}
            />
          </div>
        </div>
        <Button type="submit" disabled={pending || !valid || !report?.passes}>
          Save branding
        </Button>
      </form>
    </Card>
  );
}

type AdminRow = { id: string; name: string; email: string; role: string; mustChangePassword: boolean };

function tempPassword() {
  const a = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => a[b % a.length]).join("");
}

export function AdminsPanel({ admins, meId }: { admins: AdminRow[]; meId: string }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState(tempPassword);
  const [shown, setShown] = useState<{ who: string; pw: string } | null>(null);

  return (
    <Card className="space-y-4">
      <h2 className="font-extrabold">Committee admins</h2>
      <ul className="divide-y divide-line">
        {admins.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">
                {a.name} {a.id === meId && <span className="text-muted">(you)</span>}
              </p>
              <p className="truncate text-xs text-muted">{a.email}</p>
            </div>
            <Badge tone={a.role === "owner" ? "accent" : "neutral"}>{a.role}</Badge>
            {a.mustChangePassword && <Badge tone="warning">temp password</Badge>}
            {a.role !== "owner" && (
              <>
                <ConfirmButton
                  variant="ghost"
                  size="sm"
                  confirmVariant="primary"
                  title={`Reset ${a.name}'s password?`}
                  body="A new temporary password will be shown once. They must change it when they sign in."
                  confirmLabel="Reset password"
                  onConfirm={() => {
                    const pw = tempPassword();
                    return run(() => resetAdminPasswordAction(a.id, pw), { onOk: () => setShown({ who: a.name, pw }) });
                  }}
                >
                  Reset password
                </ConfirmButton>
                <ConfirmButton
                  variant="ghost"
                  size="sm"
                  className="text-danger"
                  title={`Remove ${a.name}?`}
                  body="They will be signed out and lose access immediately."
                  confirmLabel="Remove admin"
                  onConfirm={() => run(() => removeAdminAction(a.id), { success: "Admin removed.", onOk: () => router.refresh() })}
                >
                  Remove
                </ConfirmButton>
              </>
            )}
          </li>
        ))}
      </ul>
      {shown && (
        <Alert tone="success">
          Temporary password for {shown.who}: <span className="font-mono font-bold select-all">{shown.pw}</span>
          <br />
          Share it privately. It won&apos;t be shown again.
        </Alert>
      )}
      <form
        className="space-y-3 rounded-xl bg-surface-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => createAdminAction({ name, email, password }), {
            onOk: () => {
              setShown({ who: name, pw: password });
              setName("");
              setEmail("");
              setPassword(tempPassword());
              router.refresh();
            },
          });
        }}
      >
        <h3 className="font-bold">Invite a committee member</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="adm-name">
            <Input id="adm-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />
          </Field>
          <Field label="Email" htmlFor="adm-email">
            <Input id="adm-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
        </div>
        <Field label="Temporary password" htmlFor="adm-pw" hint="They must change it on first sign-in.">
          <Input id="adm-pw" value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" minLength={10} required />
        </Field>
        <Button type="submit" disabled={pending}>
          Create account
        </Button>
      </form>
    </Card>
  );
}
