import { useLocation } from "wouter";
import { ListDetail } from "@/components/layout/list-detail";
import { InstalledModuleDetail } from "@/components/modules/installed-module-detail";
import { InstalledModuleRail } from "@/components/modules/installed-module-rail";
import { useInstalledModules } from "@/engine/hooks/use-modules";
import { MODULE_SETTINGS_PATH, moduleSettingsPath } from "@/lib/marketplace-route";

export default function Modules() {
  const [location] = useLocation();
  // `/stream/module-settings/:moduleId?`, or `/stream/modules/:moduleId` from links that
  // predate it: the module's id is an installed module's bare key, or a marketplace id for
  // one not installed yet. With none in the route, the first installed module is shown.
  const segments = location.split("/").filter(Boolean);
  const pathModuleId =
    segments[0] === "stream" && (segments[1] === "modules" || segments[1] === "module-settings") && segments.length >= 3
      ? decodeURIComponent(segments[2])
      : undefined;
  const installed = (useInstalledModules() ?? []).filter((module) => module.status === "installed");
  const moduleId = pathModuleId ?? installed[0]?.id;

  return (
    <ListDetail
      hasSelection={pathModuleId !== undefined}
      back={{ href: MODULE_SETTINGS_PATH, label: "modules" }}
      list={
        <InstalledModuleRail title="Modules" modules={installed} selectedId={moduleId} hrefFor={moduleSettingsPath} />
      }
      detail={<InstalledModuleDetail moduleId={moduleId} home={MODULE_SETTINGS_PATH} pathFor={moduleSettingsPath} />}
    />
  );
}
