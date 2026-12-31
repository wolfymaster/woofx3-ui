import type { Piece } from "@/lib/builder/sentence";
import { cn } from "@/lib/utils";

/** The longer the sentence, the smaller it is set, so it and the question under it share one screen. */
const SIZES = [
  { upTo: 75, fontSize: "clamp(1.75rem, 5cqi, 3.5rem)" },
  { upTo: 150, fontSize: "clamp(1.625rem, 3.8cqi, 2.75rem)" },
  { upTo: Number.POSITIVE_INFINITY, fontSize: "clamp(1.375rem, 2.7cqi, 1.875rem)" },
];

export function BigSentence({ pieces }: { pieces: readonly Piece[] }) {
  const length = pieces.reduce((sum, piece) => sum + piece.text.length, 0);
  const size = SIZES.find(({ upTo }) => length <= upTo) ?? SIZES[SIZES.length - 1];
  return (
    <div className="[container-type:inline-size]">
      <p
        className="text-pretty font-semibold leading-[1.3] tracking-[-0.03em] [overflow-wrap:anywhere]"
        style={{ fontSize: size.fontSize }}
        data-testid="builder-sentence"
      >
        {pieces.map((piece, index) => {
          const key = `${index}-${piece.nodeId ?? ""}`;
          if (!piece.part) {
            return (
              <span key={key} className={cn(piece.nodeId === "" && "text-muted-foreground")}>
                {piece.text}
              </span>
            );
          }
          return (
            <span
              key={key}
              className={cn(
                "rounded-md box-decoration-clone px-1",
                piece.part.state === "missing" ? "bg-primary/20" : "bg-primary/10",
                "text-primary-text"
              )}
            >
              {piece.text}
            </span>
          );
        })}
      </p>
    </div>
  );
}
