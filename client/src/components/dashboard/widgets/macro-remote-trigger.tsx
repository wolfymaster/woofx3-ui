import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { canTriggerRemotely, macroTriggerEndpoint, macroTriggerUrl } from "@convex/lib/macroTrigger";
import { useAction, useMutation, useQuery } from "convex/react";
import { Check, Copy, Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { AdvancedDisclosure } from "@/components/alerts/advanced-disclosure";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { Macro } from "@/engine/types";
import { fromMacroId } from "@/lib/cloud-ids";
import { convexSiteUrl } from "@/lib/convexSiteUrl";
import { TRY_AGAIN } from "@/lib/copy";
import { extractMacroVariables } from "@/lib/macro-pad";
import { type MacroTriggerTarget, macroTriggerExamples, macroTriggerStatusLabel } from "@/lib/macro-trigger-examples";
import { REMOTE_PRESS_LABEL } from "./macro-pad-remote-triggers";

interface MacroRemoteTriggerProps {
  instanceId: Id<"instances">;
  /** The saved macro. A trigger fires what is stored, not unsaved edits in the form. */
  macro: Macro;
  /** Whether the viewer has the new button editor, where a Send Message button can have a link too. */
  hasNewAlerts: boolean;
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-7 px-2 shrink-0"
      onClick={() => void copy()}
      aria-label={label}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
    </Button>
  );
}

/**
 * The URL, shown once right after it is minted: only a hash is stored, so
 * closing the editor loses it for good and the answer is to rotate.
 */
function RevealedTrigger({
  target,
  variables,
  allowGet,
}: {
  target: MacroTriggerTarget;
  variables: string[];
  allowGet: boolean;
}) {
  const examples = macroTriggerExamples(target, variables, allowGet);
  return (
    <div
      className="space-y-3 rounded-md border border-primary/40 bg-primary/5 p-3"
      data-testid="macro-trigger-revealed"
    >
      <p className="text-xs font-medium">Copy the link now. It won't be shown again.</p>
      <div className="space-y-1">
        <p className="text-[11px] text-muted-foreground">Anyone with this link can press the button.</p>
        <div className="flex items-center gap-2">
          <code className="flex-1 min-w-0 break-all rounded bg-muted px-2 py-1 text-xs">{target.url}</code>
          <CopyButton text={target.url} label="Copy trigger link" />
        </div>
      </div>
      <AdvancedDisclosure testId="macro-trigger-revealed-advanced">
        <div className="space-y-1">
          <p className="text-[11px] text-muted-foreground">
            Token, sent as <code className="font-mono">Authorization: Bearer …</code> to {target.endpoint}
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 min-w-0 break-all rounded bg-muted px-2 py-1 text-xs">{target.token}</code>
            <CopyButton text={target.token} label="Copy trigger token" />
          </div>
        </div>
        {examples.map((example) => (
          <div key={example.id} className="space-y-1">
            <p className="text-[11px] text-muted-foreground">{example.label}</p>
            <div className="flex items-start gap-2">
              <pre className="flex-1 min-w-0 overflow-x-auto whitespace-pre-wrap break-all rounded bg-muted px-2 py-1 text-[11px]">
                {example.text}
              </pre>
              <CopyButton text={example.text} label={`Copy ${example.label} example`} />
            </div>
          </div>
        ))}
      </AdvancedDisclosure>
    </div>
  );
}

/**
 * A macro's remote trigger: a secret link any device can call to press the
 * button. Owners and admins manage it; other members see its status only.
 */
