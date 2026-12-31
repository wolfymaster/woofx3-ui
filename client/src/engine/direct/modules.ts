import { ENGINE_TOO_OLD_CODE, engineTooOldMessage } from "@shared/marketplace-engine-too-old";
import { assetsOfKinds, manifestAssets } from "@shared/module-assets";
import {
  applyMarketplaceMetadata,
  listingDeclarations,
  marketplaceDetail,
  marketplaceMetadataOf,
} from "@shared/module-detail";
import { INSTALL_TO_BROWSE_MESSAGE, type ModuleFileListing, NOT_INSTALLED_FILE_LIST } from "@shared/module-files";
import { declaredSettingsOnly } from "@shared/module-settings-visibility";
import type { EngineModuleSummary, MarketplaceInstallRequest } from "@woofx3/api";
import { parseMarketplaceCatalogError } from "@woofx3/api";
import { ENGINE_CAPABILITIES } from "@woofx3/api/capabilities";
import type { ModulesGateway } from "@/engine/gateway";
import type {
  EngineWorkflowOption,
  InstalledModule,
  LicensedInstall,
  LicensedInstallOutcome,
  MarketplaceBundleInstall,
  ModuleAsset,
  ModuleDetail,
  ModuleFileContent,
  ModuleId,
  ModuleItemVersion,
  ModuleLicenseLookup,
  ModuleRemovalAnswers,
  ModuleRemovalPlan,
  ModuleSettingValue,
  ModuleStorageUsage,
} from "@/engine/types";
import { fromModuleId } from "./ids";
import { MODULE_INVALIDATIONS } from "./invalidations";
import { directKeys as k } from "./keys";
import {
  catalogModuleRecord,
  isModuleNamed,
  toInstalledModule,
  toInstalledModuleDetail,
  toModuleDetail,
  toModuleSettingValue,
} from "./map/modules";
import { type EngineRead, useEngineQuery, useEngineRequest } from "./query";
import type { DirectRuntime } from "./runtime";
import { unsupportedRequest } from "./unsupported";

/**
 * A paid listing needs a buyer token, which only an account can mint. The
 * engine alone installs and browses free listings.
 */
function paidListingMessage(name: string): string {
  return `${name} is a paid module. Sign in to your woofx3 account to buy and install it.`;
}

/**
 * The engine sends a module's assets only as it installs them, so the list is
 * read from the installed manifest's `assets[]`, the same declarations the
 * engine registers them from.
 */
function assetsRead(runtime: DirectRuntime, moduleId: string, kinds: readonly string[]): EngineRead<ModuleAsset[]> {
  return {
    queryKey: k.modules.assets(moduleId, kinds),
    queryFn: async () => {
      const modules = await runtime.call("listEngineModules", (api) => api.listEngineModules());
      const module = modules.find((summary) => summary.moduleId === moduleId);
      return module === undefined ? [] : assetsOfKinds(manifestAssets(module.manifest, moduleId), kinds);
    },
  };
}

function installedRead(runtime: DirectRuntime): EngineRead<InstalledModule[]> {
  return {
    queryKey: k.modules.installed(),
    queryFn: async () =>
      (await runtime.call("listEngineModules", (api) => api.listEngineModules())).map(toInstalledModule),
  };
}

