# Alert triggers

Choosing a kind of event on the Alerts rail (`/stream/alerts/<platform>/<kind>…`) replaces the dashboard with that event's **triggers**: what happens when it fires, and when. The same list appears on resource pages (Counters, Timers, Queues), filtered to one engine. A trigger declared with `platform.system` is left out of the rail: its resource page is where it is set up. See [Shell & routing](./overview.md) for the rail, the dashboard and the test sheet.

## Two Alerts pages

`components/alerts/alerts-switch.tsx` picks the page at `/stream/alerts`: `pages/new-alerts.tsx` for viewers with the `alerts.newBuilder` [feature flag](../patterns/feature-flags.md), `pages/alerts.tsx` for everyone else. Every new alert screen reads the flag through `useNewAlerts()`, so one viewer never gets a mix. Local mode has no flags and always serves `pages/alerts.tsx`. The rest of this page, apart from the next section, describes `pages/alerts.tsx`.

## The new Alerts page and its builder

The new page (`components/alerts/alert-list.tsx`) lists every saved workflow once, under the heading its trigger is found under in the builder. `lib/builder/alert-list.ts` decides the headings, the order and each row's words from the placement contract and the catalog, so no trigger is named in code. The order depends on nothing a person can switch, and topics to narrow the list down only appear above six alerts.

A row opens the builder (`/stream/alert-builder/:workflowId?`), where a new alert can start in one topic with `?topic=<category id>`. The builder's only saved state is the workflow tree; unsaved changes live in the tab's session storage (`lib/builder/draft-store.ts`), which is also how an alert travels to the alert editor (`/stream/alert-look/…`) and back without the saved one changing. A workflow the builder can't read back losslessly (`lib/builder/saved.ts`) stays on the list with the reason, and can be switched off or deleted.

Alerts that won't play by themselves come first (`lib/builder/broken-alerts.ts`): the engine could not set them up, or nothing installed sends their event. The page's other half, `/stream/alerts/activity`, is the same dashboard `pages/alerts.tsx` opens on.

For these viewers the Workflows addresses lead to the same alert in the builder (`WorkflowsSwitch`, `WorkflowRunSwitch`), so existing links keep working. Its past runs are at `/stream/alert-builder/:workflowId/history`; one of them is drawn on the alert's line as it is saved now (`lib/builder/past-run.ts`), so a step added since shows as one that didn't run.

## Triggers and workflows

Every trigger the streamer writes is a workflow. Its trigger block names the event, holds the trigger's conditions (`trigger.conditions`) and its place in the list (`trigger.order`); its steps are the workflow's steps. There is nothing on the Alerts side to keep in step with the engine: the list is every workflow on the event (`lib/alert-triggers.ts`, `eventTriggers`), however it was made, so a trigger written in the workflow builder shows here and one written here opens in the builder.

**Every trigger that matches runs.** Nothing stops at the first match: a cheer of 500 bits runs both "at least 100 bits" and "at least 500 bits". Triggers that carry an order run one after another, top to bottom, each starting once the one above it finishes or pauses at a wait, so the alerts they raise queue up in list order. The engine does the ordering (`trigger.order`, documented in the engine's `docs/services/workflow/execution.md` under Ordered workflows); `eventTriggers` sorts the same way (order, then workflow id). The engine gives every one of the streamer's workflows an order. A new trigger takes the next order and goes to the bottom.

## Cards and the step editor

`components/alerts/event-trigger-list.tsx` lists one card per event and set of conditions (`groupEventTriggers`, `components/alerts/trigger-group-card.tsx`). A card reads as the trigger's sentence (the trigger's `sentence` template with its condition values, `lib/condition-sentence.ts`) and a summary such as "Play Confetti alert, Say thanks, and 2 modules"; its switch pauses or resumes everything on it (`workflowActions.setEnabled`), and a red badge says when the engine is not running part of it. Opening a card shows the unified step editor (`components/flow/flow-editor.tsx`) in place, with the sentence as its **When** card (`components/alerts/trigger-when-card.tsx`): each value in it opens its own picker. Steps can be actions, pauses, waits and conditions, like any workflow's.

