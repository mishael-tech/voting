"use client";

import { useRouter } from "next/navigation";
import { ConfirmButton, useAction } from "@/components/client";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/ui";
import {
  closeNowAction,
  createDefaultElectionAction,
  setPausedAction,
} from "@/lib/admin/actions/election-actions";

export function VotingControls({ status, isPaused }: { status: string; isPaused: boolean }) {
  const { run, pending } = useAction();
  const router = useRouter();
  const closed = status === "closed";
  return (
    <div className="flex flex-wrap gap-2">
      {!closed &&
        (isPaused ? (
          <Button variant="primary" disabled={pending} onClick={() => run(() => setPausedAction(false), { onOk: () => router.refresh() })}>
            <Icon name="play" /> Resume voting
          </Button>
        ) : (
          <ConfirmButton
            title="Pause voting?"
            body="Voters will see a 'voting paused' screen and can't submit until you resume. Saved picks stay on their phones."
            confirmLabel="Pause voting"
            onConfirm={() => run(() => setPausedAction(true), { onOk: () => router.refresh() })}
          >
            <Icon name="pause" /> Pause
          </ConfirmButton>
        ))}
      {!closed && (
        <ConfirmButton
          title="Close voting now?"
          body="This ends voting immediately and unlocks the results. Only the owner can reopen it by changing the voting window."
          confirmLabel="Close voting"
          onConfirm={() => run(() => closeNowAction(), { onOk: () => router.refresh() })}
        >
          <Icon name="stop" /> Close voting now
        </ConfirmButton>
      )}
    </div>
  );
}

export function CreateElectionButton() {
  const { run, pending } = useAction();
  const router = useRouter();
  return (
    <>
      <Button disabled={pending} onClick={() => run(() => createDefaultElectionAction(), { onOk: () => router.refresh() })}>
        Create the election
      </Button>
    </>
  );
}
