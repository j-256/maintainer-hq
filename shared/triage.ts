import { z } from "zod";
import { workspaceInput } from "./domain";
import type { AttentionItem } from "./attention";

export const TRIAGE_LIMITS = Object.freeze({
  SEEN: 1000,
  MARKS: 200,
  SNOOZE_MS: 24 * 60 * 60 * 1000,
});
const key = z.string().regex(/^[a-f0-9]{32}$/);
const keys = z
  .array(key)
  .max(TRIAGE_LIMITS.SEEN)
  .refine((items) => items.length === new Set(items).size);
const revision = z.number().int().safe().nonnegative();
export const triageSchema = z
  .object({
    seen: keys.nullable(),
    marks: z
      .array(z.object({ key, until: z.iso.datetime().nullable() }).strict())
      .max(TRIAGE_LIMITS.MARKS),
  })
  .strict();
export type TriageState = z.infer<typeof triageSchema> & { revision: number };
export const triageUpdateInput = workspaceInput
  .extend({
    revision,
    change: z.discriminatedUnion("action", [
      z.object({ action: z.literal("visit"), keys }).strict(),
      z
        .object({ action: z.enum(["acknowledge", "snooze", "restore"]), key })
        .strict(),
    ]),
  })
  .strict();
export type TriageChange = z.infer<typeof triageUpdateInput>["change"];

export function triageIdentity(item: AttentionItem) {
  // Observation times advance on an identical refresh. Bind decisions to the finding instead
  return JSON.stringify([
    item.id,
    item.category,
    item.severity,
    item.title,
    item.reason,
    item.href,
    item.source,
    item.connectionId,
    item.repositoryIds,
    item.projectIds,
    item.evidenceKey,
  ]);
}

export async function digestIdentity(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes, 0, 16), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export function attentionKey(item: AttentionItem) {
  return digestIdentity(triageIdentity(item));
}

export async function withTriageKeys(items: AttentionItem[]) {
  return Promise.all(
    items.map(async (item) => ({
      ...item,
      triageKey: await attentionKey(item),
    })),
  );
}

export function updateTriage(
  state: TriageState,
  change: TriageChange,
  now: number,
) {
  const marks = state.marks.filter(
    (m) =>
      (!m.until || Date.parse(m.until) > now) &&
      (change.action === "visit" || m.key !== change.key),
  );
  if (change.action === "snooze" || change.action === "acknowledge") {
    marks.unshift({
      key: change.key,
      until:
        change.action === "snooze"
          ? new Date(now + TRIAGE_LIMITS.SNOOZE_MS).toISOString()
          : null,
    });
  }
  return {
    seen: change.action === "visit" ? change.keys : state.seen,
    marks: marks.slice(0, TRIAGE_LIMITS.MARKS),
  };
}

export function triageGroups(
  items: AttentionItem[],
  repositories: ReadonlyMap<string, { classification: string }>,
) {
  const groups = new Map<string, AttentionItem[]>();
  for (const item of items) {
    const repo = item.repositoryIds.length === 1 ? item.repositoryIds[0] : null;
    const key =
      item.coverageState && repo
        ? JSON.stringify([
            item.coverageState,
            repositories.get(repo)?.classification,
            item.source,
            item.reason,
          ])
        : repo
          ? item.category + ":" + repo
          : item.id;
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return [...groups.values()];
}