export function MacroRemoteTrigger({ instanceId, macro, hasNewAlerts }: MacroRemoteTriggerProps) {
  const status = useQuery(api.macroTriggers.listForInstance, { instanceId });
  const issueToken = useAction(api.macroTriggers.issueToken);
  const revoke = useMutation(api.macroTriggers.revoke);
  const setAllowGet = useMutation(api.macroTriggers.setAllowGet);
  const reconfirm = useMutation(api.macroTriggers.reconfirm);

  const macroId = fromMacroId(macro.id);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<"rotate" | "revoke" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A token belongs to the macro it was minted for; opening another macro in
  // the same editor must not show it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: macroId is the deliberate reset trigger
  useEffect(() => {
    setRevealedToken(null);
    setConfirming(null);
    setError(null);
  }, [macroId]);

  if (!canTriggerRemotely(macro.type)) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="macro-trigger-unavailable">
        {/* stylegate:ignore ANY-VRB-004 reason="both wordings exist only while the feature flag rolls out" */}
        {hasNewAlerts
          ? "Can't be pressed from a Stream Deck or phone, because the request is sent from your browser."
          : "Can't be pressed from other devices."}
      </p>
    );
  }
  if (status === undefined) {
    return <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />;
  }

  const trigger = status.triggers.find((row) => row.macroId === macroId);
  // A link that exists stays manageable without the flag, or nobody there could turn it off.
  if (trigger === undefined && macro.type === "send-message" && !hasNewAlerts) {
    return (
      <p className="text-xs text-muted-foreground" data-testid="macro-trigger-unavailable">
        Can't be pressed from other devices.
      </p>
    );
  }
  const variables = extractMacroVariables(macro.config);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch {
      setError(TRY_AGAIN);
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  }

  const mint = () =>
    run(async () => {
      const { token } = await issueToken({ instanceId, macroId });
      setRevealedToken(token);
    });

  const turnOff = () =>
    run(async () => {
      await revoke({ instanceId, macroId });
      setRevealedToken(null);
    });

  return (
    <div className="space-y-3" data-testid="macro-remote-trigger">
      <div className="flex items-center justify-between gap-3">
        <div className="space-y-0.5">
          {/* stylegate:ignore ANY-VRB-004 reason="both wordings exist only while the feature flag rolls out" */}
          <Label htmlFor="macro-remote-trigger-switch">{hasNewAlerts ? REMOTE_PRESS_LABEL : "Remote trigger"}</Label>
          <p className="text-xs text-muted-foreground">
            {trigger
              ? macroTriggerStatusLabel(trigger)
              : "A private link that presses this button from a Stream Deck or phone shortcut."}
          </p>
        </div>
        <Switch
          id="macro-remote-trigger-switch"
          checked={trigger !== undefined}
          disabled={!status.canManage || busy}
          onCheckedChange={(checked) => {
            if (checked) {
              void mint();
            } else {
              setConfirming("revoke");
            }
          }}
          data-testid="switch-macro-remote-trigger"
        />
      </div>

      {!status.canManage && <p className="text-xs text-muted-foreground">Only owners and admins can change this.</p>}

      {trigger?.needsConfirmation && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-md border border-amber-500/50 p-2"
          data-testid="macro-trigger-needs-confirmation"
        >
          <p className="flex-1 text-xs">
            This button changed since its link was approved, so the link is paused.{" "}
            {status.canManage ? "Approve it again to turn it back on." : "An owner or admin needs to approve it again."}
          </p>
          {status.canManage && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await reconfirm({ instanceId, macroId });
                })
              }
              data-testid="button-reconfirm-macro-trigger"
            >
              Re-confirm
            </Button>
          )}
        </div>
      )}

      {trigger?.lastFailure &&
        trigger.lastFailedAt !== undefined &&
        trigger.lastFailedAt > (trigger.lastUsedAt ?? 0) && (
          <p className="text-xs text-destructive">The last press didn't work.</p>
        )}

      {confirming && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 p-2">
          <p className="flex-1 text-xs">
            {confirming === "rotate"
              ? "Make a new link? The current one stops working immediately."
              : "Turn off the remote trigger? The link stops working immediately."}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => setConfirming(null)}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => void (confirming === "rotate" ? mint() : turnOff())}
            data-testid="button-confirm-macro-trigger"
          >
            {confirming === "rotate" ? "Make new link" : "Turn off"}
          </Button>
        </div>
      )}

      {trigger && revealedToken && (
        <RevealedTrigger
          target={{
            endpoint: macroTriggerEndpoint(convexSiteUrl()),
            url: macroTriggerUrl(convexSiteUrl(), revealedToken),
            token: revealedToken,
          }}
          variables={variables}
          allowGet={trigger.allowGet}
        />
      )}

      {trigger && status.canManage && (
        <div className="space-y-3">
          {!revealedToken && (
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">Lost the link? Make a new one.</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirming("rotate")}
                data-testid="button-rotate-macro-trigger"
              >
                <RefreshCw className="mr-1.5 h-3 w-3" />
                New link
              </Button>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-0.5">
              <Label htmlFor="macro-trigger-allow-get">Also accept GET</Label>
              <p className="text-xs text-muted-foreground">
                Anyone who opens this link presses the button, even a chat preview. Keep it private.
              </p>
            </div>
            <Switch
              id="macro-trigger-allow-get"
              checked={trigger.allowGet}
              disabled={busy}
              onCheckedChange={(allowGet) =>
                void run(async () => {
                  await setAllowGet({ instanceId, macroId, allowGet });
                })
              }
              data-testid="switch-macro-trigger-allow-get"
            />
          </div>
        </div>
      )}

      {variables.length > 0 && trigger && (
        <AdvancedDisclosure testId="macro-trigger-variables-advanced">
          <p className="text-xs text-muted-foreground">
            Send {variables.map((name) => `"${name}"`).join(", ")} as JSON body fields or query parameters; a request
            missing any of them, or with a line break or other control character in one, is refused.
          </p>
        </AdvancedDisclosure>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
