import type { Category } from "@woofx3/placement";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BuilderCatalog, BuilderItem, BuilderModule } from "@/lib/builder/catalog";
import { itemsBehind, type Picking, searchItems } from "@/lib/builder/session";
import { cn } from "@/lib/utils";
import { BuilderIcon } from "./builder-icon";

/** Past this many answers they are set small, with a box to find one. */
const LARGE_LIMIT = 8;
/** How many share a row on a wide screen: four, unless three fill their rows better. */
const BY_THREES: ReadonlySet<number> = new Set([3, 5, 6]);

/** An app's own icon is not in the catalog, so every app shows the same one. */
const APP_ICON = "puzzle";

interface PickQuestionProps {
  asked: Picking;
  catalog: BuilderCatalog;
  /** Everything is searched instead of stepping through the categories. */
  isSearching: boolean;
  onCategory: (category: Category) => void;
  onModule: (module: BuilderModule) => void;
  onItem: (item: BuilderItem) => void;
}

/** One question whose answers are categories, apps and the things in them. */
export function PickQuestion({ asked, catalog, isSearching, onCategory, onModule, onItem }: PickQuestionProps) {
  const { categories, modules, sections } = asked.answers;

  if (isSearching) {
    return <SearchItems asked={asked} catalog={catalog} onItem={onItem} />;
  }
  if (sections.length > 1) {
    return (
      <div className="flex flex-col gap-5">
        {sections.map(({ group, items }) => (
          <section key={group?.id} aria-label={group?.label} data-testid="answer-group">
            <h3 className="mb-2 text-sm font-medium text-muted-foreground">{group?.label}</h3>
            <AnswerTiles answers={items.map((item) => itemAnswer(item, onItem))} empty="" />
          </section>
        ))}
      </div>
    );
  }
  const answers: ShownAnswer[] = [
    ...sections.flatMap(({ items }) => items).map((item) => itemAnswer(item, onItem)),
    ...categories.map((category) => ({
      id: `category ${category.id}`,
      label: category.label,
      icon: category.icon,
      note: namesOf(whatIsIn(itemsBehind(asked, category, catalog), category)),
      onChoose: () => onCategory(category),
    })),
    ...modules.map((module) => ({
      id: `app ${module.id}`,
      label: module.name,
      icon: APP_ICON,
      onChoose: () => onModule(module),
    })),
  ];
  return (
    <AnswerTiles answers={answers} empty="Nothing here yet. Add an app from the Marketplace to get more." isShortened />
  );
}

/** What to name on a category: the apps or the groups in it, or its entries when it has only one group. */
function whatIsIn(items: readonly BuilderItem[], { byModule, parent }: Category): string[] {
  const about = [...new Set(items.map(({ module, group }) => (byModule ? module.name : group.label)))];
  return parent === null && (byModule || about.length > 1) ? about : items.map(({ row }) => row.name);
}

/** How many of what is in a category are named on it. */
const NAMED_LIMIT = 2;

function namesOf(names: readonly string[]): string {
  const more = names.length - NAMED_LIMIT;
  const named = names.slice(0, NAMED_LIMIT).join(", ");
  return more > 0 ? `${named} and ${more} more` : named;
}

function itemAnswer(item: BuilderItem, onItem: (item: BuilderItem) => void, note = item.row.description): ShownAnswer {
  return { id: item.row.id, label: item.row.name, note, icon: item.row.icon, onChoose: () => onItem(item) };
}

