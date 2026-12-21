import { localEndpointSummaries } from "@shared/local-endpoints";
import { parseManifestPermissions } from "@shared/module-permissions";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  File,
  Folder,
  FolderOpen,
  Loader2,
  Upload,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { TechnicalDetails } from "@/components/common/technical-details";
import { PageHeader } from "@/components/layout/page-header";
import {
  ApproveModulePermissionsDialog,
  ModuleLocalEndpointsSection,
  ModulePermissionsSection,
} from "@/components/modules/module-permissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useEngineScope } from "@/engine/context";
import { useTransientEvent } from "@/engine/hooks/use-correlated-request";
import { useInstalledModules, useModuleArchiveInstallRequest } from "@/engine/hooks/use-modules";
import { useTheme } from "@/hooks/use-theme";
import { useLogger } from "@/lib/logger-context";
import { MODULE_SETTINGS_PATH } from "@/lib/marketplace-route";
import { buildModuleArchive, computeModuleKey, readUploadedArchive, textFilesOf } from "@/lib/module-archive";
import { getLanguageFromPath } from "@/lib/module-files";
import { bareModuleKey } from "@/lib/module-key";
import { localEndpointsToApprove, permissionsToApprove } from "@/lib/module-permissions";
import { Editor } from "@/lib/monaco";
import { cn } from "@/lib/utils";

interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileNode[];
}

interface CheckResult {
  id: string;
  name: string;
  status: "pass" | "fail" | "warning";
  message: string;
}

function buildFileTree(paths: string[]): FileNode[] {
  const tree: FileNode[] = [];
  const pathMap = new Map<string, FileNode>();

  for (const path of paths) {
    const parts = path.split("/");
    let currentPath = "";

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      currentPath = currentPath ? `${currentPath}/${part}` : part;

      if (!pathMap.has(currentPath)) {
        const node: FileNode = {
          name: part,
          path: currentPath,
          isDirectory: !isLast,
          children: [],
        };

        pathMap.set(currentPath, node);

        if (i === 0) {
          tree.push(node);
        } else {
          const parentPath = parts.slice(0, i).join("/");
          const parent = pathMap.get(parentPath);
          if (parent) {
            parent.children = parent.children || [];
            parent.children.push(node);
          }
        }
      }
    }
  }

  return tree;
}

function FileExplorer({
  files,
  selectedPath,
  onSelect,
}: {
  files: FileNode[];
  selectedPath: string | null;
  onSelect: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const toggleExpand = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const renderNode = (node: FileNode, depth = 0) => {
    const isExpanded = expanded.has(node.path);
    const isSelected = selectedPath === node.path;
    const hasChildren = node.children && node.children.length > 0;

    return (
      <div key={node.path}>
        <button
          type="button"
          className={cn(
            "flex w-full items-center gap-1 px-2 py-1.5 rounded-md cursor-pointer hover:bg-muted text-sm text-left",
            isSelected && "bg-muted font-medium"
          )}
          style={{ paddingLeft: `${depth * 16 + 8}px` }}
          aria-expanded={node.isDirectory && hasChildren ? isExpanded : undefined}
          onClick={() => {
            if (node.isDirectory && hasChildren) {
              toggleExpand(node.path);
            } else if (!node.isDirectory) {
              onSelect(node.path);
            }
          }}
        >
          {node.isDirectory ? (
            <>
              {hasChildren ? (
                isExpanded ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                )
              ) : (
                <div className="w-4" />
              )}
              {isExpanded ? (
                <FolderOpen className="h-4 w-4 text-muted-foreground" />
              ) : (
                <Folder className="h-4 w-4 text-muted-foreground" />
              )}
            </>
          ) : (
            <>
              <div className="w-4" />
              <File className="h-4 w-4 text-muted-foreground" />
            </>
          )}
          <span className="truncate">{node.name}</span>
        </button>
        {node.isDirectory && hasChildren && isExpanded && (
          <div>{node.children?.map((child) => renderNode(child, depth + 1))}</div>
        )}
      </div>
    );
  };

  return (
    <ScrollArea className="h-full">
      <div className="p-2">{files.map((node) => renderNode(node))}</div>
    </ScrollArea>
  );
}

// Checks Pipeline
interface Check {
  id: string;
  name: string;
  run: (files: Record<string, string>) => Promise<CheckResult>;
}

