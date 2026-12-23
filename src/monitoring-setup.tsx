import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, ExternalLink } from "lucide-react";
import { DOCUMENTATION_ORIGIN } from "../shared/documentation";
import { command, RequestError } from "./lib/api";
import { Button } from "./components/ui/button";

type Provider = { id: string; name: string; available: boolean };

export function useMonitorProviders(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: ["monitoring", workspaceId, "providers"],
    queryFn: ({ signal }) =>
      command<Provider[]>("monitoring_providers", { workspaceId }, signal),
    enabled,
    retry: false,
  });
}

export function monitoringAccessIssue(error: unknown) {
  if (!(error instanceof RequestError)) return null;
  switch (error.code) {
    case "monitoring_provider_unauthorized":
      return "Restore the Endpoint Monitor management credential. Check its expiry and workspace scope on both services.";
    case "monitoring_provider_forbidden":
      return "Grant the Endpoint Monitor management credential read access for this workspace.";
    case "monitoring_provider_unconfigured":
    case "monitoring_not_configured":
      return SETUP_REQUEST;
    default:
      return null;
  }
}

export const SETUP_REQUEST =
  "Configure a private Endpoint Monitor binding and a workspace-scoped management credential with read access.";

export function MonitoringSetupHelp({
  workspaceId,
  request,
  children,
}: {
  workspaceId: string;
  request: string;
  children?: ReactNode;
}) {
  const [feedback, setFeedback] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        "Maintainer HQ workspace " +
          workspaceId +
          ". " +
          request +
          " Keep credentials server-side. Let me know when I can retry in Monitoring.",
      );
      setFeedback("Request copied.");
    } catch {
      setFeedback("Copy the request above manually.");
    }
  }
  return (
    <div className="monitor-setup-help">
      <p>
        Ask the deployment owner to help with workspace{" "}
        <strong>{workspaceId}</strong>.
      </p>
      <p>{request} Keep credentials server-side.</p>
      <div className="hook-actions">
        {children}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void copy()}
        >
          <Copy aria-hidden="true" /> Copy request
        </Button>
        <Button asChild size="sm" variant="link">
          <a
            href={
              DOCUMENTATION_ORIGIN +
              "/hooks-monitoring-reference/#deploy-monitoring-support"
            }
            aria-label="Setup guide (opens in a new tab)"
            target="_blank"
            rel="noreferrer"
          >
            Setup guide <ExternalLink aria-hidden="true" />
          </a>
        </Button>
        <span role="status">{feedback}</span>
      </div>
    </div>
  );
}
