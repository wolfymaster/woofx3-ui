import type { ConfigField } from "@woofx3/api/ui-schema";
import type { ReactNode } from "react";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { finishedChanges, fits, preparations, stopChanges } from "@/lib/builder/changes";
import type { Stop, ThingNames } from "@/lib/builder/sentence";
import {
  type Asked,
  answered,
  openModule,
  openPlace,
  openSetting,
  openShelf,
  openSubject,
  pickItem,
  type Session,
  stayAt,
} from "@/lib/builder/session";
import { stopSettings } from "@/lib/builder/stop-settings";
import { placeIfNot } from "@/lib/builder/waits";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { ChangeButtons, ChangeTiles } from "./change-list";
import { CompareQuestion, SubjectQuestion } from "./check-question";
import { PickQuestion } from "./pick-question";
import { SettingQuestion } from "./setting-question";
import { StopPanel } from "./stop-panel";
import { WaitEnoughQuestion, WaitForQuestion, WaitIfNotQuestion, WaitTimeQuestion } from "./wait-questions";

interface QuestionBodyProps {
  session: Session;
  asked: Asked;
  catalog: BuilderCatalog;
  names: ThingNames;
  stops: readonly Stop[];
  isSearching: boolean;
  isWorthAsking: (field: ConfigField) => boolean;
  onChange: (next: Session) => void;
  onLook: (nodeId: string, fieldId: string) => void;
  startSettings?: ReactNode;
}

/** The answers to the question on screen. */
export function QuestionBody({
  session,
  asked,
  catalog,
  names,
  stops,
  isSearching,
  isWorthAsking,
  onChange,
  onLook,
  startSettings,
}: QuestionBodyProps) {
  const { tree } = session;
  if (asked.ask === "pick") {
    const { target } = asked;
    // Offered with the first question only: further in, a person has already said what they are after.
    const isFirst = session.cursor.at !== "browse" || session.cursor.shelf === null;
    const canPrepare = isFirst && !isSearching && target.pick === "action" && target.replaces === undefined;
    return (
      <div className="flex flex-col gap-4">
        <PickQuestion
          asked={asked}
          catalog={catalog}
          isSearching={isSearching}
          onShelf={(shelf) => onChange(openShelf(session, asked, shelf))}
          onModule={(module) => onChange(openModule(session, asked, module))}
          onItem={(item) => onChange(pickItem(session, asked, item, catalog, isWorthAsking))}
        />
        {canPrepare && <ChangeButtons changes={preparations(session, target.place)} onChange={onChange} />}
      </div>
    );
  }
  if (tree === null) {
    throw new Error(`"${asked.ask}" is asked before anything was chosen`);
  }
  const { nodeId } = asked;
  const answer = (next: WorkflowTree) => onChange(answered(session, next, nodeId));
  const change = (fieldId: string) => onChange(openSetting(session, nodeId, fieldId));
  switch (asked.ask) {
    case "setting": {
      const { id } = asked.setting.field;
      return (
        <SettingQuestion
          asked={asked}
          tree={tree}
          catalog={catalog}
          onAnswer={answer}
          onStay={(next) => onChange(stayAt(session, next, nodeId, id))}
          onLook={() => onLook(nodeId, id)}
        />
      );
    }
    case "subject":
      return (
        <SubjectQuestion
          asked={asked}
          tree={tree}
          catalog={catalog}
          onAnswer={(next) => onChange(stayAt(session, next, nodeId, String(asked.index)))}
        />
      );
    case "compare":
      return (
        <CompareQuestion
          asked={asked}
          tree={tree}
          catalog={catalog}
          onAnswer={answer}
          onSubject={() => onChange(openSubject(session, nodeId, asked.index))}
        />
      );
    case "waitFor":
      return <WaitForQuestion nodeId={nodeId} tree={tree} onSetting={change} />;
    case "waitTime":
      return <WaitTimeQuestion nodeId={nodeId} tree={tree} onAnswer={answer} />;
    case "waitEnough":
      return <WaitEnoughQuestion nodeId={nodeId} tree={tree} catalog={catalog} onAnswer={answer} />;
    case "waitIfNot":
      return (
        <WaitIfNotQuestion
          nodeId={nodeId}
          tree={tree}
          onAnswer={(next) => {
            const place = placeIfNot(next, nodeId);
            onChange(place?.index === 0 ? openPlace(session, next, place) : answered(session, next, nodeId));
          }}
        />
      );
    case "fit":
      return <ChangeTiles changes={fits(session, nodeId)} onChange={onChange} />;
    case "stop": {
      const stop = stops.find((candidate) => candidate.nodeId === nodeId);
      const changes = (asked.isFinished ? finishedChanges : stopChanges)(session, nodeId, catalog);
      return (
        <div className="flex flex-col gap-5">
          {stop && (
            <StopPanel label={stop.label} settings={stopSettings(tree, stop, catalog, names)} onSetting={change} />
          )}
          {nodeId === tree.trigger.id && startSettings}
          <ChangeTiles changes={changes} onChange={onChange} />
        </div>
      );
    }
  }
}
