import type { ConfigField } from "@woofx3/api/ui-schema";
import { ArrowLeft } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { stopsOf, storyOf, type ThingNames, tell, withOpening } from "@/lib/builder/sentence";
import {
  type Asked,
  askedOf,
  carryOn,
  goBack,
  openingOf,
  openSetting,
  openStop,
  type Session,
} from "@/lib/builder/session";
import { BigSentence } from "./big-sentence";
import { QuestionBody } from "./question-body";
import { StopLine } from "./stop-line";

interface BuilderViewProps {
  session: Session;
  catalog: BuilderCatalog;
  names: ThingNames;
  /** Settings to ask about at once although they have a default. */
  isWorthAsking?: (field: ConfigField) => boolean;
  onChange: (next: Session) => void;
  /** Opens the alert editor on one setting of a step. */
  onLook: (nodeId: string, fieldId: string) => void;
  onLeave: () => void;
  /** What leaving goes back to. */
  leaveLabel?: string;
  /** The settings of a start that is not picked here, shown when its stop is open. */
  startSettings?: ReactNode;
  /** Saving and turning on, at the end of the top bar. */
  controls?: ReactNode;
  /** What else starts at the same moment, under the alert itself. */
  beside?: ReactNode;
  /** Said above the question. */
  notice?: ReactNode;
}

const NEVER = () => false;

/**
 * The alert so far as one plain sentence, the same thing as a line of stops, and one
 * question under them.
 */
export function BuilderView({
  session,
  catalog,
  names,
  isWorthAsking = NEVER,
  onChange,
  onLook,
  onLeave,
  leaveLabel = "Alerts",
  startSettings,
  controls,
  beside,
  notice,
}: BuilderViewProps) {
  const { tree } = session;
  const asked = useMemo(() => askedOf(session, catalog), [session, catalog]);
  const story = useMemo(() => {
    const told = tree && storyOf(tree, catalog, names);
    const opening = openingOf(asked);
    return opening ? withOpening(told, tree, opening) : told;
  }, [tree, catalog, names, asked]);
  // Which question is being searched, so answering or leaving it ends the search.
  const [searchedAt, setSearchedAt] = useState<number | null>(null);
  const isSearching = asked.ask === "pick" && searchedAt === session.past.length;
  const back = () => {
    if (isSearching) {
      setSearchedAt(null);
      return;
    }
    const before = goBack(session);
    if (before) {
      onChange(before);
      return;
    }
    onLeave();
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="alert-builder">
      <div className="flex min-h-[51px] shrink-0 flex-wrap items-center justify-between gap-2 border-b py-1.5 pl-2 pr-3 sm:pr-4">
        <Button variant="ghost" onClick={onLeave} data-testid="builder-leave">
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          {leaveLabel}
        </Button>
        {controls}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[1160px] flex-col px-4 pb-7 sm:px-8">
          {story && (
            <div className="flex flex-1 flex-col justify-center gap-5 py-6">
              <BigSentence
                pieces={tell(story)}
                asked={askedSetting(asked)}
                onSetting={(nodeId, fieldId) => onChange(openSetting(session, nodeId, fieldId))}
              />
              <StopLine
                story={story}
                current={currentStop(asked)}
                onStop={(nodeId) => onChange(openStop(session, nodeId))}
              />
              {beside}
            </div>
          )}
          {notice}
          {session.cursor.at === "next" && session.cursor.removed && (
            <output className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
              Removed.
              <Button variant="outline" size="sm" onClick={back} data-testid="builder-undo">
                Undo
              </Button>
            </output>
          )}
          <Question
            key={`${session.past.length} ${isSearching}`}
            title={isSearching ? "What are you looking for?" : asked.title}
          >
            <QuestionBody
              session={session}
              asked={asked}
              catalog={catalog}
              names={names}
              stops={story ? stopsOf(story) : []}
              isSearching={isSearching}
              isWorthAsking={isWorthAsking}
              onChange={onChange}
              onLook={onLook}
              startSettings={startSettings}
            />
          </Question>
          <div className="flex min-h-14 items-center justify-between pt-3">
            <Button variant="ghost" className="-ml-4" onClick={back} data-testid="builder-back">
              Back
            </Button>
            {asked.ask === "pick" && !isSearching && (
              <Button
                variant="ghost"
                className="-mr-4"
                onClick={() => setSearchedAt(session.past.length)}
                data-testid="builder-search"
              >
                Search instead
              </Button>
            )}
            {asked.ask === "stop" && !asked.isFinished && (
              <Button onClick={() => onChange(carryOn(session, asked.nodeId))} data-testid="builder-carry-on">
                Done with this
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The stop on the line that the question is about. */
function currentStop(asked: Asked): string | null {
  if (asked.ask !== "pick") {
    return asked.nodeId;
  }
  switch (asked.target.pick) {
    case "trigger":
      return null;
    case "action":
      return asked.target.replaces ?? null;
    case "wait":
      return asked.target.nodeId;
  }
}

/** The words of the sentence that the question is about. */
function askedSetting(asked: Asked): { nodeId: string; fieldId: string } | null {
  switch (asked.ask) {
    case "setting":
      return { nodeId: asked.nodeId, fieldId: asked.setting.field.id };
    case "subject":
    case "compare":
      return { nodeId: asked.nodeId, fieldId: String(asked.index) };
    default:
      return null;
  }
}

/** Mounted again for each question, so a keyboard or screen reader lands on it when it changes. */
function Question({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Something in the question may have taken the focus already, such as a box to type in.
    if (!heading.current?.parentElement?.contains(document.activeElement)) {
      heading.current?.focus({ preventScroll: true });
    }
    // A long alert leaves the question below the edge of the screen.
    heading.current?.parentElement?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <section className="scroll-mb-24">
      <h2 ref={heading} tabIndex={-1} className="mb-3.5 text-xl font-semibold tracking-tight outline-none">
        {title}
      </h2>
      {children}
    </section>
  );
}
