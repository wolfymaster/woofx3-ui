import { useState } from "react";
import type { Findable } from "@/lib/builder/lookups";
import type { Detail } from "@/lib/builder/scope";
import { cn } from "@/lib/utils";

interface DetailChipsProps {
  lead: string;
  details: readonly Detail[];
  /** What can be looked up to answer with, such as someone's points. */
  findables: readonly Findable[];
  /** The one in use now. */
  chosen?: unknown;
  onDetail: (detail: Detail) => void;
  onFind: (findable: Findable) => void;
}

/** What the alert already knows, to answer with. What no module gave a plain name stays behind "More details". */
export function DetailChips({ lead, details, findables, chosen, onDetail, onFind }: DetailChipsProps) {
  const named = details.filter((detail) => detail.named);
  const [showsAll, setShowsAll] = useState(named.length + findables.length === 0);
  const hasMore = named.length < details.length;
  if (details.length + findables.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="detail-chips">
      <span className="text-sm text-muted-foreground">{lead}</span>
      {(showsAll ? details : details.filter((detail) => detail.named || detail.ref === chosen)).map((detail) => (
        <Chip
          key={detail.ref}
          label={detail.label}
          isChosen={detail.ref === chosen}
          onChoose={() => onDetail(detail)}
        />
      ))}
      {findables.map((findable) => (
        <Chip
          key={`${findable.item.row.id} ${findable.path}`}
          label={findable.label}
          onChoose={() => onFind(findable)}
        />
      ))}
      {hasMore && !showsAll && (
        <button
          type="button"
          onClick={() => setShowsAll(true)}
          className="min-h-9 px-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          data-testid="more-details"
        >
          More details
        </button>
      )}
    </div>
  );
}

function Chip({ label, isChosen = false, onChoose }: { label: string; isChosen?: boolean; onChoose: () => void }) {
  return (
    <button
      type="button"
      onClick={onChoose}
      aria-pressed={isChosen}
      className={cn(
        "min-h-9 rounded-full border px-3.5 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isChosen && "border-primary/50 bg-primary/10 text-primary-text"
      )}
      data-testid={`detail-${label}`}
    >
      {label.charAt(0).toUpperCase() + label.slice(1)}
    </button>
  );
}
