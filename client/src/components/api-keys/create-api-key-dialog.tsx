import {
  API_KEY_NAME_MAX_LENGTH,
  type CreateApiKeyRequest,
  type CreatedApiKey,
  type EngineScope,
} from "@woofx3/api/api-keys";
import { Check, Copy, Key } from "lucide-react";
import { type FormEvent, useState } from "react";
import { FullAccessWarning } from "@/components/api-keys/scope-lists";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { actionErrorMessage } from "@/lib/action-error";
import { TRY_AGAIN } from "@/lib/copy";
import { DEFAULT_SCOPES, grantsFullAccess, SCOPE_AREAS, type ScopeCopy } from "@/lib/engine-scopes";
import { useLogger } from "@/lib/logger-context";

interface CreateApiKeyDialogProps {
  onCreate: (request: CreateApiKeyRequest) => Promise<CreatedApiKey>;
}

/** Closing the dialog unmounts its body, which is the only thing that ever holds the new key. */
export function CreateApiKeyDialog({ onCreate }: CreateApiKeyDialogProps) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  // Closing while the engine makes the key would leave one behind that nobody saw.
  function changeOpen(next: boolean) {
    if (!creating) {
      setOpen(next);
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" data-testid="button-create-api-key">
          <Key className="h-4 w-4 mr-2" />
          Create API key
        </Button>
      </DialogTrigger>
      {/* A stray click outside must not lose a key that is shown only once. */}
      <DialogContent
        className="max-h-[90vh] overflow-y-auto"
        onInteractOutside={(event) => event.preventDefault()}
        data-testid="dialog-create-api-key"
      >
        <CreateApiKeyBody
          onCreate={onCreate}
          creating={creating}
          onCreatingChange={setCreating}
          onDone={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}

interface CreateApiKeyBodyProps extends CreateApiKeyDialogProps {
  creating: boolean;
  onCreatingChange: (creating: boolean) => void;
  onDone: () => void;
}

function CreateApiKeyBody({ onCreate, creating, onCreatingChange, onDone }: CreateApiKeyBodyProps) {
  const logger = useLogger();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ReadonlySet<EngineScope>>(new Set(DEFAULT_SCOPES));
  const [created, setCreated] = useState<CreatedApiKey | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (created !== null) {
    return <NewKey created={created} onDone={onDone} />;
  }

  const trimmedName = name.trim();

  function setScope(scope: EngineScope, granted: boolean) {
    const next = new Set(scopes);
    if (granted) {
      next.add(scope);
    } else {
      next.delete(scope);
    }
    setScopes(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    onCreatingChange(true);
    setError(null);
    try {
      setCreated(await onCreate({ name: trimmedName, scopes: [...scopes] }));
    } catch (cause) {
      logger.error("Could not create an API key", { error: actionErrorMessage(cause) });
      setError(TRY_AGAIN);
    } finally {
      onCreatingChange(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={(event) => void submit(event)} data-testid="form-create-api-key">
      <DialogHeader>
        <DialogTitle>Create an API key</DialogTitle>
        <DialogDescription>
          A key lets another tool use your engine. Give it only the access it needs.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-1.5">
        <Label htmlFor="api-key-name">Name</Label>
        <Input
          id="api-key-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={API_KEY_NAME_MAX_LENGTH}
          placeholder="Stream Deck"
          autoComplete="off"
          required
          data-testid="input-api-key-name"
        />
        <p className="text-xs text-muted-foreground">So you can tell your keys apart later.</p>
      </div>

      {SCOPE_AREAS.map(({ area, scopes: options }) => (
        <fieldset key={area} className="space-y-2">
          <legend className="mb-2 text-sm font-medium">{area}</legend>
          {options.map(({ scope, copy }) => (
            <ScopeOption
              key={scope}
              scope={scope}
              copy={copy}
              checked={scopes.has(scope)}
              onCheckedChange={(granted) => setScope(scope, granted)}
            />
          ))}
        </fieldset>
      ))}

      {grantsFullAccess([...scopes]) && <FullAccessWarning />}
      {scopes.size === 0 && <p className="text-sm text-muted-foreground">Pick at least one thing the key can do.</p>}
      {error !== null && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button
          type="submit"
          disabled={creating || trimmedName === "" || scopes.size === 0}
          data-testid="button-submit-api-key"
        >
          {creating ? "Creating…" : "Create key"}
        </Button>
      </DialogFooter>
    </form>
  );
}

const ACCESS_BADGES: Record<ScopeCopy["access"], { label: string; variant: "outline" | "destructive" } | null> = {
  view: null,
  change: { label: "Makes changes", variant: "outline" },
  full: { label: "Full access", variant: "destructive" },
};

interface ScopeOptionProps {
  scope: EngineScope;
  copy: ScopeCopy;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

function ScopeOption({ scope, copy, checked, onCheckedChange }: ScopeOptionProps) {
  const id = `api-key-scope-${scope}`;
  const badge = ACCESS_BADGES[copy.access];
  return (
    <div className="flex items-start gap-2">
      <Checkbox
        id={id}
        className="mt-0.5"
        checked={checked}
        onCheckedChange={(next) => onCheckedChange(next === true)}
        data-testid={id}
      />
      <Label htmlFor={id} className="font-normal leading-snug">
        <span className="first-letter:uppercase inline-block">{copy.allows}</span>{" "}
        {badge !== null && (
          <Badge variant={badge.variant} className="font-normal">
            {badge.label}
          </Badge>
        )}
        <code className="block text-xs text-muted-foreground">{scope}</code>
      </Label>
    </div>
  );
}

const COPY_LABELS = { idle: "Copy", copied: "Copied", failed: "Couldn't copy" } as const;

function NewKey({ created, onDone }: { created: CreatedApiKey; onDone: () => void }) {
  const [copyState, setCopyState] = useState<keyof typeof COPY_LABELS>("idle");

  function copy() {
    navigator.clipboard.writeText(created.apiKey).then(
      () => setCopyState("copied"),
      () => setCopyState("failed")
    );
  }

  return (
    <div className="space-y-4" data-testid="api-key-revealed">
      <DialogHeader>
        <DialogTitle>Your new key</DialogTitle>
        <DialogDescription>Copy it now. It won't be shown again.</DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5">
        <p className="text-sm font-medium break-words">{created.name}</p>
        <div className="flex items-start gap-2">
          <code className="flex-1 min-w-0 break-all rounded bg-muted px-2 py-1.5 text-xs">{created.apiKey}</code>
          <Button type="button" size="sm" variant="outline" onClick={copy} data-testid="button-copy-api-key">
            {copyState === "copied" ? <Check className="h-3 w-3 mr-1" /> : <Copy className="h-3 w-3 mr-1" />}
            {COPY_LABELS[copyState]}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Anyone with this key can use your engine. Keep it private.</p>
      </div>
      <DialogFooter>
        <Button type="button" onClick={onDone} data-testid="button-api-key-done">
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}
