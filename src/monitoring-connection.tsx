import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Monitor, Shield } from "lucide-react";
import type { Snapshot } from "../shared/domain";
import {
  MONITOR_LIMITS,
  monitorConnectionFields,
  type MonitorProviderCheck,
  type MonitorConnection,
  type MonitorConnectionFields,
} from "../shared/monitoring";
import { command } from "./lib/api";
import { Button } from "./components/ui/button";
import { Input } from "./components/ui/input";
import { Checkbox } from "./components/ui/checkbox";
import { Disclosure } from "./components/ui/disclosure";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./components/ui/dialog";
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
import { DiscardDialog, useCloseGuard } from "./source-editor";
import { MonitorError, MonitorTime } from "./monitoring-components";
import {
  monitoringAccessIssue,
  MonitoringSetupHelp,
  SETUP_REQUEST,
  useMonitorProviders,
} from "./monitoring-setup";
import { RESOURCE_REQUEST_TIMEOUT_MS } from "./resource-repositories";

const NO_PROJECT = ":none";
function fields(value?: MonitorConnection): MonitorConnectionFields {
  return value
    ? {
        name: value.name,
        providerRef: value.providerRef,
        enabled: value.enabled,
        projectId: value.projectId,
      }
    : { name: "", providerRef: "", enabled: true, projectId: null };
}
export function MonitoringConnectionEditor({
  initial,
  snapshot,
  onClose,
  onSaved,
  returnFocus,
}: {
  initial?: MonitorConnection;
  snapshot: Snapshot;
  onClose: () => void;
  onSaved: (value: MonitorConnection) => void;
  returnFocus: HTMLElement | null;
}) {
  const workspaceId = snapshot.workspace.id;
  const client = useQueryClient();
  const [base, setBase] = useState(initial);
  const providers = useMonitorProviders(workspaceId);
  const available =
    providers.data?.filter((provider) => provider.available) ?? [];
  const [edits, setEdits] = useState<Partial<MonitorConnectionFields>>({});
  const providerRef =
    edits.providerRef ??
    base?.providerRef ??
    (available.length === 1 ? available[0]!.id : "");
  const provider = available.find((item) => item.id === providerRef);
  const draft = {
    ...fields(base),
    name: base?.name ?? provider?.name ?? "",
    ...edits,
    providerRef,
  };
  const [check, setCheck] = useState<
    (MonitorProviderCheck & { providerRef: string }) | null
  >(null);
  const checked = provider && check?.providerRef === provider.id ? check : null;
  const [checking, setChecking] = useState(false);
  const needsCheck =
    draft.enabled && (!base?.enabled || providerRef !== base.providerRef);
  const noProvider = !base && !available.length;
  const requireSelection =
    !provider && (!base || base.providerRef !== providerRef || needsCheck);
  useEffect(() => {
    if (!check) return;
    const timer = setTimeout(() => setCheck(null), MONITOR_LIMITS.REFRESH_MS);
    return () => clearTimeout(timer);
  }, [check]);
  const [connectionId] = useState(() => initial?.id ?? crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(false);
  const dirty = base
    ? JSON.stringify(draft) !== JSON.stringify(fields(base))
    : Object.keys(edits).some(
        (key) => key !== "providerRef" || available.length > 1,
      );
  const issue = monitoringAccessIssue(error);
  const guard = useCloseGuard(dirty || busy, onClose);
  async function checkAccess() {
    if (busy || !provider) return;
    setEdits({ ...edits, providerRef });
    setBusy(true);
    setChecking(true);
    setCheck(null);
    setError(null);
    try {
      const result = await command<MonitorProviderCheck>(
        "monitoring_provider_check",
        { workspaceId, providerRef },
        AbortSignal.timeout(RESOURCE_REQUEST_TIMEOUT_MS),
      );
      setCheck({ ...result, providerRef });
    } catch (failure) {
      setError(failure);
    } finally {
      setChecking(false);
      setBusy(false);
    }
  }
  const missing =
    draft.providerRef &&
    providers.data &&
    !providers.data.some((value) => value.id === draft.providerRef);
  async function loadSaved() {
    setBusy(true);
    setError(null);
    try {
      const saved = await command<MonitorConnection[]>(
        "monitoring_connections",
        { workspaceId },
        AbortSignal.timeout(RESOURCE_REQUEST_TIMEOUT_MS),
      );
      const value = saved.find((connection) => connection.id === connectionId);
      if (!value)
        throw new Error(
          "This connection is no longer available. Your draft is still here.",
        );
      setBase(value);
      setEdits({});
      setCheck(null);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (requireSelection) return;
    if (needsCheck && !checked) return checkAccess();
    const parsed = monitorConnectionFields.safeParse(draft);
    if (!parsed.success) {
      setError(
        new Error("Enter a name and select an available provider reference."),
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await command<MonitorConnection>(
        "monitoring_connection_save",
        {
          workspaceId,
          connectionId,
          revision: base?.revision ?? 0,
          connection: parsed.data,
        },
        AbortSignal.timeout(RESOURCE_REQUEST_TIMEOUT_MS),
      );
      void client.invalidateQueries({ queryKey: ["monitoring", workspaceId] });
      void client.invalidateQueries({ queryKey: ["workspace", workspaceId] });
      guard.saved();
      onSaved(saved);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !busy) guard.requestClose();
        }}
      >
        <DialogContent
          className="hook-dialog"
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (returnFocus?.isConnected
              ? returnFocus
              : document.querySelector<HTMLElement>("#main-content")
            )?.focus();
          }}
        >
          <DialogHeader>
            <DialogTitle className="page-title">
              <Monitor size={20} aria-hidden="true" />
              {initial
                ? "Monitoring connection settings"
                : "Connect Endpoint Monitor"}
            </DialogTitle>
            <DialogDescription>
              Check read access before connecting. Saving an enabled connection
              lists existing targets without running probes or changing the
              schedule.
            </DialogDescription>
          </DialogHeader>
          <form className="hook-form" onSubmit={save}>
            {error || providers.error ? (
              <MonitorError error={error ?? providers.error} />
            ) : null}
            {providers.isPending ? (
              <p role="status">Looking for approved providers...</p>
            ) : null}
            {providers.isSuccess && (noProvider || (base && !provider)) ? (
              <MonitoringSetupHelp
                workspaceId={workspaceId}
                request={SETUP_REQUEST}
              />
            ) : null}
            {!noProvider ? (
              <>
                <div className="hook-field">
                  <label htmlFor="monitor-provider">Provider reference</label>
                  <Select
                    value={draft.providerRef}
                    disabled={busy || providers.isPending}
                    onValueChange={(providerRef) => {
                      setCheck(null);
                      setError(null);
                      setEdits({ ...edits, providerRef });
                    }}
                  >
                    <SelectTrigger id="monitor-provider">
                      <SelectValue
                        placeholder={
                          providers.isPending
                            ? "Loading providers..."
                            : "Choose an approved provider"
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {missing ? (
                        <SelectItem value={draft.providerRef}>
                          {draft.providerRef} (unavailable)
                        </SelectItem>
                      ) : null}
                      {providers.data?.map((value) => (
                        <SelectItem
                          key={value.id}
                          value={value.id}
                          disabled={!value.available}
                        >
                          {value.name}
                          {value.available ? "" : " (binding unavailable)"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {missing ? (
                    <p className="permission-notice">
                      The saved reference is unavailable. Keep it for recovery
                      or deliberately select a replacement.
                    </p>
                  ) : null}
                </div>
                <label htmlFor="monitor-connection-name">
                  Connection name
                  <Input
                    id="monitor-connection-name"
                    value={draft.name}
                    disabled={busy}
                    required
                    maxLength={80}
                    onChange={(event) =>
                      setEdits({ ...edits, name: event.target.value })
                    }
                  />
                </label>
                <Disclosure
                  title="Connection options"
                  icon={Shield}
                  open={Boolean(initial)}
                >
                  <div className="hook-field">
                    <label htmlFor="monitor-project">
                      Project context (optional)
                    </label>
                    <Select
                      value={draft.projectId ?? NO_PROJECT}
                      disabled={busy}
                      onValueChange={(value) =>
                        setEdits({
                          ...edits,
                          projectId: value === NO_PROJECT ? null : value,
                        })
                      }
                    >
                      <SelectTrigger id="monitor-project">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_PROJECT}>
                          No project context
                        </SelectItem>
                        {snapshot.projects.map((project) => (
                          <SelectItem key={project.id} value={project.id}>
                            {project.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <label className="hook-checkbox">
                    <Checkbox
                      checked={draft.enabled}
                      disabled={busy}
                      onCheckedChange={(enabled) =>
                        setEdits({ ...edits, enabled: Boolean(enabled) })
                      }
                    />
                    Enabled in HQ
                  </label>
                  <p>
                    Project context labels this connection. Link individual
                    targets to repositories after saving. Disabling stops new HQ
                    reads and actions. Endpoint Monitor keeps running and
                    existing receipts remain available.
                  </p>
                </Disclosure>
                {issue ? (
                  <MonitoringSetupHelp
                    workspaceId={workspaceId}
                    request={issue}
                  />
                ) : null}
                {checked ? (
                  <div role="status" className="monitor-check-result">
                    <strong>Access verified</strong> at{" "}
                    <MonitorTime value={checked.readAt} />.
                    <p>
                      {checked.targetCount}{" "}
                      {checked.targetCount === 1 ? "target" : "targets"} found.{" "}
                      Permissions: {checked.capabilities.join(", ")}.
                    </p>
                    {!checked.capabilities.includes("configure") ? (
                      <p>
                        Ask for configure permission if you need to add or edit
                        targets.
                      </p>
                    ) : null}
                    <p>
                      {!checked.runtimeConfigured
                        ? "Ask the deployment owner to configure scheduled checks in Endpoint Monitor."
                        : checked.enabled
                          ? "Scheduled checks are enabled. Review recorded results after saving."
                          : "Scheduled checks are disabled in Endpoint Monitor."}
                    </p>
                  </div>
                ) : null}
              </>
            ) : null}
            <div className="hook-actions">
              {providers.isError ||
              (providers.data && !provider && !available.length) ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || providers.isFetching}
                  onClick={() => void providers.refetch()}
                >
                  Reload providers
                </Button>
              ) : null}
              {initial ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => (dirty ? setReload(true) : void loadSaved())}
                >
                  Load saved settings
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={guard.requestClose}
              >
                Cancel
              </Button>
              {!noProvider && (!needsCheck || checked) && provider ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void checkAccess()}
                >
                  {checking
                    ? "Checking..."
                    : checked
                      ? "Check again"
                      : "Check access"}
                </Button>
              ) : null}
              {!noProvider ? (
                <Button
                  type="submit"
                  disabled={
                    busy || (!dirty && Boolean(initial)) || requireSelection
                  }
                >
                  {needsCheck && !checked
                    ? checking
                      ? "Checking..."
                      : "Check access"
                    : busy && !checking
                      ? "Saving..."
                      : "Save connection"}
                </Button>
              ) : null}
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <DiscardDialog guard={guard} busy={busy} />
      <AlertDialog open={reload} onOpenChange={setReload}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace this draft?</AlertDialogTitle>
            <AlertDialogDescription>
              Fetch the latest saved connection. Your edits stay intact if the
              read fails.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction onClick={() => void loadSaved()}>
              Load saved settings
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
