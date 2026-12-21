import { MAX_MAX_FILE_SIZE_MB, MIN_MAX_FILE_SIZE_MB, maxFileSizeProblem } from "@shared/storage-limits";
import { ChevronRight, Save } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEngineScope } from "@/engine/context";
import { useSetStorageConfigRequest, useStorageConfigRequest } from "@/engine/hooks/use-engine-config";
import { useEngineInfoRequest, useSetOverlayPublicUrlRequest } from "@/engine/hooks/use-engine-status";
import { useToast } from "@/hooks/use-toast";
import { useStorageAccess } from "@/lib/admin-access";
import { ADMIN_ONLY, TRY_AGAIN } from "@/lib/copy";
import { useLogger } from "@/lib/logger-context";

interface StorageConfig {
  provider: "file" | "s3";
  destination?: string;
  bucket?: string;
  prefix?: string;
  region?: string;
  endpoint?: string;
  accessKey?: string;
  secretKey?: string;
  forcePathStyle?: boolean;
  maxFileSize?: number;
  allowedExtensions?: string[];
}

function isValidBaseUrl(value: string): boolean {
  if (!value) {
    return true;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function StorageSettings() {
  const { instanceId } = useEngineScope();
  const getConfig = useStorageConfigRequest();
  const setConfig = useSetStorageConfigRequest();
  const getEngineInfo = useEngineInfoRequest();
  const setOverlayPublicUrl = useSetOverlayPublicUrlRequest();
  const { toast } = useToast();
  const logger = useLogger();
  const { canEdit, loaded: accessLoaded, managed: isManaged } = useStorageAccess();

  const [config, setConfigState] = useState<StorageConfig>({
    provider: "file",
    maxFileSize: 100,
    allowedExtensions: ["png", "jpg", "jpeg", "gif", "webp", "mp4", "webm"],
  });
  // Public base URL the api's overlay gateway is reachable at — covers both
  // overlay access (what mintOverlayToken/rotateOverlayToken/listOverlayTokens
  // compose the browser-source and scene-preview URLs from) and asset
  // resolution (widgets, module assets, uploads all proxy through the same
  // /overlay/ surface). A separate engine RPC from getStorageConfig/
  // setStorageConfig, not part of the engine's StorageConfig — that's purely
  // about which backend barkloader writes bytes to, not public reachability.
  const [overlayPublicUrl, setOverlayPublicUrlState] = useState("");
  const [overlayUrlError, setOverlayUrlError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const loadConfig = useCallback(async () => {
    if (!instanceId) {
      return;
    }
    setIsLoading(true);
    try {
      const [result, engineInfo] = await Promise.all([getConfig(), getEngineInfo()]);
      if (result) {
        setConfigState(result as unknown as StorageConfig);
      }
      setOverlayPublicUrlState(engineInfo?.overlayPublicUrl ?? "");
    } catch {
    } finally {
      setIsLoading(false);
    }
  }, [instanceId, getConfig, getEngineInfo]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const maxFileSizeError = maxFileSizeProblem(config.maxFileSize);

  const handleSave = async () => {
    if (!instanceId || !canEdit || maxFileSizeError !== null) {
      return;
    }
    setOverlayUrlError(null);
    const trimmedOverlayUrl = overlayPublicUrl.trim();
    if (!isValidBaseUrl(trimmedOverlayUrl)) {
      setOverlayUrlError("Enter a valid http:// or https:// URL, or leave blank.");
      return;
    }
    setIsSaving(true);
    try {
      await Promise.all([
        setConfig(config as unknown as Record<string, unknown>),
        setOverlayPublicUrl(trimmedOverlayUrl),
      ]);
      setOverlayPublicUrlState(trimmedOverlayUrl);
      toast({ title: "Settings saved" });
    } catch (err) {
      logger.error("Could not save storage settings", { error: err });
      toast({ variant: "destructive", title: TRY_AGAIN });
    } finally {
      setIsSaving(false);
    }
  };

  const updateConfig = (updates: Partial<StorageConfig>) => {
    setConfigState((prev) => ({ ...prev, ...updates }));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted-foreground">Loading storage config...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {accessLoaded && !canEdit && (
        <p
          className="rounded-md border px-4 py-3 text-sm text-muted-foreground"
          data-testid="storage-settings-read-only"
        >
          {ADMIN_ONLY}
        </p>
      )}
      <fieldset disabled={!canEdit} className="m-0 space-y-6 border-0 p-0">
        <Card className="p-6">
          <h2 className="text-lg font-medium mb-4">File Settings</h2>
          <div className="space-y-4">
            <div>
              <Label htmlFor="max-file-size">Largest upload (MB)</Label>
              <Input
                id="max-file-size"
                type="number"
                min={MIN_MAX_FILE_SIZE_MB}
                max={MAX_MAX_FILE_SIZE_MB}
                value={Number.isNaN(config.maxFileSize) ? "" : (config.maxFileSize ?? "")}
                onChange={(e) => updateConfig({ maxFileSize: parseInt(e.target.value, 10) })}
                aria-invalid={maxFileSizeError !== null}
              />
              {maxFileSizeError !== null && (
                <p className="mt-1 text-xs text-destructive" data-testid="text-max-file-size-problem">
                  {maxFileSizeError}
                </p>
              )}
            </div>
          </div>
        </Card>

        {!isManaged && (
          <Collapsible>
            <CollapsibleTrigger
              className="group inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
              data-testid="button-storage-advanced"
            >
              <ChevronRight
                className="h-4 w-4 transition-transform group-data-[state=open]:rotate-90"
                aria-hidden="true"
              />
              Advanced
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-6 pt-4">
              <Card className="p-6">
                <h2 className="text-lg font-medium mb-4">Storage Provider</h2>
                <div className="space-y-4">
                  <div>
                    <Label>Provider</Label>
                    <div className="flex gap-2 mt-2">
                      {(["file", "s3"] as const).map((provider) => (
                        <Button
                          key={provider}
                          variant={config.provider === provider ? "default" : "outline"}
                          onClick={() => updateConfig({ provider })}
                        >
                          {provider.toUpperCase()}
                        </Button>
                      ))}
                    </div>
                  </div>

                  {config.provider === "file" && (
                    <div>
                      <Label htmlFor="destination">Destination Path</Label>
                      <Input
                        id="destination"
                        value={config.destination || ""}
                        onChange={(e) => updateConfig({ destination: e.target.value })}
                        placeholder="/path/to/storage"
                      />
                    </div>
                  )}

                  {config.provider === "s3" && (
                    <div className="space-y-4">
                      <div>
                        <Label htmlFor="bucket">Bucket Name</Label>
                        <Input
                          id="bucket"
                          value={config.bucket || ""}
                          onChange={(e) => updateConfig({ bucket: e.target.value })}
                          placeholder="my-bucket"
                        />
                      </div>
                      <div>
                        <Label htmlFor="region">Region</Label>
                        <Input
                          id="region"
                          value={config.region || ""}
                          onChange={(e) => updateConfig({ region: e.target.value })}
                          placeholder="us-east-1"
                        />
                      </div>
                      <div>
                        <Label htmlFor="endpoint">Endpoint URL</Label>
                        <Input
                          id="endpoint"
                          value={config.endpoint || ""}
                          onChange={(e) => updateConfig({ endpoint: e.target.value })}
                          placeholder="https://s3.amazonaws.com"
                        />
                      </div>
                      <div>
                        <Label htmlFor="access-key">Access Key ID</Label>
                        <Input
                          id="access-key"
                          type="password"
                          value={config.accessKey || ""}
                          onChange={(e) => updateConfig({ accessKey: e.target.value })}
                          placeholder="AKIA..."
                        />
                      </div>
                      <div>
                        <Label htmlFor="secret-key">Secret Access Key</Label>
                        <Input
                          id="secret-key"
                          type="password"
                          value={config.secretKey || ""}
                          onChange={(e) => updateConfig({ secretKey: e.target.value })}
                          placeholder="..."
                        />
                      </div>
                    </div>
                  )}
                </div>
              </Card>

              <Card className="p-6">
                <h2 className="text-lg font-medium mb-4">Scene server address</h2>
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="overlay-public-url">Address</Label>
                    <Input
                      id="overlay-public-url"
                      value={overlayPublicUrl}
                      onChange={(e) => setOverlayPublicUrlState(e.target.value)}
                      placeholder="https://scenes.example.com"
                      data-testid="input-overlay-public-url"
                    />
                    {overlayUrlError && <p className="mt-1 text-xs text-destructive">{overlayUrlError}</p>}
                    <p className="mt-1 text-xs text-muted-foreground">
                      Public address of your scene server. Leave blank unless you host it yourself.
                    </p>
                  </div>
                </div>
              </Card>
            </CollapsibleContent>
          </Collapsible>
        )}
      </fieldset>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={isSaving || !canEdit || maxFileSizeError !== null}>
          <Save className="h-4 w-4 mr-2" />
          {isSaving ? "Saving..." : "Save"}
        </Button>
      </div>
    </div>
  );
}
