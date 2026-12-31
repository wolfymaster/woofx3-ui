import type { Category } from "@woofx3/placement";
import { type ReactNode, useState } from "react";
import { Input } from "@/components/ui/input";
import type { BuilderCatalog, BuilderItem, BuilderModule } from "@/lib/builder/catalog";
import { type Asked, searchItems } from "@/lib/builder/session";
import { cn } from "@/lib/utils";
import { BuilderIcon } from "./builder-icon";

/** Past this many answers they are set small, with a box to find one. */
const LARGE_LIMIT = 8;
/** How many share a row on a wide screen: four, unless three fill their rows better. */
const BY_THREES: ReadonlySet<number> = new Set([3, 5, 6]);

/** An app's own icon is not in the catalog, so every app shows the same one. */
const APP_ICON = "puzzle";

interface PickQuestionProps {
  asked: Extract<Asked, { ask: "pick" }>;
  catalog: BuilderCatalog;
  /** Everything is searched instead of stepping through the categories. */
  isSearching: boolean;
  onCategory: (category: Category) => void;
  onModule: (module: BuilderModule) => void;
  onItem: (item: BuilderItem) => void;
}

/** One question whose answers are categories, apps and the things in them. */
export function PickQuestion({ asked, catalog, isSearching, onCategory, onModule, onItem }: PickQuestionProps) {
  const { categories, modules, items } = asked.answers;

  if (isSearching) {
    return <SearchItems asked={asked} catalog={catalog} onItem={onItem} />;
  }
  const answers: ShownAnswer[] = [
    ...items.map((item) => itemAnswer(item, onItem)),
    ...categories.map((category) => ({
      id: `category ${category.id}`,
      label: category.label,
      icon: category.icon,
      onChoose: () => onCategory(category),
    })),
    ...modules.map((module) => ({
      id: `app ${module.id}`,
      label: module.name,
      icon: APP_ICON,
      onChoose: () => onModule(module),
    })),
  ];
  return <AnswerTiles answers={answers} empty="Nothing here yet. Add an app from the Marketplace to get more." />;
}

function itemAnswer(item: BuilderItem, onItem: (item: BuilderItem) => void, note = item.row.description): ShownAnswer {
  return { id: item.row.id, label: item.row.name, note, icon: item.row.icon, onChoose: () => onItem(item) };
}

function SearchItems({ asked, catalog, onItem }: Pick<PickQuestionProps, "asked" | "catalog" | "onItem">) {
  const [text, setText] = useState("");
  const found = searchItems(catalog, asked.target, text);
  return (
    <div className="flex flex-col gap-3">
      <Input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="Try a name, or an app"
        aria-label="Search everything"
        className="h-12 max-w-xl text-base"
        autoFocus
        data-testid="builder-search-text"
      />
      {text.trim() !== "" && (
        <AnswerTiles
          answers={found.map((item) => itemAnswer(item, onItem, item.module.name))}
          empty={`Nothing matches “${text.trim()}”.`}
          canFind={false}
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
}

/** The answers to choose from: large while there are few, small with a find box once there are many. */
export function AnswerTiles({ answers, empty, canFind = true }: AnswerTilesProps) {
  const [text, setText] = useState("");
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
  const shown = answers.filter((answer) => `${answer.label} ${answer.note ?? ""}`.toLowerCase().includes(wanted));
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
