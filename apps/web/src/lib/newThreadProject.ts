import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  projectHasReadyProvider,
  resolveNewThreadProject,
} from "@t3tools/client-runtime/state/new-thread-project";
import { selectProjectGroupingSettings } from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { AuthOrchestrationOperateScope, type ScopedProjectRef } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import { openCommandPalette } from "../commandPaletteBus";
import type { NewThreadHandler } from "../hooks/useHandleNewThread";
import { getClientSettings } from "../hooks/useSettings";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readProject, readProjects } from "../state/entities";
import { environmentPresentations, environmentSummaries } from "../state/presentation";
import { environmentProjects } from "../state/projects";
import { environmentServerConfigsAtom } from "../state/server";
import { environmentSession, readEnvironmentScope, sessionHasScope } from "../state/session";
import { resolveWorkbenchHomeProject } from "./chatThreadActions";

export const workbenchHomeProjectAtom = Atom.make((get) => {
  return resolveWorkbenchHomeProject({
    environments: get(environmentSummaries.identitiesAtom),
    projects: get(environmentProjects.projectsAtom),
    canStart: (id) => {
      const environment = get(environmentPresentations.presentationAtom(id));
      return (
        environment?.connection.phase === "connected" &&
        environment.serverConfig !== null &&
        sessionHasScope(get(environmentSession.sessionStateAtom(id)), AuthOrchestrationOperateScope)
      );
    },
  });
}).pipe(Atom.withLabel("web-workbench-home-project"));

/** Only unscoped New actions use this default. Never remap a VPS draft to a grouped laptop checkout. */
export function startWorkbenchThread(
  handleNewThread: NewThreadHandler,
  viewed: ScopedProjectRef | null | undefined,
): boolean {
  const home = appAtomRegistry.get(workbenchHomeProjectAtom);
  if (home === null) return false;
  if (home === "unavailable") {
    openCommandPalette({ open: "new-thread-in" });
    return true;
  }
  const active = viewed?.environmentId === home.environmentId ? readProject(viewed) : null;
  const project = active && !active.isScratch && active.archivedAt == null ? active : home;
  void handleNewThread(scopeProjectRef(project.environmentId, project.id));
  return true;
}

/** Where a new thread opens when the user named `project` but not a machine. */
export function readNewThreadProject(project: EnvironmentProject): EnvironmentProject {
  const configs = appAtomRegistry.get(environmentServerConfigsAtom);
  const connectedIds = appAtomRegistry.get(environmentSummaries.connectedEnvironmentIdsAtom);
  return resolveNewThreadProject({
    project,
    projects: readProjects(),
    settings: selectProjectGroupingSettings(getClientSettings()),
    hasReadyProvider: ({ environmentId, id }) =>
      projectHasReadyProvider(
        connectedIds.includes(environmentId) &&
          readEnvironmentScope(environmentId, AuthOrchestrationOperateScope),
        configs.get(environmentId),
        id,
      ),
  });
}

export function readNewThreadProjectRef(projectRef: ScopedProjectRef): ScopedProjectRef {
  const project = readProject(projectRef);
  if (project === null) return projectRef;
  const target = readNewThreadProject(project);
  return target === project ? projectRef : scopeProjectRef(target.environmentId, target.id);
}
