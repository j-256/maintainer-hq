import { useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./components/ui/alert-dialog";
import { Button } from "./components/ui/button";

export function DraftRefresh({
  subject,
  dirty,
  disabled,
  refreshing,
  onRefresh,
}: {
  subject: string;
  dirty: boolean;
  disabled: boolean;
  refreshing: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [confirm, setConfirm] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  async function refresh() {
    if (disabled) return;
    try {
      await onRefresh();
    } finally {
      setConfirm(false);
    }
  }

  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="ghost"
        disabled={disabled}
        aria-haspopup={dirty ? "dialog" : undefined}
        onClick={() => dirty ? setConfirm(true) : void refresh()}
      >
        {refreshing ? "Refreshing..." : dirty ? "Discard changes" : "Refresh " + subject}
      </Button>
      <AlertDialog open={confirm} onOpenChange={open => { if (!refreshing) setConfirm(open); }}>
        <AlertDialogContent
          onCloseAutoFocus={event => {
            event.preventDefault();
            trigger.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Discard changes and reload {subject}?</AlertDialogTitle>
            <AlertDialogDescription>
              The editor will stay open with the latest saved {subject}.
              If the refresh fails, you keep your edits.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={refreshing}>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={disabled}
              onClick={event => {
                event.preventDefault();
                void refresh();
              }}
            >
              {refreshing ? "Refreshing..." : "Discard and reload"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
