import { useStore } from "@nanostores/react";
import type { DashboardPanel, DashboardPanelWidget, DashboardRailWidget } from "@shared/dashboard-layout";
import { Trash2 } from "lucide-react";
import { type ComponentProps, useCallback, useEffect, useRef, useState } from "react";
import { CommandBar } from "@/components/dashboard/command-bar";
import { DashboardCanvas, DashboardLayoutPicker } from "@/components/dashboard/dashboard-canvas";
import { DashboardSkeleton } from "@/components/dashboard/dashboard-skeleton";
import { PanelTabs } from "@/components/dashboard/panel-tabs";
import { WidgetPickerDialog } from "@/components/dashboard/widget-picker-dialog";
import { WidgetRail } from "@/components/dashboard/widget-rail";
import { StatusBarCenterPortal } from "@/components/layout/status-bar-slot";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Carousel, type CarouselApi, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NotRunningNotice } from "@/components/workflows/not-running-notice";
import { useEngineScope } from "@/engine/context";
import {
  useAddDashboardPanelRequest,
  useDashboardPanels,
  useDashboardRailWidgets,
  useRemoveDashboardPanelRequest,
  useRenameDashboardPanelRequest,
  useSetDashboardPanelWidgetsRequest,
  useSetDashboardRailWidgetsRequest,
} from "@/engine/hooks/use-dashboard";
import { useToast } from "@/hooks/use-toast";
import { TRY_AGAIN } from "@/lib/copy";
import {
  assignWidget,
  configureWidget,
  isPanelMounted,
  moveWidget,
  removeWidget,
  resizeZone,
} from "@/lib/dashboard-panels";
import {
  addRailWidget,
  configureRailWidget,
  moveRailWidget,
  removeRailWidget,
  resolveRailWidgets,
} from "@/lib/dashboard-rail";
import { useDashboardCatalog } from "@/lib/dashboard-widgets/catalog";
import { $commandBarHidden, $dashboardLayoutHint, $openPanelId } from "@/lib/stores";
import { cn } from "@/lib/utils";

/** The rail, with this mode's pinned entry first. A component of its own so the catalog's hook runs with the rail. */
function DashboardRail(railProps: Omit<ComponentProps<typeof WidgetRail>, "pinned">) {
  const pinned = useDashboardCatalog().usePinnedRailItem();
  return <WidgetRail pinned={pinned} {...railProps} />;
}

/** Where a widget chosen in the picker goes. */
type PickerTarget = { kind: "zone"; panelId: string; zoneId: string } | { kind: "rail" };

interface DashboardViewProps {
  /**
   * Puts the panel tabs in one row with the command bar, above the panels, and
   * changes panel by click only. Otherwise the tabs go in the status bar and a
   * swipe or the wheel changes panel too.
   */
  tabsOnTop?: boolean;
}

/**
 * The dashboard: panels of widgets, the command bar and the rail. Its widgets
 * come from the catalog of the mode it runs in (`DashboardCatalogProvider`).
 */
