import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { FilesIcon, PlusIcon, TerminalIcon } from "lucide-react";
import { lazy, Suspense, use, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { FileTabMode, RightPanelSurface } from "../../rightPanelStore";
import { DockedEditor, WorkbenchNavigation } from "./WorkbenchNavigation";

const Explorer = lazy(() => import("../files/FileBrowserPanel"));

export function ProjectExplorer(props: {
  cwd: string;
  environmentId: EnvironmentId;
  projectName: string;
  surface: RightPanelSurface | null;
  onOpenFile: (path: string, mode?: FileTabMode) => void;
  workspaceMutationId: string | null;
}) {
  const navigation = use(WorkbenchNavigation);
  const gt = useGT();
  if (!navigation?.slot) return null;
  const file = props.surface?.kind === "file" && !props.surface.attachment ? props.surface : null;
  return createPortal(
    <div data-ray-tree="" className="ray-tree">
      <div className="ray-project" dir="auto">
        {props.projectName}
      </div>
      {navigation.explorer && (
        <Suspense
          fallback={
            <div
              role="status"
              className="p-3 text-xs text-muted-foreground"
            >{gt`Loading files…`}</div>
          }
        >
          <Explorer
            key={JSON.stringify([props.environmentId, props.cwd])}
            environmentId={props.environmentId}
            cwd={props.cwd}
            workspaceMutationId={props.workspaceMutationId}
            projectName={props.projectName}
            selectedPath={file?.relativePath ?? null}
            selectedPathRevealId={file?.revealRequestId ?? 0}
            onOpenFile={props.onOpenFile}
            answersPanelFind={navigation.filesVisible && !props.surface}
          />
        </Suspense>
      )}
    </div>,
    navigation.slot,
  );
}

export function EditorDock(props: {
  enabled: boolean;
  hidden?: boolean;
  maximized: boolean;
  panel: ReactNode;
  terminal: ReactNode;
  terminalOpen: boolean;
  onTerminal: () => void;
  canUseTerminal: boolean;
  projectName: string;
  hasTabs: boolean;
  onRestore: () => void;
}) {
  const nav = use(WorkbenchNavigation);
  const gt = useGT();
  if (!props.enabled) return props.panel;
  return (
    <section className="ray-editor" hidden={props.hidden} aria-label={gt`Editor`}>
      <div className="ray-tabs">
        <DockedEditor value={true}>
          {props.panel ?? (
            <div className="ray-start">
              <div className="ray-start-header">{gt`Editor`}</div>
              <div className="ray-start-content">
                <img src="/ray-workbench.svg" alt="" width={56} height={56} />
                <h2 dir="auto">{props.projectName}</h2>
                <button type="button" onClick={() => nav?.showFiles(true)}>
                  <FilesIcon aria-hidden size={16} />
                  {gt`Open file`}
                </button>
                {props.hasTabs && (
                  <button type="button" onClick={props.onRestore}>{gt`Show tabs`}</button>
                )}
              </div>
            </div>
          )}
        </DockedEditor>
      </div>
      <div className="ray-terminal" hidden={props.maximized}>
        {!props.terminalOpen && props.canUseTerminal && (
          <button
            type="button"
            className="ray-terminal-tab"
            onClick={props.onTerminal}
            aria-expanded={false}
          >
            <TerminalIcon size={15} aria-hidden />
            {gt`Terminal`}
            <PlusIcon className="ml-auto" aria-hidden size={15} />
          </button>
        )}
        <DockedEditor value={true}>{props.terminal}</DockedEditor>
      </div>
    </section>
  );
}

export function ChatSplitter({
  width,
  change,
}: {
  width: number;
  change: (width: number) => void;
}) {
  const gt = useGT();
  const limit = (size: number) => Math.max(320, Math.min(700, Math.round(size)));
  const fromPointer = (el: HTMLElement, x: number) =>
    limit((el.parentElement?.getBoundingClientRect().right ?? x) - x);
  return (
    <div
      role="separator"
      className="ray-splitter"
      tabIndex={0}
      aria-label={gt`Chat`}
      aria-orientation="vertical"
      aria-valuemin={320}
      aria-valuemax={700}
      aria-valuenow={width}
      onPointerDown={(e) => {
        if (e.button === 0) e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const el = e.currentTarget;
        if (el.hasPointerCapture(e.pointerId))
          el.parentElement?.style.setProperty(
            "--ray-drag-width",
            fromPointer(el, e.clientX) + "px",
          );
      }}
      onPointerUp={(e) => {
        const el = e.currentTarget;
        if (el.hasPointerCapture(e.pointerId)) change(fromPointer(el, e.clientX));
      }}
      onLostPointerCapture={(e) =>
        e.currentTarget.parentElement?.style.removeProperty("--ray-drag-width")
      }
      onDoubleClick={() => change(390)}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End")
          return;
        e.preventDefault();
        change(
          e.key === "Home"
            ? 320
            : e.key === "End"
              ? 700
              : limit(width + (e.key === "ArrowLeft" ? 16 : -16)),
        );
      }}
    />
  );
}
