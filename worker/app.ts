import { HookLifecycle } from "./hook-lifecycle";
import { handleGitHubAppLifecycle, reconcileGitHubAppAuthority } from "./github-app-events";
import { HookHandoff } from "./hook-handoff";
import { uploadGitHubAppMaterial } from "./github-app-private-input";
import { renderGitHubAppManifest, completeGitHubAppManifest, githubAppManifestReturn, GITHUB_APP_MANIFEST_CALLBACK, GITHUB_APP_MANIFEST_FORM } from "./github-app-manifest";
import {
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  commands,
  commandAnnotations,
  type CommandName,
} from "../shared/commands";
import { LIMITS, type Principal } from "../shared/domain";
import { DomainError, errorResponse } from "./errors";
import { WorkspaceService } from "./service";
import type { Env, PrincipalResolver } from "./types";
import { ACCOUNT_SYNC_CRON } from "../shared/schedules";
import { runAccountSync } from "./fleet-account-runner";
import { runGitHubJobs, runGitHubScheduled } from "./github-runner";
import { runHookCoverageScheduled } from "./hook-coverage-runner";
import { secureResponse } from "../shared/security";
import { workspaceInput } from "../shared/domain";
import {
  workspaceChangesInput,
  syncCursorSchema,
} from "../shared/workspace-sync";
import { PUSH_LIMITS } from "../shared/workspace-push";
import { authorizeHooks } from "./hook-authority";
import { socketIdentityHeader } from "./workspace-events";
import { deliverWorkspacePush } from "./workspace-push";
import { SecretReviews } from "./secret-reviews";
import { SecretOperations } from "./secret-operations";
import { ProviderCredentials } from "./provider-credentials";
import { reapSecretInputs } from "./secret-private-input";
import { emitDiagnostic } from "./diagnostics";
import { ownPreferences } from "./preferences";
import type { TransferReceipt } from "../shared/project-transfers";

async function readJson(request: Request) {
  if (
    request.headers.get("Content-Type")?.split(";")[0].trim() !==
    "application/json"
  )
    throw new DomainError(
      "media_type",
      "Send an application/json request",
      415,
    );
  const reader = request.body?.getReader();
  if (!reader)
    throw new DomainError("validation", "A request body is required", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMITS.BODY_BYTES) {
      await reader.cancel();
      throw new DomainError("too_large", "This request is too large", 413);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new DomainError("validation", "Send valid JSON", 400);
  }
}

function protectOrigin(request: Request, development: boolean) {
  const url = new URL(request.url);
  if (
    development &&
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  )
    throw new DomainError(
      "forbidden",
      "Development is available on loopback only",
      403,
    );
  const origin = request.headers.get("Origin");
  if (
    (origin && origin !== url.origin) ||
    request.headers.get("Sec-Fetch-Site") === "cross-site"
  )
    throw new DomainError(
      "forbidden",
      "Use the workspace application origin",
      403,
    );
  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    !origin &&
    !request.headers.has("Authorization") &&
    !(development && request.headers.get("X-HQ-Client") === "cli")
  ) {
    throw new DomainError(
      "forbidden",
      "An authenticated client or same-origin browser is required",
      403,
    );
  }
}

function changedWorkspaces(
  name: CommandName,
  result: unknown,
  workspaceId: string | undefined,
): (string | undefined)[] {
  switch (name) {
    case "project_transfer_apply":
      return [workspaceId, (result as TransferReceipt).destinationWorkspaceId];
    case "personal_credential_issue":
      return (result as { credential: { workspaceIds: string[] } }).credential.workspaceIds;
    case "personal_credential_grant_apply":
      return (result as { grantedWorkspaceIds: string[] }).grantedWorkspaceIds;
    case "personal_credential_revoke":
      return (result as { revokedWorkspaceIds: string[] }).revokedWorkspaceIds;
    default:
      return [workspaceId];
  }
}

