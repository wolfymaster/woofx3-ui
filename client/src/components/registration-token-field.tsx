import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface RegistrationTokenFieldProps {
  /** Null while the field is collapsed to its link; a string (possibly empty) once opened. */
  value: string | null;
  onChange: (value: string | null) => void;
}

/**
 * A link that opens into a text box for the registration token of an engine
 * provisioned with one. Most engines have none, so the box stays out of the way.
 */
export function RegistrationTokenField({ value, onChange }: RegistrationTokenFieldProps) {
  const id = useId();
  if (value === null) {
    return (
      <button
        type="button"
        onClick={() => onChange("")}
        className="text-xs text-muted-foreground underline hover:text-foreground"
        data-testid="button-add-registration-token"
      >
        Add Registration Token
      </button>
    );
  }
  return (
    <div className="grid gap-1">
      <Label htmlFor={id}>Registration token</Label>
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        spellCheck={false}
        className="font-mono"
        data-testid="input-registration-token"
      />
    </div>
  );
}
