import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction, useMutation } from "convex/react";
import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { RegistrationTokenField } from "@/components/registration-token-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { actionErrorMessage } from "@/lib/action-error";
import { useOrganization } from "./organization-context";

interface EngineConnectionCardProps {
  instanceId: Id<"instances">;
  /** Null until the engine record has loaded. */
  instance: { url: string; engineRegistered: boolean } | null | undefined;
}

/** The address of a self-hosted engine, and the handshake that connects it. A hosted engine has neither to set. */
export function EngineConnectionCard({ instanceId, instance }: EngineConnectionCardProps) {
  const { organization } = useOrganization();
  const updateInstance = useMutation(api.instances.update);
  const registerInstance = useAction(api.registration.registerInstance);
  const canChangeUrl = organization.can.changeEngineUrl;
  const savedUrl = instance?.url.trim() ?? "";
  const [urlDraft, setUrlDraft] = useState(savedUrl);
  const [registrationToken, setRegistrationToken] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setUrlDraft(savedUrl);
  }, [savedUrl]);

  if (!instance) {
    return null;
  }

  const draft = urlDraft.trim();
  const urlChanged = canChangeUrl && draft !== savedUrl;

  async function saveUrl(): Promise<boolean> {
    setError(null);
    setSaving(true);
    try {
      await updateInstance({ instanceId, url: draft });
      return true;
    } catch (e) {
      setError(actionErrorMessage(e));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function connect() {
    if (urlChanged && !(await saveUrl())) {
      return;
    }
    setError(null);
    setConnecting(true);
    try {
      const token = registrationToken?.trim();
      const result = await registerInstance({ instanceId, ...(token ? { registrationToken: token } : {}) });
      if (!result.ok) {
        setError(
          token
            ? "Couldn't connect. Check the address and registration token and try again."
            : "Couldn't connect. Check the address and try again."
        );
      }
    } catch (e) {
      setError(actionErrorMessage(e));
    } finally {
      setConnecting(false);
    }
  }

  return (
    <Card data-testid="card-engine-connection">
      <CardHeader>
        <CardTitle>Connection</CardTitle>
        <CardDescription>Where this woofx3 runs.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2">
          <Label htmlFor="engine-connection-url">Server address</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="engine-connection-url"
              placeholder="https://api.example.com"
              value={urlDraft}
              onChange={(event) => setUrlDraft(event.target.value)}
              readOnly={!canChangeUrl}
              className="flex-1 min-w-[200px]"
              data-testid="input-engine-connection-url"
            />
            {canChangeUrl ? (
              <Button
                type="button"
                variant="secondary"
                disabled={saving || connecting || !draft || !urlChanged}
                onClick={saveUrl}
                data-testid="button-save-engine-connection-url"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save address"}
              </Button>
            ) : null}
          </div>
        </div>
        {instance.engineRegistered ? (
          <p className="text-sm text-muted-foreground" data-testid="text-engine-connection-status">
            Connected.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground" data-testid="text-engine-connection-status">
              Not connected yet.
            </p>
            <RegistrationTokenField value={registrationToken} onChange={setRegistrationToken} />
            <Button
              type="button"
              variant="secondary"
              disabled={saving || connecting || !draft}
              onClick={connect}
              data-testid="button-connect-engine"
            >
              {connecting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Connect
            </Button>
          </div>
        )}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