Under the steps, **Also runs** lists the module workflows on the trigger, each with only a name and a switch: their steps are the module's to change, and they stay separate workflows so one's failure can't stop another's. The engine runs the streamer's steps first. Changing **When** moves only the streamer's steps. A paused workflow of the streamer's shows dimmed with **Resume**, and merges into the list when resumed. One the engine couldn't merge shows as a row linking to the workflow editor. A card with no running steps of the streamer's offers **Add your own steps**, which starts a new trigger with the same conditions.

`components/alerts/trigger-editor.tsx` saves as you go, through `workflowActions.updateFromDefinition`: a step when it closes, the sentence when a picker closes. A condition value nobody has chosen (neither a value nor Any) refuses the save and says which. Changing the sentence rewrites only the conditions its fields own (`withFieldConditions`), so a condition added in the builder survives. The last step can't be removed; delete the trigger instead (an inline confirm, then `workflowActions.deleteByEngineId`).

**New trigger** opens an unsaved card at the bottom with the fields' defaults. It exists only on the page until its first step is saved, because the engine refuses a workflow with no steps; it is then created (`workflowActions.createFromDefinition`, named after its sentence) and switched on.

## Resource pages

`components/resources/resource-trigger-editors.tsx` shows a kind's events (Timer ended, Counter changed…) with a `pin`: only the triggers whose condition holds the engine's field to this engine, a new trigger starts pinned, and the pinned value reads as text in the sentence rather than a picker. `components/resources/resource-action-editors.tsx` lists, across every event, the triggers with a step (inside conditions too) that runs one of the kind's actions on this engine (`stepsAimAt`, `lib/resource-actions.ts` `eventsChangingResource`). Its **Add trigger** asks for the event and the action together, and opens a new trigger on that event's list starting with the step, aimed at the engine and with no other settings, so Increment counter keeps honouring the counter's own "Counts by".

Where the new alert builder is on, `resource-alert-rows.tsx` takes the place of both: the alerts that change the instance and the ones it sets off, as rows like the Alerts page's (`lib/resource-alerts.ts`). Its two menus open the builder with one of the kind's actions or triggers already aimed at the instance. The instance's canonical id travels in the address as `?from=`, which is what brings every way out of the builder back to the instance's page. The local app has no flags and keeps the editors.

## Workflows sharing a trigger

The engine merges the streamer's switched-on workflows with the same event and conditions into one, when one is saved or switched on and at every start (the engine's `docs/services/workflow/execution.md`, under Ordered workflows). The one being saved keeps its id. A merged-away workflow's `workflow.deleted` callback carries `mergedInto`, and `workflowInternal.deleteFromWebhook` points macros and starter pack rows holding its id at the survivor. An open editor reloads when the stored steps gain ones it doesn't hold (`storedStepsGained`), because it saves its whole list. Identity must match between `conditionsKey` here and `triggerIdentity` in the engine.

## Triggers saved together

An engine set up before triggers were workflows of their own holds all of an event's triggers in one workflow: a `condition` task per trigger with its actions in `onTrue`, and actions belonging to no condition as a trigger that fires every time. The engine's migration `0065_split_alert_workflows` (engine `db/database/migrate/migrations/alertworkflows`) splits each such user workflow into one workflow per trigger on upgrade: the conditions move onto the workflow trigger, the order is the trigger's place, a paused trigger's workflow is switched off, and the first trigger keeps the workflow's id, so its run history and alerts still lead to it. Every trigger still runs when it matches, in the order it was stored.

A workflow the split can't reproduce exactly is left as it was: a step shared by several triggers (it ran once when any of them matched), "either of" conditions, a step reading another trigger's results, steps set to run at the same time, else branches and waits. Such a workflow is still listed, as one card ("3 cheer triggers saved together", counted by `storedTriggerCount` in `lib/alert-triggers.ts`), but it can't be edited: the card says to delete it and add each trigger again, and links to the workflow editor, which shows it read-only with *View JSON* and *Delete*. Any other workflow on the event the step editor can't read says why and links there too.
