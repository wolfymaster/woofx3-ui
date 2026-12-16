import { type ReactNode, useEffect, useRef } from "react";

/**
 * Every boot screen sits on the sign-in screens' background (`auth-brand` pins the marketing palette and its glow),
 * not on the person's chosen theme, which only applies once the app is open.
 */
export function BootFrame({ titleId, testId, children }: { titleId: string; testId: string; children: ReactNode }) {
  return (
    <div className="auth-brand dark h-screen w-full overflow-auto flex items-center justify-center text-foreground p-6">
      <main aria-labelledby={titleId} className="w-full max-w-lg space-y-4" data-testid={testId}>
        {children}
      </main>
    </div>
  );
}

/** A ref for the screen's primary action, focused when the screen appears, so Enter takes it. */
export function usePrimaryFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
}
