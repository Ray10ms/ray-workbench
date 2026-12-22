import { useGT } from "gt-react";
import {
  ChevronDownIcon,
  FilesIcon,
  GitBranchIcon,
  GitCompareIcon,
  TerminalIcon,
  WorkflowIcon,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { textDirection } from "../../textDirection";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Toggle } from "../ui/toggle";
import { InlineButton } from "../ui/button";
import { agentGroup, agentSummary, type AgentFilter, type AgentRow } from "./agentRows";

export interface WorkbenchTools {
  providerTabs?: ReactNode;
  modeSwitch?: ReactNode;
  chatFocused?: boolean;
  working?: boolean;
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
  active: "text-info-foreground",
  attention: "text-warning-foreground",
  issue: "text-error-foreground",
  ready: "text-muted-foreground",
};

interface BoardProps extends WorkbenchTools {
  rows: readonly AgentRow[];
  expanded: boolean;
  onExpand: (expanded: boolean) => void;
  onSelect: (key: string) => void;
}

const pageSize = 24;

export function WorkingAgent() {
  const gt = useGT();
  return (
    <span role="status" className="ray-working">
      <svg aria-hidden viewBox="0 0 32 28" width="30" height="26" fill="none">
        <g className="ray-bot">
          <path
            d="M16 10V6m-10 9H4v5h2m20-5h2v5h-2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <rect x="6" y="9" width="20" height="16" rx="6" fill="currentColor" />
          <rect x="8.5" y="12" width="15" height="10" rx="4" fill="var(--sidebar)" />
          <g className="ray-eyes" fill="currentColor">
            <rect x="12" y="15" width="2.5" height="4.5" rx="1.25" />
            <rect x="17.5" y="15" width="2.5" height="4.5" rx="1.25" />
          </g>
          <circle cx="16" cy="5" r="2" fill="currentColor" />
        </g>
        <g className="ray-sparks" fill="currentColor">
          <path d="M6 1 7 4 10 5 7 6 6 9 5 6 2 5 5 4Z" />
          <path d="M25 0 26 3 29 4 26 5 25 8 24 5 21 4 24 3Z" />
        </g>
      </svg>
      <span>{gt`Working`}</span>
    </span>
  );
}

export function AgentBoard(props: BoardProps) {
  const gt = useGT();
  const listId = useId();
  const [filter, setFilter] = useState<AgentFilter>("all");
  const [limit, setLimit] = useState(pageSize);
  const { counts, visible, remaining } = agentSummary(
    props.rows,
    filter,
    props.expanded ? limit : 0,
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
      className="@container shrink-0 border-y border-border bg-sidebar text-xs text-foreground"
    >
      {!props.chatFocused && props.modeSwitch && (
        <div className="ray-code-tools">
          {props.providerTabs}
          {props.modeSwitch}
        </div>
      )}
      {!props.chatFocused && !props.modeSwitch && props.providerTabs}
      <div className="flex min-h-8 items-center gap-1 overflow-x-auto px-2 @lg:px-4">
        {props.chatFocused && props.providerTabs}
        {props.working && <WorkingAgent />}
        <button
          type="button"
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-sm px-1 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring data-[chat=true]:ml-auto"
          data-chat={props.chatFocused}
          aria-expanded={props.expanded}
          aria-controls={listId}
          onClick={() => props.onExpand(!props.expanded)}
        >
          <ChevronDownIcon
            aria-hidden
            className={props.expanded ? "size-3.5" : "size-3.5 -rotate-90"}
          />
          {gt`Agents`}
        </button>
        {!props.expanded && (
          <div className="flex items-center gap-3 pl-2 tabular-nums">
            {filters.slice(1).map(([id, label]) =>
              id !== "all" && counts[id] > 0 && id !== "ready" ? (
                <span key={id} className={`flex items-center gap-1 whitespace-nowrap ${tones[id]}`}>
                  <span aria-hidden className="size-1.5 rounded-full bg-current" />
                  {counts[id]} <span className="@max-xl:sr-only">{label}</span>
                </span>
              ) : null,
            )}
          </div>
        )}
        {props.chatFocused ? (
          props.modeSwitch
        ) : (
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {tools.map(([Icon, label, open, available, onToggle]) => (
              <SharedTooltipTrigger
                key={label}
                label={label}
                side="bottom"
                render={
                  <Toggle
                    variant="ghost"
                    size="compact"
                    aria-label={label}
                    pressed={open}
                    disabled={!available}
                    onPressedChange={onToggle}
                  />
                }
              >
                <Icon aria-hidden className="size-3.5" />
                <span className="hidden @md:inline">{label}</span>
              </SharedTooltipTrigger>
            ))}
          </div>
        )}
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
              className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 border-b-2 border-transparent text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:border-primary aria-pressed:text-foreground"
            >
              {label}
              <span
                className={`font-mono text-2xs ${id === "all" || counts[id] === 0 ? "text-muted-foreground" : tones[id]}`}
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
            const title = row.title || gt`Untitled thread`;
            const workspace = [row.project, row.branch].filter(Boolean).join(" / ");
            return (
              <SharedTooltipTrigger
                key={row.key}
                label={[title, workspace, row.model, label].filter(Boolean).join(" · ")}
                render={
                  <button
                    type="button"
                    aria-current={row.key === props.activeKey ? "true" : undefined}
                    onClick={() => props.onSelect(row.key)}
                    className="grid min-h-8 w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-border/60 border-l-2 border-l-transparent px-3 text-left last:border-b-0 hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-current:border-l-primary aria-current:bg-primary/10 @lg:px-5 @2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.8fr)_7.5rem]"
                  />
                }
              >
                <span className="min-w-0 py-1.5">
                  <span
                    dir={textDirection(row.title) ?? "auto"}
                    className="block truncate font-medium"
                  >
                    {title}
                  </span>
                  <span
                    className="mt-0.5 block truncate text-2xs text-muted-foreground @2xl:hidden"
                    dir="auto"
                  >
                    {[row.project, row.model].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="hidden min-w-0 items-center gap-1.5 text-muted-foreground @2xl:flex">
                  <GitBranchIcon aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate" dir="ltr">
                    {workspace}
                  </span>
                </span>
                <span
                  dir="ltr"
                  className="hidden truncate font-mono text-2xs text-muted-foreground @2xl:block"
                >
                  {row.model}
                </span>
                <span className={`flex min-w-0 items-center justify-end gap-1.5 ${tones[group]}`}>
                  {row.childrenWorking > 0 && (
                    <span className="flex items-center gap-1">
                      <span className="sr-only">{gt`Running subagents`}</span>
                      <WorkflowIcon className="size-3.5" />
                      {row.childrenWorking}
                    </span>
                  )}
                  <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
                  <span className="truncate">{label}</span>
                </span>
              </SharedTooltipTrigger>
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
