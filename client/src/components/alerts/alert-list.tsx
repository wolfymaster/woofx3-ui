import { type ReactNode, useMemo, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { BuilderIcon } from "@/components/builder/builder-icon";
import { useLoadedNames } from "@/components/builder/loaded-names";
import { AnswerTiles } from "@/components/builder/pick-question";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Workflow } from "@/engine/types";
import { useThingNames } from "@/hooks/use-thing-names";
import { ALERT_TOPIC_PARAM, alertBuilderPath, newAlertPath } from "@/lib/alert-editor-route";
import { type AlertSection, alertSections, findAlerts } from "@/lib/builder/alert-list";
import { whyBroken } from "@/lib/builder/broken-alerts";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { byTrigger } from "@/lib/builder/same-trigger";
import { type ListedAlert, savedAlerts } from "@/lib/builder/saved-alerts";
import { cn } from "@/lib/utils";
import { AlertListRow, AlertTriggerRow, UnreadableAlertRow } from "./alert-row";
import { ALERTS_PATH, AlertsTabs } from "./alerts-tabs";

/** Up to this many alerts are read at a glance, so topics to narrow them down only appear above it. */
const GLANCE_LIMIT = 6;

interface AlertListProps {
  rows: readonly Workflow[];
  catalog: BuilderCatalog;
  /** The alerts that are on but the engine could not set up, by id. */
  refused: ReadonlyMap<string, unknown>;
}

/** The heading of alerts that start on something no list offers. */
const UNGROUPED = "Something else";

/** Every alert someone has, under the topics they were made in. The ones that stopped working come first. */
export function AlertList({ rows, catalog, refused }: AlertListProps) {
  const { alerts, unreadable, trees } = useMemo(() => savedAlerts(rows, catalog), [rows, catalog]);
  const { loadedFor, loaders } = useLoadedNames(trees, catalog);
  const names = useThingNames();
  const broken = useMemo(
    () =>
      new Map(
        alerts.flatMap((alert): [string, string][] => {
          const reason = whyBroken(alert, catalog, refused);
          return reason === undefined ? [] : [[alert.id, reason]];
        })
      ),
    [alerts, catalog, refused]
  );
  const [brokenSections, sections] = useMemo(() => {
    const arrange = (some: ListedAlert[]) =>
      alertSections(some, catalog, ({ tree }) => ({ ...names, loaded: loadedFor(tree) }));
    return [arrange(alerts.filter(({ id }) => broken.has(id))), arrange(alerts.filter(({ id }) => !broken.has(id)))];
  }, [alerts, broken, catalog, names, loadedFor]);
  const [text, setText] = useState("");
  const topicKey = new URLSearchParams(useSearch()).get(ALERT_TOPIC_PARAM);

  const count = alerts.length + unreadable.length;
  if (count === 0) {
    return <NoAlerts catalog={catalog} />;
  }
  const hasTopics = count > GLANCE_LIMIT && sections.length > 1;
  const topic = hasTopics ? sections.find((section) => section.id === topicKey) : undefined;
  const isFinding = text.trim() !== "";
  // Looking for an alert covers all of them, whichever topic is open.
  const shown = isFinding ? findAlerts(sections, text) : topic ? [topic] : sections;
  const shownBroken = (isFinding ? findAlerts(brokenSections, text) : brokenSections).flatMap(({ rows }) => rows);
  const wanted = text.trim().toLowerCase();
  const shownUnreadable =
    topic && !isFinding ? [] : unreadable.filter(({ name }) => name.toLowerCase().includes(wanted));

  return (
    <>
      {loaders}
      <PageHeader
        title="Alerts"
        actions={
          <>
            <Input
              type="search"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Find an alert"
              aria-label="Find an alert"
              className="min-w-0 flex-1 sm:w-64 sm:flex-none"
              data-testid="alerts-find"
            />
            <Button asChild data-testid="alerts-new">
              <Link href={alertBuilderPath(null)}>New alert</Link>
            </Button>
          </>
        }
      />
      <AlertsTabs current={ALERTS_PATH} />
      {shownBroken.length > 0 && (
        <div className="mb-8 rounded-xl border border-destructive/30 bg-destructive/5 py-3" data-testid="alerts-broken">
          <Group title="Not working" icon="triangle-alert">
            {shownBroken.map((row) => (
              <AlertListRow key={row.alert.id} row={row} problem={broken.get(row.alert.id)} />
            ))}
          </Group>
        </div>
      )}
      {hasTopics && <Topics sections={sections} current={isFinding ? null : topic} />}
      <div className="flex flex-col gap-8">
        {shown.map((section) => (
          <Group key={section.id} title={section.title || UNGROUPED} icon={section.icon}>
            {byTrigger(section.rows).map(({ event, rows }) =>
              rows.length === 1 && !rows[0].alert.isFromApp ? (
                <AlertListRow key={event} row={rows[0]} />
              ) : (
                <AlertTriggerRow key={event} rows={rows} />
              )
            )}
          </Group>
        ))}
        {shownUnreadable.length > 0 && (
          <Group title="Can't be changed here">
            {shownUnreadable.map((alert) => (
              <UnreadableAlertRow key={alert.id} alert={alert} />
            ))}
          </Group>
        )}
        {isFinding && shown.length + shownBroken.length + shownUnreadable.length === 0 && (
          <p className="text-muted-foreground" data-testid="alerts-none-found">
            None of your alerts match “{text.trim()}”.
          </p>
        )}
      </div>
    </>
  );
}

