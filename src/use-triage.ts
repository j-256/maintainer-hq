import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AttentionItem } from "../shared/attention";
import { CAPABILITY, type Snapshot } from "../shared/domain";
import {
  TRIAGE_LIMITS,
  digestIdentity,
  triageIdentity,
  type TriageChange,
  type TriageState,
} from "../shared/triage";
import { command } from "./lib/api";

export function useTriage(
  snapshot: Snapshot,
  items: AttentionItem[],
  recordVisit: boolean,
  now: number,
) {
  const workspaceId = snapshot.workspace.id;
  const cache = useQueryClient();
  const queryKey = ["triage", workspaceId, snapshot.principal.subject];
  const allowed = snapshot.capabilities.includes(CAPABILITY.PREFERENCES);
  const saved = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      command<TriageState>("triage_get", { workspaceId }, signal),
    retry: false,
    staleTime: 0,
  });
  const [baseline, setBaseline] = useState<string[] | null | undefined>();
  const [keys, setKeys] = useState<Map<string, string>>(new Map());
  const recorded = useRef(false);
  const { mutate, isPending, error, reset } = useMutation({
    mutationFn: ({
      change,
      revision,
    }: {
      change: TriageChange;
      revision: number;
    }) =>
      command<TriageState>("triage_update", { workspaceId, revision, change }),
    onSuccess: (state) => cache.setQueryData(queryKey, state),
    retry: false,
  });
  const serialized = JSON.stringify(
    items.map((item) => [item.id, triageIdentity(item)]),
  );
  const [ready, setReady] = useState("");
  useEffect(() => {
    let ignore = false;
    const identities: [string, string][] = JSON.parse(serialized);
    void Promise.all(
      identities.map(
        async ([id, value]) => [id, await digestIdentity(value)] as const,
      ),
    ).then((rows) => {
      if (ignore) return;
      setKeys(new Map(rows));
      setReady(serialized);
    });
    return () => {
      ignore = true;
    };
  }, [serialized]);
  const state = !saved.error ? saved.data : undefined;
  const available = !!state && ready === serialized;
  useEffect(() => {
    if (!available || !state || saved.isFetching || recorded.current) return;
    setBaseline((previous) => (previous === undefined ? state.seen : previous));
    if (!recordVisit || !allowed || isPending || error) return;
    recorded.current = true;
    const visit = [...keys.values()].slice(0, TRIAGE_LIMITS.SEEN).sort();
    if (JSON.stringify(state.seen) !== JSON.stringify(visit))
      mutate({
        change: { action: "visit", keys: visit },
        revision: state.revision,
      });
  }, [
    available,
    state,
    saved.isFetching,
    allowed,
    recordVisit,
    keys,
    isPending,
    error,
    mutate,
  ]);
  const seen = new Set(baseline ?? []);
  const marks = new Map(
    state?.marks
      .filter((m) => !m.until || Date.parse(m.until) > now)
      .map((m) => [m.key, m]),
  );
  const status = (item: AttentionItem) => {
    const key = available ? keys.get(item.id) : undefined;
    const mark = key ? marks.get(key) : undefined;
    return { mark, isNew: !!key && !!baseline && !seen.has(key), key };
  };
  return {
    status,
    canSave: allowed && available,
    busy: isPending || saved.isFetching,
    hasVisit: !!baseline,
    error: saved.error ?? error,
    retry: () => {
      recorded.current = false;
      reset();
      void saved.refetch();
    },
    change: (change: TriageChange) => {
      if (state && allowed && !isPending)
        mutate({ change, revision: state.revision });
    },
  };
}