export function createApplication(
  resolvePrincipal: PrincipalResolver,
  development = false,
) {
  return {
    async scheduled(controller: ScheduledController, env: Env) {
      if (controller.cron === ACCOUNT_SYNC_CRON) return runAccountSync(env);
      const [cleanup, collection, hooks, apps] = await Promise.allSettled([
        reapSecretInputs(env),
        runGitHubScheduled(env),
        runHookCoverageScheduled(env),
        reconcileGitHubAppAuthority(env, Date.now()),
      ]);
      if (cleanup.status === "rejected")
        emitDiagnostic({
          event: "hq.secrets.cleanup.interrupted",
          expiredInputMayRemain: true,
        });
      if (
        cleanup.status === "rejected" ||
        collection.status === "rejected" ||
        hooks.status === "rejected" ||
        apps.status === "rejected"
      ) {
        throw new Error(
          "Scheduled maintenance interrupted; inspect structured cleanup and collection diagnostics and durable receipts",
        );
      }
    },
    async fetch(
      request: Request,
      env: Env,
      context?: ExecutionContext,
    ): Promise<Response> {
      const url = new URL(request.url);
      if (
        !url.pathname.startsWith("/api/") &&
        url.pathname !== "/mcp" &&
        url.pathname !== "/healthz"
      )
        return secureResponse(await env.ASSETS.fetch(request), true);
      if (/^\/api\/github-apps\/events\/[^/]+$/.test(url.pathname))
        return secureResponse(await handleGitHubAppLifecycle(request, env));
      let response: Response;
      const diagnostic = { operation: "request", started: performance.now() };
      const appManifestCallback = url.pathname === GITHUB_APP_MANIFEST_CALLBACK && request.method === "GET";
      if (appManifestCallback) diagnostic.operation = "github_app_manifest_callback";
      try {
        if (!appManifestCallback) protectOrigin(request, development);
        if (url.pathname === "/healthz")
          response = Response.json({ status: "ok" });
        else {
          const principal = await resolvePrincipal(request, env);
          const kick = context
            ? () =>
                context.waitUntil(
                  runGitHubJobs(env).catch(() => {
                    // The runner records a safe failure; durable work awaits recovery
                  }),
                )
            : undefined;
          const makeService = (actor: Principal) =>
            new WorkspaceService(env, actor, development, Date.now, kick);
          const grants = principal.personalGrants;
          const unboundService = grants ? undefined : makeService(principal);
          const forWorkspace = (workspaceId?: string) => {
            if (unboundService) return unboundService;
            const grant = grants?.find((candidate) => candidate.id === workspaceId);
            if (!grant)
              throw new DomainError("not_found", "Workspace not found", 404);
            return makeService({
              subject: principal.subject,
              displayName: principal.displayName,
              expiresAt: principal.expiresAt,
              scopes: principal.scopes,
              workspaceId: grant.id,
              tokenId: grant.tokenId,
            });
          };
          if (
            grants &&
            url.pathname !== "/api/session" &&
            url.pathname !== "/api/events" &&
            url.pathname !== "/mcp" &&
            !url.pathname.startsWith("/api/commands/")
          )
            throw new DomainError("forbidden", "This credential requires a workspace command", 403);
          const execute = async (name: CommandName, input: unknown) => {
            const command = commands[name];
            const workspaceId =
              input &&
              typeof input === "object" &&
              "workspaceId" in input &&
              typeof input.workspaceId === "string"
                ? input.workspaceId
                : undefined;
            const result = await forWorkspace(workspaceId)[command.method](input);
            if (!command.readOnly) {
              const workspaces = changedWorkspaces(name, result, workspaceId);
              const delivery = Promise.all(
                [...new Set(workspaces)].map((id) =>
                  deliverWorkspacePush(env, id),
                ),
              );
              if (context) context.waitUntil(delivery);
              else await delivery;
            }
            return result;
          };
          if (appManifestCallback) {
            return await completeGitHubAppManifest(request, forWorkspace());
          } else if (url.pathname === GITHUB_APP_MANIFEST_FORM && request.method === "GET") {
            return await renderGitHubAppManifest(request, forWorkspace());
          } else if (url.pathname === "/api/github-apps/input" && request.method === "POST") {
            diagnostic.operation = "github_app_private_input";
            const result = await uploadGitHubAppMaterial(request, forWorkspace(), Object.fromEntries(url.searchParams) as {workspaceId: string; planId: string});
            response = Response.json(result);
            const delivery = Promise.all(result.review.impact.affectedWorkspaceIds.map(workspaceId => deliverWorkspacePush(env, workspaceId)));
            if (context) context.waitUntil(delivery);
            else await delivery;
          } else if (url.pathname === "/api/session" && request.method === "GET") {
            diagnostic.operation = "session";
            if (grants) {
              const live = await resolvePrincipal(request, env);
              if (!live.personalGrants?.length || live.subject !== principal.subject)
                throw new DomainError("unauthorized", "This personal credential has no active session", 401);
              response = Response.json({
                principal: { subject: live.subject, displayName: live.displayName },
                workspaces: live.personalGrants.map(({ id, name, role }) => ({ id, name, role })),
                development,
                preferences: await ownPreferences(env.HQ_DB, live.subject),
              });
            } else {
              response = Response.json(await forWorkspace().session());
            }
          } else if (/^\/api\/hooks\/lifecycle-input\/[^/]+$/.test(url.pathname) && request.method === "POST") {
            diagnostic.operation = "hooks_lifecycle_private_input";
            response = Response.json(await new HookLifecycle(forWorkspace()).supply(request, url.pathname.split("/").at(-1)!));
          } else if (url.pathname === "/api/hooks/handoff/private" && request.method === "POST") {
            diagnostic.operation = "hooks_handoff_private";
            const body = z.object({ action: z.enum(["adopt_plan", "reveal", "export"]), input: z.unknown() }).strict().parse(await readJson(request));
            const handoff = new HookHandoff(forWorkspace());
            response = Response.json(body.action === "adopt_plan" ? await handoff.plan(body.input, true) : await handoff.private(body.action, body.input));
          } else if (
            (url.pathname === "/api/secrets/input" ||
              url.pathname === "/api/secrets/transient-input" ||
              url.pathname === "/api/provider-credentials/input") &&
            request.method === "POST"
          ) {
            const credentialInput =
              url.pathname === "/api/provider-credentials/input";
            const transientInput =
              url.pathname === "/api/secrets/transient-input";
            diagnostic.operation = credentialInput
              ? "provider_credential_private_input"
              : transientInput
                ? "secrets_transient_input"
                : "secrets_private_input";
            response = Response.json(
              transientInput
                ? await new SecretOperations(forWorkspace()).supply(
                    request,
                    Object.fromEntries(url.searchParams),
                  )
                : await (
                    credentialInput
                      ? new ProviderCredentials(forWorkspace())
                      : new SecretReviews(forWorkspace())
                  ).upload(request, Object.fromEntries(url.searchParams)),
            );
            const delivery = deliverWorkspacePush(
              env,
              url.searchParams.get("workspaceId") ?? undefined,
            );
            if (context) context.waitUntil(delivery);
            else await delivery;
          } else if (
            url.pathname === "/api/events" &&
            request.method === "GET"
          ) {
            diagnostic.operation = "workspace_events";
            if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
              throw new DomainError(
                "upgrade_required",
                "Connect using the workspace WebSocket protocol.",
                426,
              );
            if (request.headers.get("Origin") !== url.origin)
              throw new DomainError(
                "forbidden",
                "Use the workspace application origin for live updates.",
                403,
              );
            const query = Object.fromEntries(url.searchParams);
            const subscription =
              query.view === undefined
                ? undefined
                : workspaceChangesInput.parse({
                    ...query,
                    cursor: z
                      .string()
                      .regex(/^\d{1,16}$/)
                      .transform(Number)
                      .pipe(syncCursorSchema)
                      .parse(query.cursor),
                    memberRevision: z
                      .string()
                      .regex(/^\d{1,16}$/)
                      .transform(Number)
                      .parse(query.memberRevision),
                  });
            const { workspaceId } = subscription ?? workspaceInput.parse(query);
            const eventService = forWorkspace(workspaceId);
            const memberRevision = await authorizeHooks(eventService, workspaceId);
            if (!env.WORKSPACE_EVENTS)
              throw new DomainError(
                "push_unavailable",
                "Live updates are unavailable. The dashboard can use fallback refresh.",
                503,
              );
            const expiresAt = Math.min(
              principal.expiresAt ?? Date.now() + PUSH_LIMITS.CONNECTION_MS,
              Date.now() + PUSH_LIMITS.CONNECTION_MS,
            );
            if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now())
              throw new DomainError(
                "unauthorized",
                "Renew your workspace sign-in.",
                401,
              );
            response = await env.WORKSPACE_EVENTS.getByName(workspaceId).fetch(
              new Request("https://workspace.internal/connect", {
                headers: {
                  Upgrade: "websocket",
                  ...socketIdentityHeader({
                    workspaceId,
                    subject: principal.subject,
                    tokenId: eventService.principal.tokenId ?? null,
                    memberRevision,
                    expiresAt,
                    ...(subscription
                      ? {
                          subscription: {
                            cursor: subscription.cursor,
                            memberRevision: subscription.memberRevision,
                            scope: {
                              view: subscription.view,
                              ...(subscription.repositoryId
                                ? { repositoryId: subscription.repositoryId }
                                : {}),
                            },
                          },
                        }
                      : {}),
                  }),
                },
              }),
            );
          } else if (url.pathname === "/mcp" && request.method === "POST") {
            diagnostic.operation = "mcp";
            const body = await readJson(request);
            const server = new McpServer({
              name: "maintainer-hq",
              version: "0.1.0",
            });
            for (const [name, command] of Object.entries(commands)) {
              server.registerTool(
                name,
                {
                  title: command.title,
                  description:
                    command.title +
                    " in an explicitly authorized workspace. Reported updates and provider-collected evidence retain their distinct provenance.",
                  inputSchema: command.schema as z.ZodType,
                  annotations: commandAnnotations(name, command.readOnly),
                },
                async (input: unknown) => {
                  const started = performance.now();
                  try {
                    return {
                      content: [
                        {
                          type: "text",
                          text: JSON.stringify(
                            await execute(name as CommandName, input),
                          ),
                        },
                      ],
                    };
                  } catch (error) {
                    return {
                      isError: true,
                      content: [
                        {
                          type: "text",
                          text: await errorResponse(error, {
                            operation: name,
                            started,
                          }).text(),
                        },
                      ],
                    };
                  }
                },
              );
            }
            const transport = new WebStandardStreamableHTTPServerTransport({
              sessionIdGenerator: undefined,
              enableJsonResponse: true,
            });
            await server.connect(transport);
            try {
              response = await transport.handleRequest(
                new Request(request.url, {
                  method: request.method,
                  headers: request.headers,
                  body: JSON.stringify(body),
                }),
              );
            } finally {
              await server.close();
            }
          } else if (
            url.pathname.startsWith("/api/commands/") &&
            request.method === "POST"
          ) {
            const name = url.pathname.slice("/api/commands/".length);
            if (!Object.hasOwn(commands, name))
              throw new DomainError("not_found", "Command not found", 404);
            const command = commands[name as CommandName];
            diagnostic.operation = name;
            response = Response.json(
              await execute(
                name as CommandName,
                command.schema.parse(await readJson(request)),
              ),
            );
          } else throw new DomainError("not_found", "Endpoint not found", 404);
        }
      } catch (error) {
        if (appManifestCallback) {
          const reference = crypto.randomUUID();
          emitDiagnostic({ event: "hq.github.app.manifest", correlationId: reference, attemptId: null, state: "reauthentication_required", stage: "authenticate", code: "unauthorized", elapsedMs: Math.round(performance.now() - diagnostic.started) });
          return githubAppManifestReturn(url.origin, "reauthentication_required", { reference });
        }
        response = errorResponse(error, diagnostic);
      }
      return secureResponse(response);
    },
  };
}