export function DashboardView({ tabsOnTop = false }: DashboardViewProps) {
  const { Notice } = useDashboardCatalog();
  const { instanceId, isInstanceLoading } = useEngineScope();
  const commandBarHidden = useStore($commandBarHidden);

  const layoutHint = useStore($dashboardLayoutHint);
  // A gateway may load the layout before the scope confirms its instance;
  // it is only rendered once the scope has one.
  const panels = useDashboardPanels();
  const savedRail = useDashboardRailWidgets();
  const addPanel = useAddDashboardPanelRequest();
  const removePanel = useRemoveDashboardPanelRequest();
  const renamePanel = useRenameDashboardPanelRequest();
  const setPanelWidgets = useSetDashboardPanelWidgetsRequest();
  const setRailWidgets = useSetDashboardRailWidgetsRequest();
  const { toast } = useToast();

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [draftWidgets, setDraftWidgets] = useState<Record<string, DashboardPanelWidget[]> | null>(null);
  const [draftRail, setDraftRail] = useState<DashboardRailWidget[] | null>(null);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const openPanelId = useStore($openPanelId);
  const [carouselApi, setCarouselApi] = useState<CarouselApi>();
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string } | null>(null);
  const wheelCooldownRef = useRef(false);

  // Read by the stable handlers below. A read hands back a new panels array on
  // every change, and depending on it would give every canvas new handlers too.
  const panelsRef = useRef(panels);
  panelsRef.current = panels;
  const activeIndex = tabsOnTop ? Math.max(0, panels?.findIndex((panel) => panel.id === openPanelId) ?? 0) : slideIndex;
  const railWidgets = resolveRailWidgets(savedRail);
  const railRef = useRef(railWidgets);
  railRef.current = railWidgets;

  useEffect(() => {
    if (!carouselApi) {
      return;
    }
    const onSelect = () => setSlideIndex(carouselApi.selectedScrollSnap());
    carouselApi.on("select", onSelect);
    return () => {
      carouselApi.off("select", onSelect);
    };
  }, [carouselApi]);

  // Mouse-wheel/trackpad navigation — one pane per gesture, same jump the tabs
  // do (not a free-scrolling drag), and no native scrollbar since Embla moves
  // panes via transform rather than actual overflow scrolling.
  useEffect(() => {
    if (!carouselApi) {
      return;
    }
    const container = carouselApi.rootNode();

    // True if some scrollable ancestor of `target` (up to `container`, e.g. a
    // widget's internal chat/list scroll area) still has room to consume this
    // vertical scroll — if so we back off and let it scroll normally instead
    // of hijacking the gesture for pane navigation.
    const verticalScrollHandledByAncestor = (target: EventTarget | null, deltaY: number): boolean => {
      let node = target instanceof HTMLElement ? target : null;
      while (node && node !== container) {
        const style = getComputedStyle(node);
        const canScrollY = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight;
        if (canScrollY) {
          const atBottom = node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
          const atTop = node.scrollTop <= 0;
          if ((deltaY > 0 && !atBottom) || (deltaY < 0 && !atTop)) {
            return true;
          }
        }
        node = node.parentElement;
      }
      return false;
    };

    const handleWheel = (event: WheelEvent) => {
      const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
      const delta = horizontal ? event.deltaX : event.deltaY;
      if (Math.abs(delta) < 10) {
        return;
      }
      if (!horizontal && verticalScrollHandledByAncestor(event.target, delta)) {
        return;
      }
      event.preventDefault();
      if (wheelCooldownRef.current) {
        return;
      }
      wheelCooldownRef.current = true;
      if (delta > 0) {
        carouselApi.scrollNext();
      } else {
        carouselApi.scrollPrev();
      }
      setTimeout(() => {
        wheelCooldownRef.current = false;
      }, 500);
    };

    container.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      container.removeEventListener("wheel", handleWheel);
    };
  }, [carouselApi]);

  useEffect(() => {
    if (panels && slideIndex >= panels.length) {
      setSlideIndex(Math.max(0, panels.length - 1));
    }
  }, [panels, slideIndex]);

  const handleSelectTab = useCallback(
    (index: number) => {
      $openPanelId.set(panelsRef.current?.[index]?.id ?? null);
      setSlideIndex(index);
      carouselApi?.scrollTo(index);
    },
    [carouselApi]
  );

  const handleRenamePanel = useCallback(
    (panelId: string, name: string) => {
      if (!instanceId) {
        return;
      }
      void renamePanel(panelId, name);
    },
    [instanceId, renamePanel]
  );

  const openAddPanel = useCallback(() => {
    setAddPanelOpen(true);
  }, []);

  const enterEditMode = useCallback(() => {
    const snapshot: Record<string, DashboardPanelWidget[]> = {};
    for (const panel of panelsRef.current ?? []) {
      snapshot[panel.id] = panel.widgets;
    }
    setDraftWidgets(snapshot);
    setDraftRail(railRef.current);
    setIsEditing(true);
  }, []);

  /** Applies `edit` to a panel's draft, starting from its saved widgets if it has none yet. */
  const editDraft = useCallback(
    (panelId: string, edit: (widgets: DashboardPanelWidget[]) => DashboardPanelWidget[]) => {
      setDraftWidgets((prev) => {
        const current = prev?.[panelId] ?? panelsRef.current?.find((panel) => panel.id === panelId)?.widgets;
        if (!current) {
          return prev;
        }
        const next = edit(current);
        if (next === current) {
          return prev;
        }
        return { ...prev, [panelId]: next };
      });
    },
    []
  );

  const handleAddWidget = useCallback((panelId: string, zoneId: string) => {
    setPickerTarget({ kind: "zone", panelId, zoneId });
  }, []);

  const handleAddRailWidget = useCallback(() => {
    setPickerTarget({ kind: "rail" });
  }, []);

  const handlePickWidget = (type: string) => {
    if (!pickerTarget) {
      return;
    }
    // Minted outside the updater, which React may call twice.
    const slotId = crypto.randomUUID();
    if (pickerTarget.kind === "rail") {
      setDraftRail((prev) => addRailWidget(prev ?? railRef.current, type, slotId));
      return;
    }
    const { panelId, zoneId } = pickerTarget;
    editDraft(panelId, (widgets) => assignWidget(widgets, zoneId, type, slotId));
  };

  const handleMoveWidget = useCallback(
    (panelId: string, slotId: string, toZoneId: string, toIndex: number) => {
      editDraft(panelId, (widgets) => moveWidget(widgets, slotId, toZoneId, toIndex));
    },
    [editDraft]
  );

  const handleRemoveRailWidget = useCallback((slotId: string) => {
    setDraftRail((prev) => removeRailWidget(prev ?? railRef.current, slotId));
  }, []);

  const handleMoveRailWidget = useCallback((slotId: string, toIndex: number) => {
    setDraftRail((prev) => moveRailWidget(prev ?? railRef.current, slotId, toIndex));
  }, []);

  const handleRailConfigChange = useCallback(
    (slotId: string, config: Record<string, unknown>) => {
      if (isEditing) {
        setDraftRail((prev) => configureRailWidget(prev ?? railRef.current, slotId, config));
        return;
      }
      // Same reason as handleWidgetConfigChange: nothing will Save this later.
      if (!instanceId) {
        return;
      }
      void setRailWidgets(configureRailWidget(railRef.current, slotId, config));
    },
    [isEditing, instanceId, setRailWidgets]
  );

  const handleRemoveWidget = useCallback(
    (panelId: string, zoneId: string, slotId: string) => {
      editDraft(panelId, (widgets) => removeWidget(widgets, zoneId, slotId));
    },
    [editDraft]
  );

  const handleResizeWidgets = useCallback(
    (panelId: string, zoneId: string, sizes: number[]) => {
      editDraft(panelId, (widgets) => resizeZone(widgets, zoneId, sizes));
    },
    [editDraft]
  );

  const handleWidgetConfigChange = useCallback(
    (panelId: string, zoneId: string, slotId: string, type: string, config: Record<string, unknown>) => {
      if (isEditing) {
        editDraft(panelId, (widgets) => configureWidget(widgets, zoneId, slotId, type, config));
        return;
      }
      // Outside edit mode there is no draft anyone will later Save, so a widget's
      // own settings (a macro added to the pad, a reordered button) have to reach
      // the gateway now or they are lost on the next load.
      const panel = panelsRef.current?.find((candidate) => candidate.id === panelId);
      if (!instanceId || !panel) {
        return;
      }
      void setPanelWidgets(panelId, configureWidget(panel.widgets, zoneId, slotId, type, config));
    },
    [isEditing, editDraft, instanceId, setPanelWidgets]
  );

  const firstLayoutId = instanceId && panels && panels.length > 0 ? panels[0].layoutId : null;
  useEffect(() => {
    if (firstLayoutId) {
      $dashboardLayoutHint.set(firstLayoutId);
    }
  }, [firstLayoutId]);

  const isLoading = isInstanceLoading || (!!instanceId && panels === undefined);

  if (isLoading) {
    return <DashboardSkeleton layoutId={layoutHint} />;
  }

  if (!instanceId || !panels || panels.length === 0) {
    return (
      <DashboardLayoutPicker
        onSelect={(layoutId) => {
          if (instanceId) {
            void addPanel(layoutId);
          }
        }}
      />
    );
  }

  const handleAddPanel = async (layoutId: string) => {
    const panelCountBeforeAdd = panels.length;
    $openPanelId.set(await addPanel(layoutId));
    setAddPanelOpen(false);
    requestAnimationFrame(() => carouselApi?.scrollTo(panelCountBeforeAdd));
  };

  const handleConfirmRemovePanel = async () => {
    if (!removeTarget) {
      return;
    }
    await removePanel(removeTarget.id);
    setRemoveTarget(null);
  };

  const handleCancelEdits = () => {
    setDraftWidgets(null);
    setDraftRail(null);
    setIsEditing(false);
  };

  const handleSaveEdits = async () => {
    const currentPanelIds = new Set(panels.map((panel) => panel.id));
    const writes: Promise<unknown>[] = Object.entries(draftWidgets ?? {})
      .filter(([panelId, widgets]) => {
        const saved = panels.find((panel) => panel.id === panelId)?.widgets;
        return currentPanelIds.has(panelId) && widgets !== saved;
      })
      .map(([panelId, widgets]) => setPanelWidgets(panelId, widgets));
    if (draftRail && draftRail !== railWidgets) {
      writes.push(setRailWidgets(draftRail));
    }

    setIsSaving(true);
    try {
      await Promise.all(writes);
      setDraftWidgets(null);
      setDraftRail(null);
      setIsEditing(false);
    } catch {
      // Stays in edit mode with the draft intact, so nothing is lost to a retry.
      toast({
        title: "Couldn't save the dashboard",
        description: TRY_AGAIN,
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const tabs = (
    <PanelTabs
      onTop={tabsOnTop}
      panels={panels}
      activeIndex={activeIndex}
      isEditing={isEditing}
      isSaving={isSaving}
      onSelect={handleSelectTab}
      onEnterEdit={enterEditMode}
      onSaveEdit={() => void handleSaveEdits()}
      onCancelEdit={handleCancelEdits}
      onRename={handleRenamePanel}
      onAddPanel={openAddPanel}
      onRemovePanel={setRemoveTarget}
    />
  );
  const commandBar = !commandBarHidden && (
    <CommandBar besideTabs={tabsOnTop} onDismiss={() => $commandBarHidden.set(true)} />
  );
  const canvas = (panel: DashboardPanel) => (
    <DashboardCanvas
      panelId={panel.id}
      layoutId={panel.layoutId}
      widgets={(isEditing && draftWidgets?.[panel.id]) || panel.widgets}
      isEditing={isEditing}
      onAddWidget={handleAddWidget}
      onRemoveWidget={handleRemoveWidget}
      onMoveWidget={handleMoveWidget}
      onWidgetConfigChange={handleWidgetConfigChange}
      onResizeWidgets={handleResizeWidgets}
    />
  );

  return (
    <div className="h-full flex">
      <div className="flex-1 min-w-0 flex flex-col">
        {tabsOnTop ? (
          <div className="mx-4 mt-4 flex shrink-0 flex-col gap-2 xl:flex-row xl:items-center xl:gap-4">
            {tabs}
            {commandBar}
          </div>
        ) : (
          <StatusBarCenterPortal>{tabs}</StatusBarCenterPortal>
        )}

        <NotRunningNotice />

        {!tabsOnTop && commandBar}
        {instanceId && Notice && <Notice />}

        {tabsOnTop ? (
          <div className="relative flex-1 min-h-0">
            {panels.map(
              (panel, index) =>
                // Laid out at full size while out of sight, as a carousel slide is, so
                // widgets that measure themselves are right the moment they show.
                isPanelMounted(index, activeIndex) && (
                  <div key={panel.id} className={cn("absolute inset-0", index !== activeIndex && "invisible")}>
                    {canvas(panel)}
                  </div>
                )
            )}
          </div>
        ) : (
          // Swiping between panels is off while editing, so dragging a widget
          // does not also drag the carousel.
          <Carousel className="flex-1 min-h-0" setApi={setCarouselApi} opts={{ watchDrag: !isEditing }}>
            <CarouselContent className="ml-0">
              {panels.map((panel, index) => (
                // Every slide keeps its item so Embla's geometry is unchanged; only
                // panels near the selected one render widgets (see isPanelMounted).
                <CarouselItem key={panel.id} className="h-full pl-0">
                  {isPanelMounted(index, activeIndex) && canvas(panel)}
                </CarouselItem>
              ))}
            </CarouselContent>
          </Carousel>
        )}

        <WidgetPickerDialog
          open={pickerTarget !== null}
          onOpenChange={(open) => {
            if (!open) {
              setPickerTarget(null);
            }
          }}
          title="Add a widget"
          onSelect={handlePickWidget}
        />

        <Dialog open={addPanelOpen} onOpenChange={setAddPanelOpen}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>Add a dashboard panel</DialogTitle>
            </DialogHeader>
            <DashboardLayoutPicker onSelect={handleAddPanel} />
          </DialogContent>
        </Dialog>

        <AlertDialog open={!!removeTarget} onOpenChange={(open) => !open && setRemoveTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove "{removeTarget?.name}"?</AlertDialogTitle>
              <AlertDialogDescription>This removes the panel and its widgets.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleConfirmRemovePanel}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Remove Panel
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <DashboardRail
        aboveStages={tabsOnTop}
        widgets={(isEditing && draftRail) || railWidgets}
        isEditing={isEditing}
        onAddWidget={handleAddRailWidget}
        onRemoveWidget={handleRemoveRailWidget}
        onMoveWidget={handleMoveRailWidget}
        onWidgetConfigChange={handleRailConfigChange}
      />
    </div>
  );
}
