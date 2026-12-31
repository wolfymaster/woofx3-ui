import { ArrowLeft } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { storyOf, type ThingNames, tell, withOpening } from "@/lib/builder/sentence";
import {
  type Asked,
  askedOf,
  goBack,
  openCategory,
  openingOf,
  openModule,
  pickItem,
  type Session,
} from "@/lib/builder/session";
import { BigSentence } from "./big-sentence";
import { PickQuestion } from "./pick-question";
import { StopLine } from "./stop-line";

interface BuilderViewProps {
  session: Session;
  catalog: BuilderCatalog;
  names: ThingNames;
  onChange: (next: Session) => void;
  onLeave: () => void;
}

/**
 * The alert so far as one plain sentence, the same thing as a line of stops, and one
 * question under them.
 */
export function BuilderView({ session, catalog, names, onChange, onLeave }: BuilderViewProps) {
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
      <div className="flex shrink-0 items-center border-b px-2 py-1.5">
        <Button variant="ghost" onClick={onLeave} data-testid="builder-leave">
          <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
          Alerts
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full w-full max-w-[1160px] flex-col px-4 pb-7 sm:px-8">
          {story && (
            <div className="flex flex-1 flex-col justify-center gap-5 py-6">
              <BigSentence pieces={tell(story)} />
              <StopLine story={story} />
            </div>
          )}
          <Question
            key={`${session.past.length} ${isSearching}`}
            title={isSearching ? "What are you looking for?" : titleOf(asked)}
          >
            {asked.ask === "pick" && (
              <PickQuestion
                asked={asked}
                catalog={catalog}
                isSearching={isSearching}
                onCategory={(category) => onChange(openCategory(session, asked, category))}
                onModule={(module) => onChange(openModule(session, asked, module))}
                onItem={(item) => onChange(pickItem(session, asked, item))}
              />
            )}
          </Question>
          <div className="-mx-4 flex min-h-14 items-center justify-between pt-3">
            <Button variant="ghost" onClick={back} data-testid="builder-back">
              Back
            </Button>
            {asked.ask === "pick" && !isSearching && (
              <Button variant="ghost" onClick={() => setSearchedAt(session.past.length)} data-testid="builder-search">
                Search instead
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function titleOf(asked: Asked): string {
  return asked.ask === "pick" ? asked.title : "That's everything it needs.";
}

/** Mounted again for each question, so a keyboard or screen reader lands on it when it changes. */
function Question({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Something in the question may have taken the focus already, such as a box to type in.
    if (!heading.current?.parentElement?.contains(document.activeElement)) {
      heading.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <section>
      <h2 ref={heading} tabIndex={-1} className="mb-3.5 text-xl font-semibold tracking-tight outline-none">
        {title}
      </h2>
      {children}
    </section>
  );
}
