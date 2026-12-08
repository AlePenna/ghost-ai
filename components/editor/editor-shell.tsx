"use client";

import { useRef, useState, type ReactNode } from "react";

import { AiSidebar } from "@/components/editor/ai-sidebar";
import {
  CanvasSaveProvider,
  useCanvasSaveState,
} from "@/components/editor/canvas-save-context";
import { EditorHome } from "@/components/editor/editor-home";
import { EditorNavbar } from "@/components/editor/editor-navbar";
import { ProjectDialogs } from "@/components/editor/project-dialogs";
import { ShareDialog } from "@/components/editor/share-dialog";
import { StarterTemplatesModal } from "@/components/editor/starter-templates-modal";
import {
  TemplateImportProvider,
  useTemplateImporterRef,
} from "@/components/editor/template-import-context";
import { ProjectSidebar } from "@/components/editor/project-sidebar";
import { useProjectActions } from "@/hooks/use-project-actions";
import type { Project } from "@/lib/projects";
import { cn } from "@/lib/utils";

interface EditorShellProps {
  ownedProjects: Project[];
  sharedProjects: Project[];
  /** Main content; defaults to the editor home prompt. */
  children?: ReactNode;
  /** Set on a project workspace: highlights it and shows workspace actions. */
  workspace?: { id: string; name: string };
}

export function EditorShell({
  ownedProjects,
  sharedProjects,
  children,
  workspace,
}: EditorShellProps) {
  const [isOpen, setIsOpen] = useState(Boolean(workspace));
  const [isAiOpen, setIsAiOpen] = useState(true);
  const aiToggleRef = useRef<HTMLButtonElement>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const templateImporterRef = useTemplateImporterRef();
  const [canvasSave, setCanvasSave] = useCanvasSaveState();
  const actions = useProjectActions();

  return (
    <div className="flex h-screen flex-col">
      <EditorNavbar
        isSidebarOpen={isOpen}
        onToggleSidebar={() => setIsOpen((o) => !o)}
        projectName={workspace?.name}
        isAiSidebarOpen={isAiOpen}
        onToggleAiSidebar={workspace ? () => setIsAiOpen((o) => !o) : undefined}
        aiToggleRef={aiToggleRef}
        onShare={() => setIsShareOpen(true)}
        onOpenTemplates={() => setIsTemplatesOpen(true)}
        saveStatus={canvasSave.status}
        onSave={canvasSave.saveNow ?? undefined}
        isWorkspace={Boolean(workspace)}
      />
      {workspace ? (
        // Full-bleed canvas; both sidebars float over it (absolute, z-30) so
        // the dotted background runs edge-to-edge underneath them.
        <div
          className={cn(
            "relative min-h-0 flex-1 overflow-hidden bg-base",
            // Lets canvas chrome clear the open sidebars on desktop: the
            // MiniMap the AI panel, the control bar the project sidebar.
            isAiOpen && "md:[--canvas-inset-right:21.5rem]",
            isOpen && "md:[--canvas-inset-left:21.5rem]",
          )}
        >
          <TemplateImportProvider importerRef={templateImporterRef}>
            <CanvasSaveProvider setState={setCanvasSave}>
              {children}
            </CanvasSaveProvider>
          </TemplateImportProvider>
          <ProjectSidebar
            isOpen={isOpen}
            docked
            onClose={() => setIsOpen(false)}
            currentProjectId={workspace?.id}
            ownedProjects={ownedProjects}
            sharedProjects={sharedProjects}
            onNewProject={actions.openCreate}
            onRenameProject={actions.openRename}
            onDeleteProject={actions.openDelete}
          />
          <AiSidebar
            isOpen={isAiOpen}
            onClose={() => setIsAiOpen(false)}
            returnFocusRef={aiToggleRef}
          />
        </div>
      ) : (
        <>
          <ProjectSidebar
            isOpen={isOpen}
            onClose={() => setIsOpen(false)}
            ownedProjects={ownedProjects}
            sharedProjects={sharedProjects}
            onNewProject={actions.openCreate}
            onRenameProject={actions.openRename}
            onDeleteProject={actions.openDelete}
          />
          {children ?? <EditorHome onNewProject={actions.openCreate} />}
        </>
      )}
      {workspace ? (
        <>
          <ShareDialog
            open={isShareOpen}
            onOpenChange={setIsShareOpen}
            projectId={workspace.id}
          />
          <StarterTemplatesModal
            open={isTemplatesOpen}
            onOpenChange={setIsTemplatesOpen}
            onImport={(template) => {
              const importer = templateImporterRef.current;
              if (!importer) return false;
              importer(template);
              return true;
            }}
          />
        </>
      ) : null}
      <ProjectDialogs {...actions} />
    </div>
  );
}
