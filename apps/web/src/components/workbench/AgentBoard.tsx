import { useGT } from "gt-react";
import {
  ActivityIcon,
  ArrowUpRightIcon,
  ChevronDownIcon,
  FilesIcon,
  GitBranchIcon,
  GitCompareIcon,
  TerminalIcon,
  WorkflowIcon,
} from "lucide-react";
import { useId, useMemo, useState } from "react";

import { textDirection } from "../../textDirection";
import { Toggle } from "../ui/toggle";
import { InlineButton } from "../ui/button";
import { agentGroup, agentSummary, type AgentFilter, type AgentRow } from "./agentRows";

export interface WorkbenchTools {
  activeKey: string | null;
  filesAvailable: boolean;
  diffAvailable: boolean;
  terminalAvailable: boolean;
  filesOpen: boolean;
  diffOpen: boolean;
  terminalOpen: boolean;
  onFiles: () => void;
  onChanges: () => void;
  onTerminal: () => void;
}

const tones = {
  active: "text-teal-700 dark:text-teal-300",
  attention: "text-amber-800 dark:text-amber-300",
  issue: "text-rose-700 dark:text-rose-300",
  ready: "text-muted-foreground",
};

interface BoardProps extends WorkbenchTools {
  rows: readonly AgentRow[];
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
  onSelect: (key: string) => void;
}

const pageSize = 24;