const checks: Check[] = [
  {
    id: "json-validator",
    name: "JSON Validator",
    run: async (files) => {
      const jsonFiles = Object.entries(files).filter(([path]) => path.endsWith(".json"));

      for (const [path, content] of jsonFiles) {
        try {
          JSON.parse(content);
        } catch (error) {
          return {
            id: "json-validator",
            name: "JSON Validator",
            status: "fail",
            message: `Invalid JSON in ${path}: ${error instanceof Error ? error.message : "Parse error"}`,
          };
        }
      }

      return {
        id: "json-validator",
        name: "JSON Validator",
        status: "pass",
        message: `All ${jsonFiles.length} JSON files are valid`,
      };
    },
  },
  {
    id: "yaml-validator",
    name: "YAML Validator",
    run: async (files) => {
      // Simple YAML validation - in production you'd use a proper YAML parser
      const yamlFiles = Object.entries(files).filter(([path]) => path.endsWith(".yaml") || path.endsWith(".yml"));

      for (const [path, content] of yamlFiles) {
        // Basic YAML structure check
        if (content.trim() && !content.includes(":")) {
          return {
            id: "yaml-validator",
            name: "YAML Validator",
            status: "fail",
            message: `Invalid YAML structure in ${path}`,
          };
        }
      }

      return {
        id: "yaml-validator",
        name: "YAML Validator",
        status: "pass",
        message: `All ${yamlFiles.length} YAML files appear valid`,
      };
    },
  },
];

