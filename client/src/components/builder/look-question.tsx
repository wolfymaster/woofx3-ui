import { Pencil } from "lucide-react";
import { useMemo, useState } from "react";
import { AlertLayoutPreview } from "@/components/alerts/alert-layout-preview";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAlertLibrary } from "@/engine/hooks/use-alert-library";
import { useWorkflows } from "@/engine/hooks/use-workflows";
import { useDefaultAlertImages } from "@/hooks/use-default-alert-images";
import { useToast } from "@/hooks/use-toast";
import { isEmptySetting } from "@/lib/action-settings";
import { unfilledInputsText } from "@/lib/alert-library";
import {
  type Design,
  type DesignFor,
  designsInUse,
  libraryDesigns,
  lookInWords,
  readyMadeDesigns,
} from "@/lib/builder/designs";
import { savedAlerts } from "@/lib/builder/saved-alerts";
import { type Detail, detailsBefore } from "@/lib/builder/scope";

/** How many designs show before the rest is asked for. */
const SHOWN_LIMIT = 8;

/** An overlay is drawn over the stream, so its light text needs something dark behind it here. */
const BACKDROP = "bg-neutral-800";

interface LookQuestionProps extends DesignFor {
  value: unknown;
  onLook: () => void;
  onKeep: () => void;
  onPick: (layout: unknown) => void;
}

/** What an alert looks like: made in the alert editor, or started from a design that is there already. */
export function LookQuestion({ value, onLook, onKeep, onPick, tree, stepId, catalog }: LookQuestionProps) {
  const [isChoosing, setIsChoosing] = useState(isEmptySetting(value));
  const details = useMemo(() => detailsBefore(tree, stepId, catalog), [tree, stepId, catalog]);
  if (isChoosing) {
    return (
      <DesignChoice tree={tree} stepId={stepId} catalog={catalog} details={details} onLook={onLook} onPick={onPick} />
    );
  }
  return (
    <div className="flex flex-wrap items-end gap-4">
      <LookPreview layout={value} details={details} className="w-80" />
      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={onKeep} data-testid="answer-keep-look">
          Use this
        </Button>
        <Button size="lg" variant="outline" onClick={onLook} data-testid="answer-look">
          Change it in the alert editor
        </Button>
        <Button size="lg" variant="ghost" onClick={() => setIsChoosing(true)} data-testid="answer-other-look">
          Pick another
        </Button>
      </div>
    </div>
  );
}

function DesignChoice({
  tree,
  stepId,
  catalog,
  details,
  onLook,
  onPick,
}: DesignFor & { details: readonly Detail[]; onLook: () => void; onPick: (layout: unknown) => void }) {
  const { toast } = useToast();
  const images = useDefaultAlertImages();
  const { alerts: library } = useAlertLibrary();
  const workflows = useWorkflows();
  const sources = useMemo(() => {
    const target = { tree, stepId, catalog };
    return [
      { id: "ready", label: "Ready-made", designs: images === undefined ? [] : readyMadeDesigns(target, images) },
      { id: "library", label: "My library", designs: libraryDesigns(library ?? [], target) },
      {
        id: "in-use",
        label: "My other alerts",
        designs: designsInUse(savedAlerts(workflows ?? [], catalog).alerts, target),
      },
    ].filter(({ designs }) => designs.length > 0);
  }, [tree, stepId, catalog, images, library, workflows]);

  const pick = ({ layout, unfilled }: Design) => {
    if (unfilled.length > 0) {
      toast({ title: "Some of its text needs you", description: unfilledInputsText(unfilled) });
    }
    onPick(layout);
  };
  return (
    <div className="flex flex-col items-start gap-5">
      <Button size="lg" onClick={onLook} data-testid="answer-look">
        <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
        Design it myself
      </Button>
      {sources[0] && (
        // The first one there is, once it is known: the choices load one by one.
        <Tabs key={sources[0].id} defaultValue={sources[0].id} className="w-full">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-muted-foreground">or start from</span>
            <TabsList>
              {sources.map(({ id, label }) => (
                <TabsTrigger key={id} value={id} data-testid={`designs-${id}`}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {sources.map(({ id, designs }) => (
            <TabsContent key={id} value={id} className="mt-3">
              <DesignGrid designs={designs} details={details} onPick={pick} />
            </TabsContent>
          ))}
        </Tabs>
      )}
    </div>
  );
}

function DesignGrid({
  designs,
  details,
  onPick,
}: {
  designs: readonly Design[];
  details: readonly Detail[];
  onPick: (design: Design) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const shown = isOpen ? designs : designs.slice(0, SHOWN_LIMIT);
  return (
    <div className="flex flex-col items-start gap-3">
      <ul className="grid w-full grid-cols-2 gap-2.5 lg:grid-cols-4">
        {shown.map((design) => (
          <li key={design.id}>
            <button
              type="button"
              onClick={() => onPick(design)}
              className="flex h-full w-full flex-col gap-1.5 rounded-xl border bg-card p-1.5 text-left transition-colors hover:border-foreground/25 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid={`design-${design.id}`}
            >
              <LookPreview layout={design.layout} details={details} />
              <span className="truncate px-1 text-sm font-medium">{design.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {shown.length < designs.length && (
        <Button variant="outline" onClick={() => setIsOpen(true)} data-testid="designs-show-all">
          Show all {designs.length}
        </Button>
      )}
    </div>
  );
}

function LookPreview({
  layout,
  details,
  className,
}: {
  layout: unknown;
  details: readonly Detail[];
  className?: string;
}) {
  const shown = useMemo(() => lookInWords(layout, details), [layout, details]);
  return (
    <div className={className}>
      <div className={`overflow-hidden rounded-md ${BACKDROP}`}>
        <AlertLayoutPreview layout={shown} />
      </div>
    </div>
  );
}
