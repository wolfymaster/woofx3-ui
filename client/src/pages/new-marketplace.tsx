import { Search, Store, User } from "lucide-react";
import { Redirect, Route, Switch, useSearch } from "wouter";
import { NewStorePage } from "@/components/marketplace/new-store-page";
import {
  MARKETPLACE_AUTHOR_ROUTE,
  MARKETPLACE_LISTING_ROUTE,
  MARKETPLACE_PATH,
  withSearch,
} from "@/lib/marketplace-route";
import {
  STORE_CATEGORIES,
  STORE_CATEGORY_ROUTE,
  STORE_SEARCH_PATH,
  storeCategoryRedirect,
} from "@/lib/new-store-route";

function StoreFront() {
  const category = storeCategoryRedirect(useSearch());
  if (category !== null) {
    return <Redirect to={category} replace />;
  }
  return (
    <NewStorePage
      title="Marketplace"
      icon={Store}
      emptyTitle="The new store front will be here"
      emptyDescription="Everything you own or installed is still yours."
    />
  );
}

function CategoryPage({ slug }: { slug: string }) {
  const search = useSearch();
  const category = STORE_CATEGORIES.find((entry) => entry.slug === slug);
  if (!category) {
    return <Redirect to={withSearch(MARKETPLACE_PATH, search)} replace />;
  }
  return (
    <NewStorePage
      title={category.label}
      icon={Store}
      emptyTitle={`${category.label} will show up here`}
      emptyDescription="Everything you own or installed is still yours."
    />
  );
}

function UnknownStorePage() {
  return <Redirect to={withSearch(MARKETPLACE_PATH, useSearch())} replace />;
}

/** Every page of the new store under `/marketplace`. */
export default function NewMarketplace() {
  return (
    <Switch>
      <Route path={MARKETPLACE_PATH} component={StoreFront} />
      <Route path={STORE_CATEGORY_ROUTE}>{(params) => <CategoryPage slug={params.category} />}</Route>
      <Route path={STORE_SEARCH_PATH}>
        <NewStorePage
          title="Search"
          icon={Search}
          emptyTitle="Search results will show up here"
          emptyDescription="Everything you own or installed is still yours."
        />
      </Route>
      <Route path={MARKETPLACE_LISTING_ROUTE}>
        <NewStorePage
          title="Item"
          icon={Store}
          emptyTitle="This item's page will be here"
          emptyDescription="If you own or installed it, it keeps working as usual."
        />
      </Route>
      <Route path={MARKETPLACE_AUTHOR_ROUTE}>
        <NewStorePage
          title="Creator"
          icon={User}
          emptyTitle="This creator's items will show up here"
          emptyDescription="Everything you own or installed is still yours."
        />
      </Route>
      <Route component={UnknownStorePage} />
    </Switch>
  );
}