export function directModulesGateway(runtime: DirectRuntime): ModulesGateway {
  const installedModules = () => runtime.call("listEngineModules", (api) => api.listEngineModules());

  const installedModule = async (moduleId: string): Promise<EngineModuleSummary | undefined> =>
    (await installedModules()).find((summary) => isModuleNamed(summary, moduleId));

  const invalidateModules = () =>
    Promise.all(MODULE_INVALIDATIONS().map((queryKey) => runtime.queryClient.invalidateQueries({ queryKey })));

  /** A marketplace miss must not fail an installed module's detail. */
  const listingRecord = async (listingId: string): Promise<Record<string, unknown> | null> => {
    try {
      return catalogModuleRecord(
        await runtime.call("marketplaceGetListing", (api) => api.marketplaceGetListing(listingId))
      );
    } catch {
      return null;
    }
  };

  const detail = async (moduleId: string): Promise<ModuleDetail> => {
    const summary = await installedModule(moduleId);
    if (summary === undefined) {
      const record = catalogModuleRecord(
        await runtime.call("marketplaceGetListing", (api) => api.marketplaceGetListing(moduleId))
      );
      const declared = listingDeclarations(record);
      return toModuleDetail({
        ...marketplaceDetail(moduleId, record, null),
        permissions: declared?.permissions ?? null,
        localEndpoints: declared?.localEndpoints ?? null,
      });
    }

    const listingId = summary.marketplaceListingId;
    const [catalog, functions, widgets, record] = await Promise.all([
      runtime.call("getWorkflowCatalog", (api) => api.getWorkflowCatalog()),
      runtime.call("listAvailableFunctions", (api) => api.listAvailableFunctions()),
      runtime.call("getAvailableWidgets", (api) => api.getAvailableWidgets()),
      listingId ? listingRecord(listingId) : Promise.resolve(null),
    ]);
    const result = toInstalledModuleDetail(summary, { catalog, functions, widgets: widgets.widgets });
    if (record) {
      applyMarketplaceMetadata(result, marketplaceMetadataOf(record));
    }
    if (listingId && result.latestVersion !== undefined && result.latestVersion !== result.version) {
      const latest = record ? listingDeclarations(record) : null;
      result.latestPermissions = latest?.permissions ?? null;
      result.latestLocalEndpoints = latest?.localEndpoints ?? null;
    }
    return toModuleDetail(result);
  };

  /**
   * Only declared settings reach the browser: a module also stores its own
   * state and its OAuth tokens as settings (see `declaredSettingsOnly`).
   */
  const settings = async (moduleId: string): Promise<ModuleSettingValue[]> => {
    const [manifest, stored] = await Promise.all([
      runtime.call("getModuleManifest", (api) => api.getModuleManifest(moduleId)),
      runtime.call("getModuleSettings", (api) => api.getModuleSettings(moduleId)),
    ]);
    return declaredSettingsOnly(stored.settings, manifest).map(toModuleSettingValue);
  };

  const updateSetting = async (moduleId: string, key: string, value: string): Promise<ModuleSettingValue> => {
    const manifest = await runtime.call("getModuleManifest", (api) => api.getModuleManifest(moduleId));
    if (declaredSettingsOnly([{ key }], manifest).length === 0) {
      throw new Error(`${moduleId} has no setting "${key}"`);
    }
    return toModuleSettingValue(
      await runtime.call("updateModuleSetting", (api) => api.updateModuleSetting(moduleId, key, value))
    );
  };

  const files = async (moduleId: string): Promise<ModuleFileListing> => {
    const summary = await installedModule(moduleId);
    if (summary === undefined) {
      return NOT_INSTALLED_FILE_LIST;
    }
    return await runtime.call("listModuleFiles", (api) => api.listModuleFiles(summary.moduleId));
  };

  /** The engine reads files of installed modules only; a listing's are not available until it is installed. */
  const file = async (moduleId: string, path: string): Promise<ModuleFileContent> => {
    if (path === "") {
      throw new Error("A file path is required");
    }
    const summary = await installedModule(moduleId);
    if (summary === undefined) {
      throw new Error(INSTALL_TO_BROWSE_MESSAGE);
    }
    return await runtime.call("getModuleFile", (api) => api.getModuleFile(summary.moduleId, path));
  };

  const installedKey = async (moduleId: ModuleId): Promise<string> => {
    const summary = await installedModule(fromModuleId(moduleId));
    if (summary === undefined) {
      throw new Error("The module is not installed.");
    }
    return summary.moduleKey;
  };

  const uninstall = async (moduleId: ModuleId, answers?: ModuleRemovalAnswers): Promise<{ moduleKey: string }> => {
    const moduleKey = await installedKey(moduleId);
    await runtime.call("uninstallModule", (api) => api.uninstallModule(moduleKey, answers));
    return { moduleKey };
  };

  const removalPlan = async (moduleId: ModuleId): Promise<ModuleRemovalPlan> => {
    const moduleKey = await installedKey(moduleId);
    return await runtime.call("planModuleRemoval", (api) => api.planModuleRemoval(moduleKey));
  };

  const itemVersions = async (moduleId: ModuleId): Promise<ModuleItemVersion[]> => {
    const moduleKey = await installedKey(moduleId);
    return await runtime.call("listModuleItemVersions", (api) => api.listModuleItemVersions(moduleKey));
  };

  const swapItemVersion = async (
    moduleId: ModuleId,
    { type, id }: Pick<ModuleItemVersion, "type" | "id">
  ): Promise<null> => {
    const moduleKey = await installedKey(moduleId);
    await runtime.call("swapModuleItemVersion", (api) => api.swapModuleItemVersion(moduleKey, { type, id }));
    return null;
  };

  const reconcileUninstall = async (moduleId: ModuleId): Promise<{ stillInstalled: boolean }> => {
    const stillInstalled = (await installedModule(fromModuleId(moduleId))) !== undefined;
    if (!stillInstalled) {
      await invalidateModules();
    }
    return { stillInstalled };
  };

  const workflows = async (): Promise<EngineWorkflowOption[]> => {
    const result = await runtime.call("getWorkflows", (api) => api.getWorkflows());
    return result.workflows.map((workflow) => ({ id: workflow.id, name: workflow.name }));
  };

  const licensedInstall = async (install: LicensedInstall): Promise<LicensedInstallOutcome> => {
    const request: MarketplaceInstallRequest = {
      approvedPermissions: install.approvedPermissions,
      approvedLocalEndpoints: install.approvedLocalEndpoints,
      commandDecisions: install.commandDecisions,
    };
    if (install.licenseKey !== null) {
      request.licenseKey = install.licenseKey;
    }
    const since = runtime.clock.now();
    const result = await runtime
      .call("installMarketplaceListing", (api) => api.installMarketplaceListing(install.listingId, request))
      .catch((err: unknown) => {
        const failure = parseMarketplaceCatalogError(err);
        if (failure?.kind === "http" && failure.code === ENGINE_TOO_OLD_CODE) {
          throw new Error(engineTooOldMessage(failure.message));
        }
        throw err;
      });
    switch (result.status) {
      case "installed":
        runtime.connection.transients.forgetBefore(result.moduleKey, since);
        return { status: "installed", moduleKey: result.moduleKey };
      case "needs_approval":
        return {
          status: "needs_approval",
          unapproved: result.unapproved,
          unapprovedLocalEndpoints: result.unapprovedLocalEndpoints,
        };
      case "payment_required":
        throw new Error(paidListingMessage(result.name));
    }
  };

  /** An engine with no account keeps the key it installed with; an engine too old for keys has none. */
  const licenseKey = async ({ moduleId }: ModuleLicenseLookup): Promise<string | null> => {
    const { capabilities } = await runtime.call("getEngineCapabilities", (api) => api.getEngineCapabilities());
    if (!capabilities.includes(ENGINE_CAPABILITIES.marketplaceLicenseKeys)) {
      return null;
    }
    const license = await runtime.call("getInstalledModuleLicense", (api) => api.getInstalledModuleLicense(moduleId));
    return license?.key ?? null;
  };

  const bundleInstall = async (listingId: string): Promise<MarketplaceBundleInstall> => {
    const result = await runtime.call("installMarketplaceBundle", (api) => api.installMarketplaceBundle(listingId));
    if (result.status === "payment_required") {
      throw new Error(paidListingMessage(result.name));
    }
    return { kind: result.kind, engineId: result.engineId };
  };

  /** Module storage is limited by a hosting plan; an engine on the streamer's own machine has none. */
  const storageUsage = async (): Promise<ModuleStorageUsage | null> => null;

  return {
    useInstalled: () => useEngineQuery(runtime, installedRead(runtime)),
    useDetailRequest: () => useEngineRequest(detail),
    useSettingsRequest: () => useEngineRequest(settings),
    useUpdateSettingRequest: () => useEngineRequest(updateSetting),
    useFilesRequest: () => useEngineRequest(files),
    useFileRequest: () => useEngineRequest(file),
    useUninstallRequest: () => useEngineRequest(uninstall),
    useRemovalPlanRequest: () => useEngineRequest(removalPlan),
    useItemVersionsRequest: () => useEngineRequest(itemVersions),
    useSwapItemVersionRequest: () => useEngineRequest(swapItemVersion),
    useReconcileUninstallRequest: () => useEngineRequest(reconcileUninstall),
    useWorkflowsRequest: () => useEngineRequest(workflows),
    useLicensedInstallRequest: () => useEngineRequest(licensedInstall),
    useLicenseKeyRequest: () => useEngineRequest(licenseKey),
    useBundleInstallRequest: () => useEngineRequest(bundleInstall),
    useStorageUsageRequest: () => useEngineRequest(storageUsage),
    useArchiveInstallRequest: unsupportedRequest("modules.useArchiveInstallRequest"),
    useAssets: (moduleId, kinds) => useEngineQuery(runtime, assetsRead(runtime, fromModuleId(moduleId), kinds ?? [])),
  };
}
