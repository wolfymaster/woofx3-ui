import type { DecidePairingRequest, PendingPairing } from "@woofx3/api/pairing";
import { type FormEvent, useState } from "react";
import { FullAccessWarning, RequestedScopes } from "@/components/api-keys/scope-lists";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDecideSignInRequest, useLookupSignInRequest } from "@/engine/hooks/use-api-keys";
import { actionErrorMessage } from "@/lib/action-error";
import { TRY_AGAIN } from "@/lib/copy";
import { grantsFullAccess } from "@/lib/engine-scopes";
import { useLogger } from "@/lib/logger-context";
import { signInRefusalMessage } from "@/lib/sign-in-refusal";

type Decision = DecidePairingRequest["decision"];

type Step = { kind: "code" } | { kind: "review"; pairing: PendingPairing } | { kind: "decided"; message: string };

// A website becomes a paired client rather than an API key, so the list never shows it.
function decidedMessage(kind: PendingPairing["kind"], decision: Decision): string {
  if (decision === "deny") {
    return "Denied. It gets no access.";
  }
  if (kind === "browser") {
    return "Approved. The website connects by itself in a few seconds.";
  }
  return "Approved. It signs in by itself in a few seconds. Refresh the list to see its key.";
}

/**
 * Approves a sign-in by the code its program shows. The person types the code
 * rather than picking from the waiting sign-ins: a sign-in names itself, so
 * only the code ties it to the program in front of them.
 */
export function ApproveSignInForm() {
  const logger = useLogger();
  const lookup = useLookupSignInRequest();
  const decide = useDecideSignInRequest();
  const [code, setCode] = useState("");
  const [step, setStep] = useState<Step>({ kind: "code" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (cause) {
      logger.error("A sign-in code request failed", { error: actionErrorMessage(cause) });
      setError(TRY_AGAIN);
    } finally {
      setBusy(false);
    }
  }

  function find(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const found = await lookup(code);
      if (!found.ok) {
        setError(signInRefusalMessage(found));
        return;
      }
      if (found.pairing.status === "approved") {
        setError(signInRefusalMessage({ ok: false, code: "already_decided" }));
        return;
      }
      setStep({ kind: "review", pairing: found.pairing });
    });
  }

  function answer({ pairingId, kind }: PendingPairing, decision: Decision) {
    void run(async () => {
      const result = await decide({ pairingId, decision });
      if (result.ok) {
        setCode("");
        setStep({ kind: "decided", message: decidedMessage(kind, decision) });
        return;
      }
      setError(signInRefusalMessage(result));
      // Only a refusal over missing access leaves the sign-in waiting, so it can still be denied.
      if (result.code !== "scope_not_held") {
        setStep({ kind: "code" });
      }
    });
  }

  return (
    <div className="space-y-3 border-t pt-4" data-testid="approve-sign-in">
      <div>
        <h3 className="text-sm font-medium">Approve a sign-in code</h3>
        <p className="text-sm text-muted-foreground">Signing in from another tool? Type the code it shows you.</p>
      </div>

      {step.kind === "review" ? (
        <ReviewSignIn pairing={step.pairing} busy={busy} onDecide={(decision) => answer(step.pairing, decision)} />
      ) : (
        <form className="flex flex-wrap items-end gap-2" onSubmit={find}>
          <div className="space-y-1.5">
            <Label htmlFor="sign-in-code">Code</Label>
            <Input
              id="sign-in-code"
              className="w-40 font-mono uppercase"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="BCDF-2345"
              autoComplete="off"
              spellCheck={false}
              required
              data-testid="input-sign-in-code"
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            disabled={busy || code.trim() === ""}
            data-testid="button-find-sign-in"
          >
            Continue
          </Button>
        </form>
      )}

      {step.kind === "decided" && (
        <output className="block text-sm" data-testid="sign-in-decided">
          {step.message}
        </output>
      )}
      {error !== null && (
        <p role="alert" className="text-sm text-destructive" data-testid="sign-in-error">
          {error}
        </p>
      )}
    </div>
  );
}

interface ReviewSignInProps {
  pairing: PendingPairing;
  busy: boolean;
  onDecide: (decision: Decision) => void;
}

function ReviewSignIn({ pairing, busy, onDecide }: ReviewSignInProps) {
  return (
    <div className="space-y-3 rounded-md border p-3" data-testid="sign-in-review">
      <p className="text-sm break-words">
        <span className="font-medium">“{pairing.description}”</span> wants to use your engine.
      </p>
      {pairing.kind === "device" ? (
        <>
          <RequestedScopes scopes={pairing.scopes} />
          {grantsFullAccess(pairing.scopes) && <FullAccessWarning />}
        </>
      ) : (
        <p className="text-sm break-words">
          It's a website, <span className="font-medium break-all">{pairing.origin}</span>, and it gets full access to
          your engine. You can't take that access back from this page.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        It chose that name itself. Approve it only if you just started this sign-in.
      </p>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => onDecide("approve")}
          data-testid="button-approve-sign-in"
        >
          Approve
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onDecide("deny")}
          data-testid="button-deny-sign-in"
        >
          Deny
        </Button>
      </div>
    </div>
  );
}