async function runChecks(files: Record<string, string>): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  for (const check of checks) {
    try {
      const result = await check.run(files);
      results.push(result);
    } catch (error) {
      results.push({
        id: check.id,
        name: check.name,
        status: "fail",
        message: `Check failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      });
    }
  }
  return results;
}

/**
 * The archive's manifest as currently edited: `undefined` when there is no
 * manifest.json, `null` when it does not parse to an object.
 */
function parseEditedManifest(files: Record<string, string>): Record<string, unknown> | null | undefined {
  const manifestContent =
    files["manifest.json"] ?? files[Object.keys(files).find((f) => f.endsWith("manifest.json")) ?? ""];
  if (manifestContent === undefined) {
    return undefined;
  }
  try {
    const parsed: unknown = JSON.parse(manifestContent);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function toSnakeCase(str: string): string {
  return str
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
}

/** How long the success message stays up before the page moves on to the installed modules. */
const SUCCESS_REDIRECT_DELAY_MS = 1500;

export default function ModuleInstall() {
  return (
    <div className="h-full min-w-0 flex-1 overflow-auto">
      <ModuleUpload />
    </div>
  );
}

function ModuleUpload() {
  const logger = useLogger();
  const [, navigate] = useLocation();
  const { mode } = useTheme();
  // The archive's files as their bytes; edits replace a text file's bytes, and
  // binary files pass through untouched.
  const [files, setFiles] = useState<Record<string, Uint8Array>>({});
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [checkResults, setCheckResults] = useState<CheckResult[]>([]);
  const [isRunningChecks, setIsRunningChecks] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);
  const [pendingModuleKey, setPendingModuleKey] = useState<string | null>(null);
  const [showErrorDetails, setShowErrorDetails] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [showFiles, setShowFiles] = useState(false);

  const { instanceId } = useEngineScope();
  const installArchive = useModuleArchiveInstallRequest();

  // Subscribe to transient events — Convex realtime pushes the moment the webhook emits one
  const installEvent = useTransientEvent(pendingModuleKey || null);

  const textFiles = useMemo(() => textFilesOf(files), [files]);
  const fileTree = useMemo(() => buildFileTree(Object.keys(files)), [files]);

  const installedModules = useInstalledModules();
  const editedManifest = useMemo(() => parseEditedManifest(textFiles), [textFiles]);
  const declaredPermissions = useMemo(
    () => (editedManifest === null ? null : parseManifestPermissions(editedManifest)),
    [editedManifest]
  );
  // Uploading a module that is already installed upgrades it, so only the
  // permissions the installed version lacked need approval. An installed row
  // without a stored manifest is treated as holding nothing.
  const installedRow = useMemo(() => {
    const manifestId = typeof editedManifest?.id === "string" ? editedManifest.id : undefined;
    if (!manifestId) {
      return undefined;
    }
    return (installedModules ?? []).find((m) => m.status === "installed" && bareModuleKey(m.moduleKey) === manifestId);
  }, [editedManifest, installedModules]);
  const permissionsNeedingApproval = useMemo(() => {
    if (!declaredPermissions) {
      return [];
    }
    const installedPermissions = installedRow?.manifest ? parseManifestPermissions(installedRow.manifest) : null;
    return permissionsToApprove(declaredPermissions, installedPermissions);
  }, [declaredPermissions, installedRow]);
  const declaredLocalEndpoints = useMemo(
    () => (editedManifest === null ? null : localEndpointSummaries(editedManifest)),
    [editedManifest]
  );
  const localEndpointsNeedingApproval = useMemo(() => {
    if (!declaredLocalEndpoints) {
      return [];
    }
    const installedEndpoints = installedRow?.manifest ? localEndpointSummaries(installedRow.manifest) : null;
    return localEndpointsToApprove(declaredLocalEndpoints, installedEndpoints);
  }, [declaredLocalEndpoints, installedRow]);

  // Find manifest file on load
  useEffect(() => {
    if (Object.keys(files).length > 0 && !selectedPath) {
      const manifestPath = Object.keys(files).find(
        (path) => path.endsWith("manifest.json") || path.endsWith("manifest.yaml") || path.endsWith("manifest.yml")
      );
      if (manifestPath) {
        setSelectedPath(manifestPath);
      } else {
        // Select first file
        const firstFile = Object.keys(files).find((path) => !path.endsWith("/"));
        if (firstFile) {
          setSelectedPath(firstFile);
        }
      }
    }
  }, [files, selectedPath]);

  // Run checks when files change
  useEffect(() => {
    if (Object.keys(files).length > 0) {
      setIsRunningChecks(true);
      runChecks(textFiles).then((results) => {
        setCheckResults(results);
        setIsRunningChecks(false);
      });
    }
  }, [files, textFiles]);

  // React to transient events from the engine webhook
  useEffect(() => {
    if (!installEvent) {
      return;
    }
    if (installEvent.status === "success") {
      const timer = setTimeout(() => navigate(MODULE_SETTINGS_PATH), SUCCESS_REDIRECT_DELAY_MS);
      return () => clearTimeout(timer);
    }
    if (installEvent.status === "error") {
      setInstallError(installEvent.message || "Couldn't install this module. Try again.");
      setIsInstalling(false);
      setPendingModuleKey(null);
    }
  }, [installEvent, navigate]);

  // Timeout: if engine doesn't respond within 60 seconds, show an error
  useEffect(() => {
    if (!pendingModuleKey) {
      return;
    }
    const timer = setTimeout(() => {
      setInstallError("That's taking too long. Check your connection and try again.");
      setIsInstalling(false);
      setPendingModuleKey(null);
    }, 60_000);
    return () => clearTimeout(timer);
  }, [pendingModuleKey]);

  const processZipFile = useCallback(
    async (file: File) => {
      setInstallError(null);
      const archive = readUploadedArchive(new Uint8Array(await file.arrayBuffer()));
      if (!archive.ok) {
        logger.warn("Chosen file is not a usable module zip", { reason: archive.message });
        setInstallError(archive.message);
        return;
      }
      setFiles(archive.files);
    },
    [logger]
  );

  const handleFileUpload = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      if (!file) {
        return;
      }
      // So choosing the same file again, once fixed, still counts as a change.
      event.target.value = "";
      await processZipFile(file);
    },
    [processZipFile]
  );

  const [isDragging, setIsDragging] = useState(false);
  const dragCounter = useState({ current: 0 })[0];

  const handleDragEnter = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current += 1;
      if (e.dataTransfer.types.includes("Files")) {
        setIsDragging(true);
      }
    },
    [dragCounter]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDragLeave = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current -= 1;
      if (dragCounter.current === 0) {
        setIsDragging(false);
      }
    },
    [dragCounter]
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      dragCounter.current = 0;
      setIsDragging(false);

      const file = e.dataTransfer.files[0];
      if (!file) {
        return;
      }

      if (!file.name.endsWith(".zip")) {
        setInstallError("Drop a .zip file.");
        return;
      }

      await processZipFile(file);
    },
    [processZipFile, dragCounter]
  );

  const handleFileChange = useCallback((path: string, content: string) => {
    setFiles((prev) => ({
      ...prev,
      [path]: new TextEncoder().encode(content),
    }));
  }, []);

  const handleInstall = useCallback(async () => {
    if (!instanceId) {
      return;
    }

    setIsInstalling(true);
    setInstallError(null);
    try {
      const archive = buildModuleArchive(files);
      const manifest: Record<string, unknown> = editedManifest ?? {};

      const name = (manifest.name as string) || Object.keys(files)[0]?.split("/")[0] || "Unknown Module";
      const description = (manifest.description as string) || "";
      const version = (manifest.version as string) || "1.0.0";
      const tags: string[] = Array.isArray(manifest.tags) ? (manifest.tags as string[]) : [];

      // Generate deterministic moduleKey: id:version:hash
      // This key is passed to the engine and echoed back in the webhook,
      // then used as the correlationKey for the transient event subscription.
      const moduleId = (manifest.id as string) || toSnakeCase(name);
      const moduleKey = await computeModuleKey(moduleId, version, archive);

      await installArchive({ archive, moduleKey, name, description, version, tags, manifest });

      // Subscribe to transient events for this moduleKey
      setPendingModuleKey(moduleKey);
    } catch (error) {
      logger.error("Failed to install module", { error });
      setInstallError(error instanceof Error ? error.message : "Couldn't install this module. Try again.");
      setIsInstalling(false);
    }
  }, [files, editedManifest, instanceId, installArchive, logger]);

  const handleInstallClick = useCallback(() => {
    if (permissionsNeedingApproval.length > 0 || localEndpointsNeedingApproval.length > 0) {
      setApprovalOpen(true);
      return;
    }
    void handleInstall();
  }, [permissionsNeedingApproval, localEndpointsNeedingApproval, handleInstall]);

  const allChecksPassed = checkResults.length > 0 && checkResults.every((r) => r.status === "pass");
  const selectedBytes = selectedPath ? files[selectedPath] : undefined;
  // A binary file is shown as such rather than opened in the editor, where
  // saving its decoded text back would corrupt it.
  const selectedContent = selectedPath ? (textFiles[selectedPath] ?? null) : null;
  const selectedLanguage = selectedPath ? getLanguageFromPath(selectedPath) : "plaintext";

  if (Object.keys(files).length === 0) {
    return (
      <div className="p-6 lg:p-8">
        <PageHeader title="Upload a module" description="Choose the .zip file for a module you made or downloaded." />

        <Card
          className={cn("mt-8 transition-colors", isDragging && "border-primary border-2 bg-primary/5")}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <CardContent className="pt-12 pb-12">
            <div className="flex flex-col items-center justify-center">
              <Upload className={cn("h-16 w-16 mb-4", isDragging ? "text-primary" : "text-muted-foreground")} />
              <h3 className="text-lg font-semibold mb-2">{isDragging ? "Drop to upload" : "Upload Module Zip"}</h3>
              <p className="text-sm text-muted-foreground mb-6 text-center max-w-md">
                Drag and drop a zip file here, or click the button below to browse.
              </p>
              <label>
                <input type="file" accept=".zip" onChange={handleFileUpload} className="hidden" />
                <Button asChild>
                  <span>
                    <Upload className="h-4 w-4 mr-2" />
                    Choose Zip File
                  </span>
                </Button>
              </label>
              {installError && (
                <p role="alert" className="mt-4 text-sm text-destructive" data-testid="text-upload-error">
                  {installError}
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="border-b bg-background shrink-0">
        <div className="p-6">
          <PageHeader title="Upload a module" />
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {showFiles && (
          <>
            {/* File Explorer */}
            <div className="w-64 border-r bg-muted/30 shrink-0 flex flex-col">
              <div className="p-3 border-b">
                <h3 className="text-sm font-semibold">Files</h3>
              </div>
              <div className="flex-1 overflow-hidden">
                <FileExplorer files={fileTree} selectedPath={selectedPath} onSelect={setSelectedPath} />
              </div>
            </div>

            {/* Editor */}
            <div className="flex-1 flex flex-col overflow-hidden">
              {selectedPath && selectedContent !== null ? (
                <>
                  <div className="border-b px-4 py-2 flex items-center justify-between bg-muted/30">
                    <div className="flex items-center gap-2">
                      <File className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium">{selectedPath}</span>
                    </div>
                  </div>
                  <div className="flex-1">
                    <Editor
                      height="100%"
                      language={selectedLanguage}
                      value={selectedContent}
                      onChange={(value) => value && handleFileChange(selectedPath, value)}
                      theme={mode === "dark" ? "vs-dark" : "vs"}
                      options={{
                        minimap: { enabled: false },
                        fontSize: 14,
                        wordWrap: "on",
                        automaticLayout: true,
                      }}
                    />
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-muted-foreground">
                  <div className="text-center">
                    <File className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>
                      {selectedBytes !== undefined
                        ? `${selectedPath} is a binary file (${selectedBytes.byteLength.toLocaleString()} bytes) and is installed as it is.`
                        : "Select a file to edit"}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        <div
          className={cn(
            "bg-muted/30 flex flex-col overflow-hidden",
            showFiles ? "w-80 border-l shrink-0" : "mx-auto w-full max-w-xl"
          )}
        >
          <div className="flex-1 overflow-hidden p-4">
            {isRunningChecks ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Checking…
              </div>
            ) : (
              <ScrollArea className="h-full">
                <div className="space-y-3">
                  {allChecksPassed ? (
                    <div className="flex items-center gap-2 rounded-md border border-green-500/20 bg-green-500/10 p-3 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-green-500" />
                      <span>Looks good</span>
                    </div>
                  ) : (
                    checkResults
                      .filter((result) => result.status !== "pass")
                      .map((result) => (
                        <div
                          key={result.id}
                          className={cn(
                            "flex items-start gap-2 rounded-md border p-3 text-sm",
                            result.status === "fail" && "bg-red-500/10 border-red-500/20",
                            result.status === "warning" && "bg-yellow-500/10 border-yellow-500/20"
                          )}
                        >
                          {result.status === "fail" && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />}
                          {result.status === "warning" && (
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-yellow-500" />
                          )}
                          <span>This module has a problem: {result.message}</span>
                        </div>
                      ))
                  )}
                  <Button variant="outline" size="sm" onClick={() => setShowFiles((shown) => !shown)}>
                    {showFiles ? "Hide files" : "Edit files"}
                  </Button>
                </div>
              </ScrollArea>
            )}
          </div>

          <div className="p-4 border-t shrink-0 space-y-3">
            {editedManifest !== undefined && <ModulePermissionsSection permissions={declaredPermissions} />}
            {editedManifest !== undefined && <ModuleLocalEndpointsSection endpoints={declaredLocalEndpoints} />}
            {installEvent?.status === "success" ? (
              <div className="p-3 rounded-md border bg-green-500/10 border-green-500/20">
                <div className="flex items-center gap-2 text-sm text-green-500">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Installed. Taking you to it…</span>
                </div>
              </div>
            ) : (
              <>
                <Button
                  className="w-full"
                  onClick={handleInstallClick}
                  disabled={!allChecksPassed || isInstalling || !instanceId}
                >
                  {isInstalling ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Installing…
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4 mr-2" />
                      Upload and Install
                    </>
                  )}
                </Button>
                {!allChecksPassed && !isInstalling && (
                  <p className="text-xs text-muted-foreground mt-2 text-center">
                    This module has a problem and can't be installed.
                  </p>
                )}
                {installError && (
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm text-destructive">
                      <XCircle className="h-4 w-4 shrink-0" />
                      <span>Install failed</span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-xs text-muted-foreground"
                      onClick={() => setShowErrorDetails(true)}
                    >
                      Show details
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <ApproveModulePermissionsDialog
        open={approvalOpen}
        mode={installedRow ? "update" : "install"}
        moduleName={typeof editedManifest?.name === "string" ? editedManifest.name : "This module"}
        permissions={permissionsNeedingApproval}
        localEndpoints={localEndpointsNeedingApproval}
        onApprove={() => {
          setApprovalOpen(false);
          void handleInstall();
        }}
        onCancel={() => setApprovalOpen(false)}
      />

      <Dialog open={showErrorDetails} onOpenChange={setShowErrorDetails}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Install failed</DialogTitle>
          </DialogHeader>
          <p className="text-sm">Couldn't install this module. Try again.</p>
          {installError && <TechnicalDetails text={installError} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
