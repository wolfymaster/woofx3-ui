import { type ManifestSettingField, parseManifestSettings } from "@shared/module-detail";
import { Loader2, Settings } from "lucide-react";
import { lazy, type ReactNode, Suspense } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { useMarketplaceMode } from "@/lib/marketplace-mode";
import { bareModuleKey } from "@/lib/module-key";
import { type SettingsHome, settingsHome } from "@/lib/settings-home";
import { cn } from "@/lib/utils";

// Loaded when a sheet opens: the form shares a file with the code viewer, which these pages have no other use for.
const ModuleSettingsSections = lazy(() =>
  import("@/components/modules/module-detail-panel").then((module) => ({ default: module.ModuleSettingsSections }))
);

interface ItemSettingsProps {
  /** The page this is on. Only items whose settings belong here are shown. */
  home: SettingsHome;
  className?: string;
}

/**
 * A button per installed item whose settings belong on this page, opening them
 * beside it. Renders nothing without the new store, whose viewers have no
 * Module Settings page, or when no such item is installed.
 */
export function ItemSettings(props: ItemSettingsProps) {
  const newStore = useMarketplaceMode().useNewStore() ?? false;
  return newStore ? <ItemSettingsButtons {...props} /> : null;
}

interface InstalledItem {
  moduleId: string;
  name: string;
  settings: ManifestSettingField[];
}

/** The installed items that have settings and whose settings belong on `home`. */
function useItemsAt(home: SettingsHome): InstalledItem[] {
  return (useInstalledModules() ?? []).flatMap((module) => {
    const moduleId = bareModuleKey(module.moduleKey);
    const settings = parseManifestSettings(module.manifest);
    const belongs = module.status === "installed" && settings.length > 0 && settingsHome(module.manifest) === home;
    return belongs && moduleId !== undefined ? [{ moduleId, name: module.name, settings }] : [];
  });
}

function ItemSettingsButtons({ home, className }: ItemSettingsProps) {
  const items = useItemsAt(home);
  if (items.length === 0) {
    return null;
  }
  return (
    <div className={cn("flex flex-wrap gap-2", className)} data-testid={`item-settings-${home}`}>
      {items.map(({ moduleId, name, settings }) => (
        <Sheet key={moduleId}>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm" data-testid={`button-item-settings-${moduleId}`}>
              <Settings className="mr-2 h-4 w-4" />
              {name} settings
            </Button>
          </SheetTrigger>
          <SheetContent className="flex w-full flex-col gap-6 overflow-y-auto sm:max-w-lg">
            <SheetHeader>
              <SheetTitle>{name}</SheetTitle>
              <SheetDescription>Changes apply to your stream as soon as they are saved.</SheetDescription>
            </SheetHeader>
            <ItemSettingsForm moduleId={moduleId} settings={settings} />
          </SheetContent>
        </Sheet>
      ))}
    </div>
  );
}

function ItemSettingsForm({ moduleId, settings }: Pick<InstalledItem, "moduleId" | "settings">) {
  return (
    <Suspense fallback={<Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}>
      <ModuleSettingsSections moduleId={moduleId} manifestSettings={settings} />
    </Suspense>
  );
}

/**
 * The settings every copy of a widget shares, to show under the copy's own;
 * null when its module has none, keeps them on another page, or the viewer
 * does not have the new store.
 */
export function useSharedWidgetSettings(widgetCanonicalId: string | undefined): ReactNode {
  const newStore = useMarketplaceMode().useNewStore() ?? false;
  const items = useItemsAt("scene");
  const item = items.find(({ moduleId }) => widgetCanonicalId?.startsWith(`${moduleId}:widget:`));
  if (!newStore || item === undefined) {
    return null;
  }
  return (
    <section className="mt-6 space-y-4 border-t pt-4" data-testid="shared-widget-settings">
      <div>
        <h3 className="text-sm font-medium">Shared by every copy</h3>
        <p className="text-xs text-muted-foreground">These change {item.name} in every scene as soon as you save.</p>
      </div>
      <ItemSettingsForm key={item.moduleId} moduleId={item.moduleId} settings={item.settings} />
    </section>
  );
}
