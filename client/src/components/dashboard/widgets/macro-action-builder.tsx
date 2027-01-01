import type { ConfigField } from "@woofx3/api/ui-schema";
import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { AlertLookEditor } from "@/components/builder/alert-look-editor";
import { useLoadedNames } from "@/components/builder/loaded-names";
import { PickQuestion } from "@/components/builder/pick-question";
import { QuestionBody } from "@/components/builder/question-body";
import { StopPanel } from "@/components/builder/stop-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useAlertWidgetNames } from "@/engine/hooks/use-scenes";
import { useBuilderCatalog } from "@/hooks/use-builder-catalog";
import { useThingNames } from "@/hooks/use-thing-names";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { stopsOf, storyOf } from "@/lib/builder/sentence";
import {
  askedOf,
  goBack,
  openModule,
  openReplacement,
  openSetting,
  openShelf,
  pickItem,
  type Session,
  startFixed,
} from "@/lib/builder/session";
import { stopSettings } from "@/lib/builder/stop-settings";
import { type MacroActionStep, macroStepFromNode, macroStepNode } from "@/lib/macro-pad";
import { resolveCatalogAction } from "@/lib/workflow-node-label";
import type { WorkflowTree } from "@/lib/workflow-tree";

interface MacroActionBuilderProps {
  value: MacroActionStep | null;
  onChange: (step: MacroActionStep) => void;
  /** How the chosen action reads, which the button's label follows. */
  sentence: string;
}

/** The questions so far, and the action they stand for. */
interface Held {
  session: Session;
  step: MacroActionStep | null;
}

/** A press says nothing a setting could use, so it has an event no installed trigger covers, named for the sentence it starts. */
function pressed(step: MacroActionStep | null): WorkflowTree {
  return {
    trigger: { type: "trigger", id: "trigger", event: "a press", conditions: [] },
    steps: step === null ? [] : [macroStepNode(step)],
  };
}

function held(step: MacroActionStep | null): Held {
  return { session: startFixed(pressed(step), "next"), step };
}

/** A button's one action, chosen and set up with the alert builder's own questions. */
export function MacroActionBuilder(props: MacroActionBuilderProps) {
  const catalog = useBuilderCatalog();
  return catalog === null ? (
    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading" />
  ) : (
    <ActionQuestions {...props} catalog={catalog} />
  );
}

function ActionQuestions({
  value,
  onChange,
  sentence,
  catalog,
}: MacroActionBuilderProps & { catalog: BuilderCatalog }) {
  const hasAlertBoxes = (useAlertWidgetNames()?.length ?? 0) > 1;
  const [current, setCurrent] = useState(() => held(value));
  const [isSearching, setIsSearching] = useState(false);
  const [look, setLook] = useState<{ nodeId: string; fieldId: string } | null>(null);

  const { session } = current;
  const tree = session.tree ?? pressed(current.step);
  const trees = useMemo(() => [tree], [tree]);
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames(loadedFor(tree));

  // The editor fills its form in after it opens, so the button it was opened for can arrive later.
  if (value !== current.step) {
    setCurrent(held(value));
    return null;
  }

  const change = (next: Session) => {
    setIsSearching(false);
    const action = next.tree?.steps.find((step) => step.type === "action");
    const step = next.tree === tree || action === undefined ? current.step : macroStepFromNode(action);
    setCurrent({ session: next, step });
    if (step !== null && step !== current.step) {
      onChange(step);
    }
  };
  const asked = askedOf(session, catalog);
  const before = goBack(session);
  const action = tree.steps.find((step) => step.type === "action");
  const swap = action && (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => change(openReplacement(session, { path: null, index: 0, stepId: action.id }))}
      data-testid="button-change-action"
    >
      Do something else
    </Button>
  );

  if (asked.ask === "stop" && action) {
    const stops = stopsOf(storyOf(tree, catalog, names));
    const stop = stops.find(({ nodeId }) => nodeId === action.id);
    return (
      <div className="space-y-4" data-testid="macro-action-selected">
        {loaders}
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 break-words font-medium" data-testid="text-macro-action-sentence">
            {sentence}
          </p>
          {swap}
        </div>
        {!resolveCatalogAction(action, catalog.rows.actions) && (
          <p className="text-sm text-muted-foreground">
            This action isn't available any more. Add its app again or pick another action.
          </p>
        )}
        {stop && (
          <StopPanel
            label={stop.label}
            settings={stopSettings(tree, stop, catalog, names)}
            onSetting={(fieldId) => change(openSetting(session, action.id, fieldId))}
          />
        )}
      </div>
    );
  }

  const isWorthAsking = (field: ConfigField) => hasAlertBoxes && field.source?.kind === "alertWidgets";
  return (
    <div className="space-y-4" data-testid="macro-action-question">
      {loaders}
      <h3 className="text-base font-semibold">{isSearching ? "What are you looking for?" : asked.title}</h3>
      {asked.ask === "pick" ? (
        // Without what the builder offers around its first question, since a button does one thing.
        <PickQuestion
          asked={asked}
          catalog={catalog}
          isSearching={isSearching}
          onShelf={(shelf) => change(openShelf(session, asked, shelf))}
          onModule={(module) => change(openModule(session, asked, module))}
          onItem={(item) => change(pickItem(session, asked, item, catalog, isWorthAsking))}
        />
      ) : (
        <QuestionBody
          key={session.past.length}
          session={session}
          asked={asked}
          catalog={catalog}
          names={names}
          stops={[]}
          isSearching={false}
          isWorthAsking={isWorthAsking}
          onChange={change}
          onLook={(nodeId, fieldId) => setLook({ nodeId, fieldId })}
        />
      )}
      <div className="flex justify-between">
        {isSearching || before ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => (isSearching ? setIsSearching(false) : before && change(before))}
            data-testid="macro-action-back"
          >
            Back
          </Button>
        ) : (
          <span />
        )}
        {asked.ask !== "pick" && swap}
        {asked.ask === "pick" && !isSearching && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setIsSearching(true)}
            data-testid="macro-action-search"
          >
            Search
          </Button>
        )}
      </div>
      {look && (
        <Dialog open>
          <DialogContent
            className="h-dvh w-screen max-w-none gap-0 rounded-none p-0 sm:max-w-none sm:rounded-none [&>button]:hidden"
            aria-describedby={undefined}
            // The editor has its own way back, which asks about changes first.
            onEscapeKeyDown={(event) => event.preventDefault()}
          >
            <DialogTitle className="sr-only">Alert editor</DialogTitle>
            <AlertLookEditor
              tree={tree}
              stepId={look.nodeId}
              fieldId={look.fieldId}
              catalog={catalog}
              problem={null}
              onCancel={() => setLook(null)}
              onDone={(next) => {
                change({ ...session, tree: next, cursor: { at: "next", nodeId: look.nodeId } });
                setLook(null);
              }}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
