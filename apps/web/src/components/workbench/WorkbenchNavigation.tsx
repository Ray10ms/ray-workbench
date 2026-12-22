import { useGT } from "gt-react";
import { CodeXmlIcon, FolderPlusIcon, MessageSquareIcon } from "lucide-react";
import { createContext, use, useState, type ReactNode } from "react";
import { openCommandPalette } from "../../commandPaletteBus";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { useSidebar } from "../ui/sidebar";

type Navigation = {
  slot: HTMLDivElement | null;
  mount: (node: HTMLDivElement | null) => void;
  explorer: boolean;
  filesVisible: boolean;
  showFiles: (focus?: boolean) => void;
  showThreads: () => void;
};
export const WorkbenchNavigation = createContext<Navigation | null>(null);
export const DockedEditor = createContext(false);

type WorkspaceSelection = {
  thread: string | null;
  surface: string | null;
  reveal: number | null;
  terminal: string | null;
};

// Restoring a thread with old tabs must not pull the user out of chat. A new
// file link or shell opened from the conversation should still be visible.
export function shouldRevealWorkspace(previous: WorkspaceSelection, next: WorkspaceSelection) {
  return (
    previous.thread === next.thread &&
    next.thread !== null &&
    ((next.surface !== null &&
      (previous.surface !== next.surface || previous.reveal !== next.reveal)) ||
      (next.terminal !== null && previous.terminal !== next.terminal))
  );
}

export function useWorkbenchMode(selection: WorkspaceSelection) {
  const [code, setCode] = useState(false);
  const [previous, setPrevious] = useState(selection);
  if (
    previous.thread !== selection.thread ||
    previous.surface !== selection.surface ||
    previous.reveal !== selection.reveal ||
    previous.terminal !== selection.terminal
  ) {
    setPrevious(selection);
    if (shouldRevealWorkspace(previous, selection)) setCode(true);
  }
  return [code, setCode] as const;
}

export function WorkbenchModeSwitch({
  code,
  change,
}: {
  code: boolean;
  change: (value: boolean) => void;
}) {
  const gt = useGT();
  return (
    <div className="ray-mode" role="group" aria-label={gt`Workspace`}>
      <button type="button" aria-pressed={!code} onClick={() => change(false)}>
        <MessageSquareIcon size={14} aria-hidden />
        {gt`Chat`}
      </button>
      <button type="button" aria-pressed={code} onClick={() => change(true)}>
        <CodeXmlIcon size={15} aria-hidden />
        {gt`Code`}
      </button>
    </div>
  );
}

export function WorkbenchProvider({ children }: { children: ReactNode }) {
  const { open, setOpen } = useSidebar();
  const [slot, mount] = useState<HTMLDivElement | null>(null);
  const [explorer, selectExplorer] = useState(false);
  const showFiles = (focus = false) => {
    setOpen(true);
    selectExplorer(true);
    if (focus)
      requestAnimationFrame(() =>
        slot?.querySelector<HTMLInputElement>('input[name="project-files-search"]')?.focus(),
      );
  };
  const showThreads = () => {
    selectExplorer(false);
    setOpen(true);
  };
  return (
    <WorkbenchNavigation
      value={{ slot, mount, explorer, filesVisible: explorer && open, showFiles, showThreads }}
    >
      {children}
    </WorkbenchNavigation>
  );
}

export function ProjectNavigation({ children }: { children: ReactNode }) {
  const nav = use(WorkbenchNavigation);
  const gt = useGT();
  if (!nav) return children;
  return (
    <div className="ray-navigation" data-files={nav.explorer}>
      <div className="ray-switch" role="group" aria-label={gt`Workspace`}>
        <button
          type="button"
          aria-pressed={!nav.explorer}
          onClick={nav.showThreads}
        >{gt`Sessions`}</button>
        <button
          type="button"
          aria-pressed={nav.explorer}
          onClick={() => nav.showFiles()}
        >{gt`Explorer`}</button>
        <SharedTooltipTrigger
          label={gt`Add project`}
          side="bottom"
          render={
            <button
              type="button"
              className="ml-auto flex items-center px-1"
              aria-label={gt`Add project`}
              onClick={() => {
                nav.showThreads();
                openCommandPalette({ open: "add-project" });
              }}
            />
          }
        >
          <FolderPlusIcon size={16} aria-hidden />
        </SharedTooltipTrigger>
      </div>
      <div className="ray-explorer" ref={nav.mount} />
      <div className="ray-threads">{children}</div>
    </div>
  );
}
