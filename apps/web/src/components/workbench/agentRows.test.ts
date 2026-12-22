import { describe, expect, it } from "vite-plus/test";

import { agentSummary, type AgentRow } from "./agentRows";

function row(key: string, status: AgentRow["status"], childrenWorking = 0): AgentRow {
  return {
    key,
    status,
    childrenWorking,
    updatedAt: "2026-10-01T12:00:00Z",
    title: key,
    model: "test",
    project: "test",
    branch: null,
  };
}

describe("agentSummary", () => {
  it("keeps live counts when the toolbar is collapsed", () => {
    const rows = [
      row("question", "input", 1),
      row("parent", "ready", 2),
      row("paused", "offline"),
      row("done", "ready"),
    ];
    expect(agentSummary(rows, "all", 0)).toEqual({
      counts: { all: 4, attention: 1, active: 1, issue: 1, ready: 1 },
      visible: [],
      remaining: 0,
    });
  });

  it("puts requests ahead of errors and working threads, then sorts by recency", () => {
    const rows = [
      row("ready", "ready"),
      row("busy", "working"),
      row("old", "approval"),
      row("error", "failed"),
      { ...row("new", "request"), updatedAt: "2026-10-01T12:05:00Z" },
    ];
    const result = agentSummary(rows, "all", 4);
    expect(result.visible.map((entry) => entry.key)).toEqual(["new", "old", "error", "busy"]);
    expect(result.remaining).toBe(1);
    expect(agentSummary(rows, "attention", 1).remaining).toBe(1);
    expect(rows[0]?.key).toBe("ready");
  });
});
