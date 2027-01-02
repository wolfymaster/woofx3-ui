import { lazy } from "react";
import { Redirect, Route, useSearch } from "wouter";
import { ApiKeysSwitch } from "@/components/api-keys/api-keys-switch";
import { AdminOnly } from "@/components/layout/admin-only";
import { StoreSwitch } from "@/components/marketplace/store-switch";
import {
  LEGACY_INSTALLED_MODULE_ROUTE,
  LEGACY_INSTALLED_PATH,
  LEGACY_MODULES_PATH,
  LEGACY_MODULES_ROUTE,
  legacyModulesRedirect,
  MARKETPLACE_BROWSE_ROUTE,
  MARKETPLACE_PATH,
  MARKETPLACE_UPLOAD_PATH,
  MODULE_SETTINGS_PATH,
  MODULE_SETTINGS_ROUTE,
  MODULES_MODULE_ROUTE,
  MODULES_PATH,
  withSearch,
} from "@/lib/marketplace-route";
import {
  INTEGRATIONS_PATH,
  LIBRARY_ITEM_ROUTE,
  LIBRARY_PATH,
  PLATFORMS_PATH,
  STORE_CATEGORY_ROUTE,
  STORE_SEARCH_PATH,
} from "@/lib/new-store-route";

const AdminIntegrations = lazy(() => import("@/pages/admin/integrations"));
const MarketplaceLibrary = lazy(() => import("@/pages/marketplace-library"));
const MarketplaceSection = lazy(() => import("@/pages/marketplace-section"));
const ModuleInstall = lazy(() => import("@/pages/module-install"));
const Modules = lazy(() => import("@/pages/modules"));
const NewMarketplace = lazy(() => import("@/pages/new-marketplace"));
const Platforms = lazy(() => import("@/pages/platforms"));

/** On to `path`, with one item's id after it when given, keeping the query string. */
function Forward({ path, item }: { path: string; item?: string }) {
  // The router hands the id over as it stands in the address, so it goes back in unencoded.
  return <Redirect to={withSearch(item === undefined ? path : `${path}/${item}`, useSearch())} replace />;
}

/** An old `/modules` or `/marketplace/installed` path in today's store (see `legacyModulesRedirect`). */
function LegacyModulesRedirect({ rest }: { rest?: string }) {
  return <Redirect to={legacyModulesRedirect(rest, useSearch())} replace />;
}

/** The same old paths in the new store, where the Library holds what is installed. */
function LegacyLibraryRedirect({ rest }: { rest?: string }) {
  if (rest === "install") {
    return <Forward path={MARKETPLACE_UPLOAD_PATH} />;
  }
  return <Forward path={LIBRARY_PATH} item={rest === "installed" ? undefined : rest} />;
}

const LEGACY_ROUTES = [LEGACY_MODULES_PATH, LEGACY_MODULES_ROUTE, LEGACY_INSTALLED_PATH, LEGACY_INSTALLED_MODULE_ROUTE];

function modulesPage({ moduleId }: { moduleId?: string }) {
  return <StoreSwitch today={<Modules />} next={<Forward path={LIBRARY_PATH} item={moduleId} />} />;
}

function libraryPage({ item }: { item?: string }) {
  return (
    <StoreSwitch
      today={<Forward path={MODULE_SETTINGS_PATH} item={item} />}
      next={<MarketplaceLibrary item={item === undefined ? undefined : decodeURIComponent(item)} />}
    />
  );
}

const newStoreOnlyPage = <StoreSwitch today={<Forward path={MARKETPLACE_PATH} />} next={<NewMarketplace />} />;

/**
 * Every hosted address that differs between today's store and the new one.
 * A fragment rather than a component, because a wouter `Switch` only looks at
 * its own children. A route that shows a page has no key, so a page that moves
 * between its own addresses stays mounted and keeps its state. The browse route
 * matches everything under `/marketplace`, so it comes after the others there.
 */
export const storeRoutes = (
  <>
    <Route path={MODULES_PATH}>{modulesPage}</Route>
    <Route path={MODULES_MODULE_ROUTE}>{modulesPage}</Route>
    <Route path={MODULE_SETTINGS_ROUTE}>{modulesPage}</Route>
    {LEGACY_ROUTES.map((path) => (
      <Route key={path} path={path}>
        {({ rest }: { rest?: string }) => (
          <StoreSwitch today={<LegacyModulesRedirect rest={rest} />} next={<LegacyLibraryRedirect rest={rest} />} />
        )}
      </Route>
    ))}
    <Route path={MARKETPLACE_UPLOAD_PATH}>
      <ModuleInstall />
    </Route>
    <Route path={STORE_CATEGORY_ROUTE}>{newStoreOnlyPage}</Route>
    <Route path={STORE_SEARCH_PATH}>{newStoreOnlyPage}</Route>
    <Route path={LIBRARY_PATH}>{libraryPage}</Route>
    <Route path={LIBRARY_ITEM_ROUTE}>{libraryPage}</Route>
    <Route path={MARKETPLACE_BROWSE_ROUTE}>
      <StoreSwitch today={<MarketplaceSection />} next={<NewMarketplace />} />
    </Route>
    <Route path={PLATFORMS_PATH}>
      <StoreSwitch today={<Forward path={INTEGRATIONS_PATH} />} next={<Platforms />} />
    </Route>
    <Route path={INTEGRATIONS_PATH}>
      <StoreSwitch
        today={
          <AdminOnly>
            <AdminIntegrations advanced={<ApiKeysSwitch />} />
          </AdminOnly>
        }
        next={<Forward path={PLATFORMS_PATH} />}
      />
    </Route>
  </>
);
