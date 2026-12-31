import type { Change } from "@/lib/builder/changes";
import type { Session } from "@/lib/builder/session";
import { BuilderIcon } from "./builder-icon";
import { AnswerTiles } from "./pick-question";

interface ChangeListProps {
  changes: readonly Change[];
  onChange: (next: Session) => void;
}

/** Things to do to the alert, as answers. */
export function ChangeTiles({ changes, onChange }: ChangeListProps) {
  return (
    <AnswerTiles
      empty=""
      answers={changes.map(({ next, ...change }) => ({ ...change, onChoose: () => onChange(next) }))}
    />
  );
}

/** The same, kept small beside a question they are not an answer to. */
export function ChangeButtons({ changes, onChange }: ChangeListProps) {
  return (
    <div className="flex flex-wrap gap-2">
      {changes.map(({ id, label, icon, next }) => (
        <button
          key={id}
          type="button"
          onClick={() => onChange(next)}
          className="flex min-h-10 items-center gap-2 rounded-lg border border-dashed px-3.5 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid={`change-${id}`}
        >
          <BuilderIcon name={icon} className="h-4 w-4 text-muted-foreground" />
          {label}
        </button>
      ))}
    </div>
  );
}