export function AgentBoard(props: BoardProps) {
  const gt = useGT();
  const listId = useId();
  const [filter, setFilter] = useState<AgentFilter>("all");
  const [limit, setLimit] = useState(pageSize);
  const { counts, visible, remaining } = useMemo(
    () => agentSummary(props.rows, filter, props.expanded ? limit : 0),
    [props.rows, filter, props.expanded, limit],
  );
  const labels = {
    approval: gt`Approval`,
    input: gt`Input`,
    action: gt`Action needed`,
    request: gt`Request`,
    failed: gt`Failed`,
    limited: gt`Limit reached`,
    offline: gt`Offline`,
    preparing: gt`Preparing`,
    connecting: gt`Connecting`,
    reconnecting: gt`Reconnecting`,
    waiting: gt`Waiting`,
    working: gt`Working`,
    ready: gt`Ready`,
  };
  const filters = [
    ["all", gt`All`],
    ["active", gt`Active`],
    ["attention", gt`Needs input`],
    ["issue", gt`Issues`],
    ["ready", gt`Ready`],
  ] as const;
  const tools = [
    [FilesIcon, gt`Files`, props.filesOpen, props.filesAvailable, props.onFiles],
    [GitCompareIcon, gt`Changes`, props.diffOpen, props.diffAvailable, props.onChanges],
    [TerminalIcon, gt`Terminal`, props.terminalOpen, props.terminalAvailable, props.onTerminal],
  ] as const;

  return (
    <section
      aria-label={gt`Agent dashboard`}
      className="@container shrink-0 border-y border-border bg-background text-xs text-foreground"
    >
      <div className="flex min-h-10 items-center gap-1 overflow-x-auto px-2 @lg:px-4">
        <button
          type="button"
          className="flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-sm px-1 font-semibold hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
          aria-expanded={props.expanded}
          aria-controls={listId}
          onClick={() => props.onExpand(!props.expanded)}
        >
          <ActivityIcon aria-hidden className="size-4 text-teal-700 dark:text-teal-300" />
          {gt`Agents`}
          <ChevronDownIcon
            aria-hidden
            className={props.expanded ? "size-3 rotate-180" : "size-3"}
          />
        </button>
        {!props.expanded && (
          <div className="flex items-center gap-3 pl-2 tabular-nums">
            {filters.slice(1).map(([id, label]) =>
              id !== "all" && counts[id] > 0 && id !== "ready" ? (
                <span
                  key={id}
                  className={`flex items-center gap-1 whitespace-nowrap ${tones[id]}`}
                  title={label}
                >
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                  {counts[id]} <span className="@max-xl:sr-only">{label}</span>
                </span>
              ) : null,
            )}
          </div>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {tools.map(([Icon, label, open, available, onToggle]) => (
            <Toggle
              key={label}
              variant="ghost"
              size="compact"
              aria-label={label}
              title={label}
              pressed={open}
              disabled={!available}
              onPressedChange={onToggle}
            >
              <Icon aria-hidden className="size-3.5" />
              <span className="hidden @md:inline">{label}</span>
            </Toggle>
          ))}
        </div>
      </div>
      <div hidden={!props.expanded} id={listId}>
        <div
          className="flex items-center gap-4 overflow-x-auto border-y border-border bg-muted/35 px-3 @lg:gap-6 @lg:px-5"
          role="group"
          aria-label={gt`Filter threads by status`}
        >
          {filters.map(([id, label]) => (
            <button
              type="button"
              key={id}
              aria-pressed={filter === id}
              onClick={() => {
                setFilter(id);
                setLimit(pageSize);
              }}
              className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 border-transparent text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:border-teal-500 aria-pressed:text-foreground"
            >
              {label}
              <span
                className={`font-mono text-[11px] ${id === "all" || counts[id] === 0 ? "text-muted-foreground" : tones[id]}`}
              >
                {counts[id]}
              </span>
            </button>
          ))}
        </div>
        <div className="max-h-[min(23dvh,12rem)] overflow-y-auto overscroll-contain">
          {visible.map((row) => {
            const group = agentGroup(row);
            const label =
              row.status === "ready" && row.childrenWorking ? gt`Subagents` : labels[row.status];
            return (
              <button
                key={row.key}
                type="button"
                aria-current={row.key === props.activeKey ? "true" : undefined}
                onClick={() => props.onSelect(row.key)}
                className="group grid min-h-10 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 border-l-2 border-l-transparent px-3 text-left last:border-b-0 hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-current:border-l-teal-500 aria-current:bg-teal-500/8 @lg:px-5 @2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)_7.5rem]"
              >
                <span className="min-w-0 py-1.5">
                  <span
                    dir={textDirection(row.title) ?? "auto"}
                    title={row.title}
                    className="block truncate font-medium"
                  >
                    {row.title || gt`Untitled thread`}
                  </span>
                  <span
                    className="mt-0.5 block truncate text-[11px] text-muted-foreground @2xl:hidden"
                    dir="auto"
                  >
                    {[row.project, row.model].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="hidden min-w-0 items-center gap-1.5 text-muted-foreground @2xl:flex">
                  <GitBranchIcon aria-hidden className="size-3.5 shrink-0" />
                  <span
                    className="truncate"
                    dir="ltr"
                    title={[row.project, row.branch].filter(Boolean).join(" / ")}
                  >
                    {row.project}
                    {row.project && row.branch ? " / " : ""}
                    {row.branch}
                  </span>
                </span>
                <span
                  dir="ltr"
                  className="hidden truncate font-mono text-[11px] text-muted-foreground @2xl:block"
                  title={row.model}
                >
                  {row.model}
                </span>
                <span className={`flex min-w-0 items-center justify-end gap-1.5 ${tones[group]}`}>
                  {row.childrenWorking > 0 && (
                    <span className="flex items-center gap-1" title={gt`Running subagents`}>
                      <WorkflowIcon className="size-3.5" />
                      {row.childrenWorking}
                    </span>
                  )}
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
                  <span className="truncate" title={label}>
                    {label}
                  </span>
                  <ArrowUpRightIcon
                    aria-hidden
                    className="size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground"
                  />
                </span>
              </button>
            );
          })}
          {visible.length === 0 && (
            <p className="px-5 py-4 text-muted-foreground">
              {counts.all === 0
                ? gt`Start a thread to see agent activity here.`
                : gt`No threads with this status.`}
            </p>
          )}
          {remaining > 0 && (
            <div className="px-5 py-2">
              <InlineButton
                tone="muted"
                onClick={() => setLimit(limit + pageSize)}
              >{gt`Show more threads`}</InlineButton>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
