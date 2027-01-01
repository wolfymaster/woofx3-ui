import { useEngineGateway } from "@/engine/context";
import type { ModuleId } from "@/engine/types";

/** Every module installed on the engine, built-in ones included. */
export function useInstalledModules() {
  return useEngineGateway().modules.useInstalled();
}

/** Fetches a module's detail, merged with its marketplace listing when it has one. */
export function useModuleDetailRequest() {
  return useEngineGateway().modules.useDetailRequest();
}

export function useModuleSettingsRequest() {
  return useEngineGateway().modules.useSettingsRequest();
}

export function useUpdateModuleSettingRequest() {
  return useEngineGateway().modules.useUpdateSettingRequest();
}

export function useModuleFilesRequest() {
  return useEngineGateway().modules.useFilesRequest();
}

export function useModuleFileRequest() {
  return useEngineGateway().modules.useFileRequest();
}

/** Starts an uninstall; its outcome arrives under the returned key. */
export function useUninstallModuleRequest() {
  return useEngineGateway().modules.useUninstallRequest();
}

export function useModuleRemovalPlanRequest() {
  return useEngineGateway().modules.useRemovalPlanRequest();
}

export function useModuleItemVersionsRequest() {
  return useEngineGateway().modules.useItemVersionsRequest();
}

export function useSwapModuleItemVersionRequest() {
  return useEngineGateway().modules.useSwapItemVersionRequest();
}

export function useReconcileModuleUninstallRequest() {
  return useEngineGateway().modules.useReconcileUninstallRequest();
}

/** Lists the engine's workflows by id and name. */
export function useEngineWorkflowsRequest() {
  return useEngineGateway().modules.useWorkflowsRequest();
}

/** Starts a marketplace install or update; its progress and outcome arrive under the returned key. */
/** Installs a held listing with its license key. Needs an engine with the `marketplace.licenseKeys` capability. */
export function useLicensedInstallRequest() {
  return useEngineGateway().modules.useLicensedInstallRequest();
}

/** The key an installed marketplace module is licensed with; null when there is none to show. */
export function useModuleLicenseKeyRequest() {
  return useEngineGateway().modules.useLicenseKeyRequest();
}

/** Installs a marketplace scene or alert bundle onto the engine. */
export function useMarketplaceBundleInstallRequest() {
  return useEngineGateway().modules.useBundleInstallRequest();
}

/** Installs a module from an archive built in the browser; resolves with the key its outcome is reported under. */
export function useModuleArchiveInstallRequest() {
  return useEngineGateway().modules.useArchiveInstallRequest();
}

/** The files an installed module ships for its actions' `asset` fields, of `kinds` (all when none). */
export function useModuleAssets(moduleId: ModuleId, kinds: readonly string[] | undefined) {
  return useEngineGateway().modules.useAssets(moduleId, kinds);
}
