import type { ThreadListStatus } from "@t3tools/client-runtime/state/thread-status";

const groups = {
  approval: "attention",
  input: "attention",
  action: "attention",
  request: "attention",
  failed: "issue",
  limited: "issue",
  offline: "issue",
  working: "active",
  waiting: "active",
  preparing: "active",
  connecting: "active",
  reconnecting: "active",
  ready: "ready",
} as const satisfies Record<ThreadListStatus, string>;

export type AgentGroup = (typeof groups)[ThreadListStatus];
export type AgentFilter = AgentGroup | "all";
export type AgentRow = {
  readonly key: string;
  readonly title: string;
  readonly model: string;
  readonly project: string;
  readonly branch: string | null;
  readonly status: ThreadListStatus;
  readonly updatedAt: string;
  readonly childrenWorking: number;
};

export function agentGroup(row: AgentRow): AgentGroup {
  return row.status === "ready" && row.childrenWorking > 0 ? "active" : groups[row.status];
}

const priority = { attention: 0, issue: 1, active: 2, ready: 3 };

export function agentSummary(rows: readonly AgentRow[], filter: AgentFilter, limit: number) {
  const counts = { all: rows.length, active: 0, attention: 0, issue: 0, ready: 0 };
  const selected: AgentRow[] = [];
  for (const row of rows) {
    const group = agentGroup(row);
    counts[group]++;
    if (limit > 0 && (filter === "all" || group === filter)) selected.push(row);
  }
  selected.sort(
    (a, b) =>
      priority[agentGroup(a)] - priority[agentGroup(b)] || b.updatedAt.localeCompare(a.updatedAt),
  );
  return {
    counts,
    visible: selected.slice(0, limit),
    remaining: Math.max(0, selected.length - limit),
  };
}
