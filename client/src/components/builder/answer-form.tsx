import type { FormEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";

/** An answer that is typed or put together, and used when the person says so. */
export function AnswerForm({
  problem,
  canUse = true,
  onUse,
  children,
}: {
  /** Why it can't be used as it is. */
  problem?: string | null;
  canUse?: boolean;
  onUse: () => void;
  children: ReactNode;
}) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Some controls hand on only what they accept, so what is on screen can be wrong while the answer is not.
    const isWrong = event.currentTarget.querySelector('[aria-invalid="true"]') !== null;
    if (canUse && !isWrong) {
      onUse();
    }
  };
  return (
    <form onSubmit={submit} className="flex max-w-2xl flex-col items-start gap-3" data-testid="answer-form">
      {children}
      {problem && (
        <p className="text-sm text-destructive" aria-live="polite" data-testid="answer-problem">
          {problem}
        </p>
      )}
      <Button type="submit" size="lg" disabled={!canUse} data-testid="answer-use">
        Use this
      </Button>
    </form>
  );
}
