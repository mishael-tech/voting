"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ConfirmButton, toast, useAction } from "@/components/client";
import { Icon } from "@/components/Icon";
import { Button, Card } from "@/components/ui";
import { createPreviewLinkAction, disablePreviewLinkAction } from "@/lib/admin/actions/election-actions";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

/** Shareable no-save preview: anyone with the link can walk through the ballot, no sign-in. */
export function PreviewLinkCard({ token, appUrl }: { token: string | null; appUrl: string }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [base, setBase] = useState(appUrl);
  // Fall back to the address bar if NEXT_PUBLIC_APP_URL wasn't set at build time.
  useEffect(() => {
    if (!appUrl) setBase(window.location.origin);
  }, [appUrl]);
  const url = token ? `${base.replace(/\/$/, "")}/vote?preview=${token}` : null;

  const create = () =>
    run(() => createPreviewLinkAction(), {
      onOk: async (r) => {
        if (r.ok && r.data) {
          await copyText(`${base.replace(/\/$/, "")}/vote?preview=${r.data.token}`);
          toast("New preview link copied.", "success");
        }
        router.refresh();
      },
    });

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-extrabold">Share a preview link</h2>
        <p className="mt-1 text-sm text-muted">
          Anyone with this link can go through the ballot without signing in or a code, even before voting opens.
          Nothing they pick is saved.
        </p>
      </div>
      {url ? (
        <>
          <div className="flex items-center gap-2 rounded-xl bg-surface-2 p-2">
            <code className="min-w-0 flex-1 truncate px-1 text-sm" title={url}>
              {url}
            </code>
            <Button
              size="sm"
              onClick={async () => {
                await copyText(url);
                toast("Preview link copied.", "success");
              }}
            >
              <Icon name="copy" /> Copy
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-semibold hover:bg-surface-2">
              <Icon name="eye" /> Open
            </a>
            <ConfirmButton
              variant="ghost"
              size="sm"
              confirmVariant="primary"
              title="Replace the preview link?"
              body="A new link is created and copied. The old link stops working for everyone who has it."
              confirmLabel="Replace link"
              onConfirm={create}
            >
              Replace link
            </ConfirmButton>
            <ConfirmButton
              variant="ghost"
              size="sm"
              className="text-danger"
              title="Turn off the preview link?"
              body="The link stops working for everyone who has it. You can create a new one any time."
              confirmLabel="Turn off"
              onConfirm={() => run(() => disablePreviewLinkAction(), { onOk: () => router.refresh() })}
            >
              Turn off
            </ConfirmButton>
          </div>
        </>
      ) : (
        <Button disabled={pending} onClick={create}>
          <Icon name="copy" /> Create &amp; copy link
        </Button>
      )}
    </Card>
  );
}