function Topics({
  sections,
  current,
}: {
  sections: readonly AlertSection<ListedAlert>[];
  /** Undefined is all of them; null while a search covers all of them. */
  current: AlertSection<ListedAlert> | undefined | null;
}) {
  const topics = [
    { key: "all", label: "All of mine", href: ALERTS_PATH, isCurrent: current === undefined },
    ...sections.map((section) => ({
      key: section.id,
      label: section.title || UNGROUPED,
      href: `${ALERTS_PATH}?${new URLSearchParams({ [ALERT_TOPIC_PARAM]: section.id })}`,
      isCurrent: current != null && section.id === current.id,
    })),
  ];
  return (
    <nav aria-label="Topics" className="-mx-1 mb-6 flex gap-1 overflow-x-auto px-1 py-1" data-testid="alerts-topics">
      {topics.map(({ key, label, href, isCurrent }) => (
        <Link
          key={key}
          href={href}
          replace
          aria-current={isCurrent ? "true" : undefined}
          className={cn(
            "shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isCurrent
              ? "bg-primary/10 text-primary-text"
              : "text-muted-foreground hover:bg-accent hover:text-foreground"
          )}
          data-testid={`alerts-topic-${key}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

function Group({ title, icon, children }: { title: string; icon?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 flex items-center gap-2 px-3 text-sm font-semibold text-muted-foreground">
        {icon && <BuilderIcon name={icon} className="h-4 w-4" />}
        {title}
      </h2>
      <ul>{children}</ul>
    </section>
  );
}

/** With nothing made yet, the page is the first question. */
function NoAlerts({ catalog }: { catalog: BuilderCatalog }) {
  const [, navigate] = useLocation();
  const topics = catalog.shelves.filter(({ kind, parent }) => kind === "trigger" && parent === null);
  return (
    <>
      <PageHeader title="Alerts" description="You don't have any alerts yet. What should set off your first one?" />
      <AlertsTabs current={ALERTS_PATH} />
      <AnswerTiles
        answers={topics.map(({ id, label, icon }) => ({
          id,
          label,
          icon,
          onChoose: () => navigate(newAlertPath(id)),
        }))}
        empty="Nothing here yet. Add an app from the Marketplace to get more."
      />
    </>
  );
}