function SearchItems({ asked, catalog, onItem }: Pick<PickQuestionProps, "asked" | "catalog" | "onItem">) {
  const [text, setText] = useState("");
  const { app } = asked;
  const found = searchItems(catalog, asked, text);
  const whereIs = ({ module, group, builtIn }: BuilderItem) =>
    app || builtIn ? group.label : `${module.name}, ${group.label}`;
  return (
    <div className="flex flex-col gap-3">
      <Input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={app ? `Search ${app.name}` : "Try a name, or an app"}
        aria-label={app ? `Search ${app.name}` : "Search everything"}
        className="h-12 max-w-xl text-base"
        autoFocus
        data-testid="builder-search-text"
      />
      {text.trim() !== "" && (
        <AnswerTiles
          answers={found.map((item) => itemAnswer(item, onItem, whereIs(item)))}
          empty={`Nothing matches “${text.trim()}”.`}
          canFind={false}
          isShortened
        />
      )}
    </div>
  );
}

export interface ShownAnswer {
  id: string;
  label: string;
  note?: string;
  icon?: string;
  isChosen?: boolean;
  onChoose: () => void;
}

interface AnswerTilesProps {
  answers: readonly ShownAnswer[];
  empty: string;
  canFind?: boolean;
  /** Too many are cut to the first few until the rest is asked for. */
  isShortened?: boolean;
}

/** The answers to choose from: large while there are few, small with a find box once there are many. */
export function AnswerTiles({ answers, empty, canFind = true, isShortened = false }: AnswerTilesProps) {
  const [text, setText] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  if (answers.length === 0) {
    return <p className="text-muted-foreground">{empty}</p>;
  }
  const isLarge = answers.length <= LARGE_LIMIT;
  if (isLarge) {
    return (
      <ul
        className={cn(
          "grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2",
          BY_THREES.has(answers.length) ? "lg:grid-cols-3" : "lg:grid-cols-4"
        )}
      >
        {answers.map((answer) => (
          <Tile
            key={answer.id}
            answer={answer}
            className={cn(
              "min-h-14 items-center p-3",
              answer.icon &&
                "min-[420px]:min-h-24 min-[420px]:flex-col min-[420px]:items-start min-[420px]:justify-between min-[420px]:p-3.5"
            )}
          >
            {answer.icon && (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary-text">
                <BuilderIcon name={answer.icon} className="h-4 w-4" />
              </span>
            )}
          </Tile>
        ))}
      </ul>
    );
  }
  const wanted = text.trim().toLowerCase();
  const matching = answers.filter((answer) => `${answer.label} ${answer.note ?? ""}`.toLowerCase().includes(wanted));
  const shown = isShortened && !isOpen ? matching.slice(0, LARGE_LIMIT) : matching;
  return (
    <div className="flex flex-col gap-3">
      {canFind && (
        <Input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Find"
          aria-label="Find an answer"
          className="max-w-sm"
          data-testid="builder-find"
        />
      )}
      {shown.length === 0 ? (
        <p className="text-muted-foreground">Nothing matches “{text.trim()}”.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-4">
          {shown.map((answer) => (
            <Tile key={answer.id} answer={answer} className="min-h-12 items-center px-3.5 py-2">
              {answer.icon && <BuilderIcon name={answer.icon} className="h-4 w-4 shrink-0 text-muted-foreground" />}
            </Tile>
          ))}
        </ul>
      )}
      {shown.length < matching.length && (
        <Button variant="outline" className="self-start" onClick={() => setIsOpen(true)} data-testid="answers-show-all">
          Show all {matching.length}
        </Button>
      )}
    </div>
  );
}

function Tile({ answer, className, children }: { answer: ShownAnswer; className: string; children: ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={answer.onChoose}
        aria-pressed={answer.isChosen}
        className={cn(
          "flex h-full w-full gap-3 rounded-xl border bg-card text-left transition-colors hover:border-foreground/25 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          answer.isChosen && "border-primary/50 bg-primary/10 text-primary-text",
          className
        )}
        data-testid={`answer-${answer.id}`}
      >
        {children}
        <span className="min-w-0">
          <span className="block font-medium leading-snug">{answer.label}</span>
          {answer.note && (
            <span className="mt-0.5 line-clamp-2 block text-[13px] leading-snug text-muted-foreground">
              {answer.note}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
