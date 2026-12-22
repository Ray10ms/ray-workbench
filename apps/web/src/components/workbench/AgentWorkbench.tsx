import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef, scopedThreadKey } from "@t3tools/client-runtime/environment";
import { resolveThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import { isListedThreadLineage } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";
import * as Schema from "effect/Schema";
import { memo, useMemo } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useProjects, useQuietThreadShells } from "../../state/entities";
import { liveShellEnvironmentIdsAtom } from "../../state/shell";
import { buildThreadRouteParams } from "../../threadRoutes";
import { AgentBoard, type WorkbenchTools } from "./AgentBoard";
import type { AgentRow } from "./agentRows";

export const AgentWorkbench = memo(function AgentWorkbench({
  compact,
  ...tools
}: WorkbenchTools & { compact: boolean }) {
  const router = useRouter();
  const [expanded, setExpanded] = useLocalStorage(
    compact ? "ray:agents:compact" : "ray:agents:desktop",
    !compact,
    Schema.Boolean,
  );
  const projects = useProjects();
  const threads = useQuietThreadShells();
  const live = useAtomValue(liveShellEnvironmentIdsAtom);
  const { rows, refs } = useMemo(() => {
    const titles = new Map<string, string>(
      projects.map((project) => [`${project.environmentId}:${project.id}`, project.title] as const),
    );
    const rows: AgentRow[] = [];
    const refs = new Map<string, ReturnType<typeof scopeThreadRef>>();
    for (const thread of threads) {
      if (thread.archivedAt !== null || !isListedThreadLineage(thread.lineage)) continue;
      const ref = scopeThreadRef(thread.environmentId, thread.id);
      const key = scopedThreadKey(ref);
      refs.set(key, ref);
      const connected = live.has(thread.environmentId);
      rows.push({
        key,
        title: thread.title,
        model: thread.modelSelection.model,
        project: titles.get(`${thread.environmentId}:${thread.projectId}`) ?? "",
        branch: thread.branch,
        status: connected ? resolveThreadListStatus(thread) : "offline",
        updatedAt: thread.updatedAt,
        childrenWorking: connected ? (thread.runningSubagentCount ?? 0) : 0,
      });
    }
    return { rows, refs };
  }, [threads, live, projects]);

  return (
    <AgentBoard
      {...tools}
      rows={rows}
      expanded={expanded}
      onExpand={setExpanded}
      onSelect={(key) => {
        const ref = refs.get(key);
        if (ref && key !== tools.activeKey) {
          void router.navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(ref),
          });
        }
        if (compact) setExpanded(false);
      }}
    />
  );
});
