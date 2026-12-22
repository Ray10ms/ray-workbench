import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { ChatSplitter, EditorDock } from "./EditorDock";
import { WorkingAgent } from "./AgentBoard";
import { shouldRevealWorkspace, WorkbenchModeSwitch } from "./WorkbenchNavigation";

function renderDock(options: {
  enabled?: boolean;
  hidden?: boolean;
  open?: boolean;
  file?: boolean;
  canUseTerminal?: boolean;
}) {
  return renderToStaticMarkup(
    <EditorDock
      enabled={options.enabled ?? true}
      hidden={options.hidden ?? false}
      maximized={false}
      projectName="Workspace test"
      panel={options.file ? <section data-file="test.ts" /> : null}
      terminal={options.open ? <div data-terminal="running" /> : null}
      terminalOpen={!!options.open}
      onTerminal={() => {}}
      onRestore={() => {}}
      canUseTerminal={options.canUseTerminal ?? true}
      hasTabs={false}
    />,
  );
}

describe("desktop editor layout", () => {
  it("offers a file action and a shell action on an empty project", () => {
    const html = renderDock({});
    expect(html).toContain("Workspace test");
    expect(html).toContain('class="ray-terminal-tab"');
    expect(html).toContain('class="ray-start-content"');
  });
  it("keeps the active editor above the terminal without another launch button", () => {
    const html = renderDock({ file: true, open: true });
    expect(html).toContain('data-file="test.ts"');
    expect(html.indexOf('data-terminal="running"')).toBeGreaterThan(
      html.indexOf('data-file="test.ts"'),
    );
    expect(html).not.toContain("ray-terminal-tab");
  });
  it("respects read-only terminal access and avoids duplicating narrow layout drawers", () => {
    expect(renderDock({ canUseTerminal: false })).not.toContain("ray-terminal-tab");
    const html = renderDock({ enabled: false, open: true, file: true });
    expect(html).toContain('data-file="test.ts"');
    expect(html).not.toContain("ray-editor");
    expect(html).not.toContain("data-terminal");
  });
  it("exposes a keyboard-focusable resize control with the saved width", () => {
    const html = renderToStaticMarkup(<ChatSplitter width={425} change={() => {}} />);
    expect(html).toContain('role="separator"');
    expect(html).toContain('aria-valuenow="425"');
    expect(html.toLowerCase()).toContain('tabindex="0"');
  });
});

describe("chat workspace", () => {
  const previous = { thread: "a", surface: "file", reveal: 4, terminal: "shell-1" };
  it("keeps restored files and the running terminal mounted but out of chat", () => {
    const html = renderDock({ hidden: true, open: true, file: true });
    expect(html).toMatch(/<section class="ray-editor" hidden/);
    expect(html).toContain('data-terminal="running"');
    expect(html).toContain('data-file="test.ts"');
  });
  it("does not reveal stale panels when switching sessions or closing a shell", () => {
    expect(shouldRevealWorkspace(previous, previous)).toBe(false);
    expect(shouldRevealWorkspace(previous, { ...previous, thread: "b", surface: "other" })).toBe(
      false,
    );
    expect(shouldRevealWorkspace(previous, { ...previous, surface: null, terminal: null })).toBe(
      false,
    );
    expect(shouldRevealWorkspace({ ...previous, thread: null }, previous)).toBe(false);
  });
  it("reveals explicit file, line and terminal requests in the same session", () => {
    expect(shouldRevealWorkspace(previous, { ...previous, surface: "other" })).toBe(true);
    expect(shouldRevealWorkspace(previous, { ...previous, reveal: 5 })).toBe(true);
    expect(shouldRevealWorkspace(previous, { ...previous, terminal: "shell-2" })).toBe(true);
  });
  it("exposes the selected mode and an accessible working status", () => {
    for (const code of [false, true]) {
      const html = renderToStaticMarkup(<WorkbenchModeSwitch code={code} change={() => {}} />);
      expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
      expect(html.indexOf('aria-pressed="true"') < html.indexOf('aria-pressed="false"')).toBe(
        !code,
      );
    }
    const working = renderToStaticMarkup(<WorkingAgent />);
    expect(working).toContain('role="status"');
    expect(working).toContain('class="ray-eyes"');
    expect(working).toContain('class="ray-sparks"');
  });
});
