import type { Piece } from "@/lib/builder/sentence";
import { cn } from "@/lib/utils";

/** The longer the sentence, the smaller it is set, so it and the question under it share one screen. */
const SIZES = [
  { upTo: 75, fontSize: "clamp(1.75rem, 5cqi, 3.5rem)" },
  { upTo: 150, fontSize: "clamp(1.625rem, 3.8cqi, 2.75rem)" },
  { upTo: Number.POSITIVE_INFINITY, fontSize: "clamp(1.375rem, 2.7cqi, 1.875rem)" },
];

interface BigSentenceProps {
  pieces: readonly Piece[];
  /** The setting being asked about, whose words stand out. */
  asked: { nodeId: string; fieldId: string } | null;
  onSetting: (nodeId: string, fieldId: string) => void;
}

/** The whole alert in words. The words of a setting change it when pressed. */
export function BigSentence({ pieces, asked, onSetting }: BigSentenceProps) {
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
          const { nodeId, part } = piece;
          if (nodeId === undefined) {
            throw new Error(`"${piece.text}" is a setting of no stop`);
          }
          const isAsked = asked?.nodeId === nodeId && asked.fieldId === part.fieldId;
          // Inline, unlike a button, so a long value wraps with the words around it.
          return (
            // biome-ignore lint/a11y/useSemanticElements: a button cannot break across lines
            <span
              key={key}
              role="button"
              tabIndex={0}
              onClick={() => onSetting(nodeId, part.fieldId)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSetting(nodeId, part.fieldId);
                }
              }}
              className={cn(
                "cursor-pointer rounded-md box-decoration-clone px-1 text-primary-text transition-colors hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                part.state === "missing" ? "bg-primary/20" : "bg-primary/10",
                isAsked && "bg-primary/25 underline decoration-2 underline-offset-[0.2em]"
              )}
              data-testid={`word-${nodeId}-${part.fieldId}`}
            >
              {piece.text}
            </span>
          );
        })}
      </p>
    </div>
  );
}
