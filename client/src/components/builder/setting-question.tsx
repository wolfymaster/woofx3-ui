import type { ConditionOperator } from "@woofx3/api";
import type { ConfigField } from "@woofx3/api/ui-schema";
import { useRef, useState } from "react";
import { AlertLayoutPreview } from "@/components/alerts/alert-layout-preview";
import { ConfigurationForm, type FieldDescriptor } from "@/components/common/configuration-form";
import { configFieldRenderers } from "@/components/common/field-renderers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { MakeResourceDialog } from "@/components/workflows/custom-field-renderers";
import { useListedAnswers } from "@/hooks/use-listed-answers";
import {
  isEmptySetting,
  isWholeReference,
  settingProblem,
  variablesForSetting,
  variableUse,
} from "@/lib/action-settings";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { type Findable, findables, lookUp } from "@/lib/builder/lookups";
import { type Detail, detailsBefore, fromWords, inWords } from "@/lib/builder/scope";
import type { Asked } from "@/lib/builder/session";
import { type Answer, answerSetting, type Setting, stepOf } from "@/lib/builder/settings";
import { anyText } from "@/lib/builder/stop-settings";
import { operatorChoices } from "@/lib/condition-builder";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { AnswerForm } from "./answer-form";
import { DetailChips } from "./detail-chips";
import { AnswerTiles, type ShownAnswer } from "./pick-question";

interface SettingQuestionProps {
  asked: Extract<Asked, { ask: "setting" }>;
  tree: WorkflowTree;
  catalog: BuilderCatalog;
  onAnswer: (tree: WorkflowTree) => void;
  /** The tree changed but the question is not answered yet. */
  onStay: (tree: WorkflowTree) => void;
  /** Opens the alert editor on this setting. */
  onLook: () => void;
}

/** One setting of a stop: picked where its answers are listed, typed where they are not. */
export function SettingQuestion({ asked, tree, catalog, onAnswer, onStay, onLook }: SettingQuestionProps) {
  const { nodeId, setting } = asked;
  const { field, value } = setting;
  const listed = useListedAnswers(field);
  const narrows = setting.operator !== undefined;
  // An event is narrowed down before anything has happened, so there is nothing to answer with yet.
  const isStep = !narrows && nodeId !== tree.trigger.id && stepOf(tree, nodeId).type === "action";
  const use = isStep ? variableUse(field) : "none";
  const details = isStep ? detailsBefore(tree, nodeId, catalog) : [];

  const answer = (next: Answer) => onAnswer(answerSetting(tree, nodeId, field.id, next, catalog));
  const without = withoutAnswer(setting, narrows, answer);
  const find = (findable: Findable) => {
    const found = lookUp(tree, nodeId, findable);
    onAnswer(answerSetting(found.tree, nodeId, field.id, { value: found.ref }, catalog));
  };
  if (field.type === "layout") {
    return <LookQuestion value={value} onLook={onLook} onKeep={() => answer({ value })} />;
  }
  const chips = use === "replace" && (
    <DetailChips
      lead="Or use"
      details={detailsFor(field, details)}
      findables={findables(catalog)}
      chosen={value}
      onDetail={(detail) => answer({ value: detail.ref })}
      onFind={find}
    />
  );
  const typesText = use === "insert" || (field.type === "text" && listed === null);
  const text = typesText && (
    <TextAnswer
      setting={setting}
      details={details}
      findables={use === "insert" ? findables(catalog) : []}
      onUse={(next) => answer({ value: next })}
      onFind={(findable, draft) => {
        const found = lookUp(tree, nodeId, findable);
        const next = `${draft}${draft === "" || draft.endsWith(" ") ? "" : " "}${found.ref}`;
        onStay(answerSetting(found.tree, nodeId, field.id, { value: next }, catalog));
      }}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      {field.description && <p className="max-w-2xl text-muted-foreground">{field.description}</p>}
      {listed ? (
        <ListedQuestion setting={setting} listed={listed} without={without} onAnswer={answer} />
      ) : field.type === "toggle" ? (
        <AnswerTiles answers={yesOrNo(value, answer)} empty="" />
      ) : (
        !typesText && (
          <TypedQuestion
            setting={setting}
            narrows={narrows}
            values={isStep ? parametersOf(tree, nodeId) : {}}
            details={details}
            onAnswer={answer}
          />
        )
      )}
      {text}
      {chips}
      {without && !listed && (
        <Button variant="outline" className="self-start" onClick={without.onChoose} data-testid="answer-without">
          {without.label}
        </Button>
      )}
    </div>
  );
}

/** What an alert looks like is made in the alert editor. Here it is only shown. */
function LookQuestion({ value, onLook, onKeep }: { value: unknown; onLook: () => void; onKeep: () => void }) {
  if (isEmptySetting(value)) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="max-w-2xl text-muted-foreground">You make it in the alert editor, then come back here.</p>
        <Button size="lg" onClick={onLook} data-testid="answer-look">
          Open the alert editor
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-end gap-4">
      <AlertLayoutPreview layout={value} className="w-72" />
      <div className="flex flex-wrap gap-2">
        <Button size="lg" onClick={onKeep} data-testid="answer-keep-look">
          Use this
        </Button>
        <Button size="lg" variant="outline" onClick={onLook} data-testid="answer-look">
          Change it in the alert editor
        </Button>
      </div>
    </div>
  );
}

/** The way out of a setting that needs no answer: anything goes, or it is left out. */
function withoutAnswer(
  { field, operator, value }: Setting,
  narrows: boolean,
  answer: (next: Answer) => void
): ShownAnswer | undefined {
  if (field.required) {
    return undefined;
  }
  if (narrows) {
    const label = anyText(field);
    return {
      id: "any",
      label: label.charAt(0).toUpperCase() + label.slice(1),
      isChosen: operator === null,
      onChoose: () => answer({ any: true }),
    };
  }
  return field.type === "toggle"
    ? undefined
    : {
        id: "none",
        label: "Leave it out",
        isChosen: isEmptySetting(value),
        onChoose: () => answer({ value: undefined }),
      };
}

function detailsFor(field: ConfigField, details: readonly Detail[]): Detail[] {
  const fitting = new Set(
    variablesForSetting(
      field,
      details.map(({ ref, label, group, kind }) => ({ value: ref, label, group, type: kind }))
    ).map((variable) => variable.value)
  );
  return details.filter((detail) => fitting.has(detail.ref));
}

function parametersOf(tree: WorkflowTree, nodeId: string): Record<string, unknown> {
  const step = stepOf(tree, nodeId);
  return step.type === "action" ? step.parameters : {};
}

function yesOrNo(value: unknown, answer: (next: Answer) => void): ShownAnswer[] {
  return [true, false].map((choice) => ({
    id: String(choice),
    label: choice ? "Yes" : "No",
    isChosen: value === choice,
    onChoose: () => answer({ value: choice }),
  }));
}

function ListedQuestion({
  setting: { field, value, several },
  listed: { answers, problem, reload, maker },
  without,
  onAnswer,
}: {
  setting: Setting;
  listed: NonNullable<ReturnType<typeof useListedAnswers>>;
  without: ShownAnswer | undefined;
  onAnswer: (answer: Answer) => void;
}) {
  const saved = [value].flat().filter((entry) => typeof entry === "string");
  const [picked, setPicked] = useState<readonly string[] | null>(() => (saved.length > 1 ? saved : null));
  const [isMaking, setIsMaking] = useState(false);

  if (answers === undefined) {
    return <p className="text-muted-foreground">Loading…</p>;
  }
  const choose = (entry: string) => {
    if (picked === null) {
      onAnswer({ value: entry });
      return;
    }
    setPicked(picked.includes(entry) ? picked.filter((other) => other !== entry) : [...picked, entry]);
  };
  // A module can list "any" among its own answers, which is the same as leaving it open.
  const offered = without || picked ? answers.filter((option) => option.value !== "") : answers;
  const shown: ShownAnswer[] = offered.map((option) => ({
    id: option.value,
    label: option.label,
    ...(option.group ? { note: option.group } : {}),
    isChosen: (picked ?? saved).includes(option.value),
    onChoose: () => choose(option.value),
  }));
  const extra: ShownAnswer[] = picked
    ? []
    : [
        ...(without ? [without] : []),
        ...(maker
          ? [{ id: "make-new", label: "Make a new one", icon: "plus", onChoose: () => setIsMaking(true) }]
          : []),
      ];
  return (
    <div className="flex flex-col gap-3">
      {problem && (
        <p className="flex items-center gap-2 text-sm text-destructive" role="alert">
          {problem}
          <Button variant="outline" size="sm" onClick={reload}>
            Try again
          </Button>
        </p>
      )}
      <AnswerTiles answers={[...extra, ...shown]} empty={problem ? "" : "There is nothing to pick yet."} />
      {several && offered.length > 1 && picked === null && (
        <Button variant="outline" className="self-start" onClick={() => setPicked(saved)} data-testid="answer-several">
          Pick several
        </Button>
      )}
      {picked && (
        <Button
          size="lg"
          className="self-start"
          disabled={picked.length === 0}
          onClick={() => onAnswer({ value: picked })}
          data-testid="answer-use-several"
        >
          {picked.length === 0
            ? "Pick at least one"
            : picked.length === 1
              ? "Use this one"
              : `Use these ${picked.length}`}
        </Button>
      )}
      {isMaking && maker && (
        <MakeResourceDialog
          maker={maker}
          name={field.label}
          onClose={() => setIsMaking(false)}
          onMade={(made) => onAnswer({ value: made.canonicalId })}
        />
      )}
    </div>
  );
}

/** Past this many characters a text is written over several lines. */
const ONE_LINE = 60;

function TextAnswer({
  setting: { field, value },
  details,
  findables: found,
  onUse,
  onFind,
}: {
  setting: Setting;
  details: readonly Detail[];
  findables: readonly Findable[];
  onUse: (value: string) => void;
  onFind: (findable: Findable, draft: string) => void;
}) {
  const start = value ?? field.defaultValue;
  const [draft, setDraft] = useState(() => (typeof start === "string" ? String(inWords(start, details)) : ""));
  const box = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const isLong = details.length > 0 || draft.length > ONE_LINE;
  const insert = ({ label }: Detail) => {
    const at = box.current?.selectionStart ?? draft.length;
    const end = box.current?.selectionEnd ?? at;
    const before = draft.slice(0, at);
    const words = `${before === "" || /\s$/.test(before) ? "" : " "}{${label}}`;
    setDraft(`${before}${words}${draft.slice(end)}`);
    box.current?.focus();
  };
  const Box = isLong ? Textarea : Input;
  return (
    <AnswerForm canUse={!field.required || draft.trim() !== ""} onUse={() => onUse(fromWords(draft, details))}>
      <Box
        ref={box}
        value={draft}
        onChange={(event: { target: { value: string } }) => setDraft(event.target.value)}
        placeholder={field.placeholder}
        aria-label={field.label}
        className="min-h-12 text-base md:text-base"
        autoFocus
        data-testid="answer-text"
      />
      <DetailChips
        lead="Add"
        details={details}
        findables={found}
        onDetail={insert}
        onFind={(findable) => onFind(findable, fromWords(draft, details))}
      />
    </AnswerForm>
  );
}

/** Anything that is neither picked from a list nor plain text, each with the control its type has everywhere. */
function TypedQuestion({
  setting,
  narrows,
  values,
  details,
  onAnswer,
}: {
  setting: Setting;
  narrows: boolean;
  values: Record<string, unknown>;
  details: readonly Detail[];
  onAnswer: (answer: Answer) => void;
}) {
  const { field, value } = setting;
  // A value taken from what happened is shown by its chip, since no other control can show it.
  const [draft, setDraft] = useState<unknown>(() =>
    isWholeReference(value) ? undefined : (value ?? field.defaultValue)
  );
  if (field.type === "number") {
    return <NumberQuestion setting={setting} narrows={narrows} onAnswer={onAnswer} />;
  }
  const problem = settingProblem(field, draft);
  return (
    <AnswerForm
      problem={problem?.kind === "invalid" ? problem.message : null}
      canUse={problem === null}
      onUse={() => onAnswer({ value: draft })}
    >
      <div className="w-full max-w-md">
        <ConfigurationForm
          fields={[{ ...field, description: undefined } as FieldDescriptor]}
          values={{ ...values, [field.id]: draft }}
          onChange={(next) => setDraft(next[field.id])}
          customRenderers={configFieldRenderers}
          availableVariables={[]}
        />
      </div>
    </AnswerForm>
  );
}

const NUMBER_WORDS = new Map(operatorChoices("number").map(({ operator, label }) => [operator, label]));

function NumberQuestion({
  setting: { field, value, operator, comparisons },
  narrows,
  onAnswer,
}: {
  setting: Setting;
  narrows: boolean;
  onAnswer: (answer: Answer) => void;
}) {
  const start = isWholeReference(value) ? undefined : (value ?? field.defaultValue);
  const [compared, setCompared] = useState<ConditionOperator>(operator ?? field.operator ?? comparisons[0] ?? "eq");
  const [typed, setTyped] = useState<readonly [string, string]>(() => {
    const [from, to] = [start].flat();
    return [String(from ?? ""), String(to ?? "")];
  });
  const isRange = compared === "between";
  const amounts = typed.slice(0, isRange ? 2 : 1).map((entry) => (entry.trim() === "" ? undefined : Number(entry)));
  const [min, max] = amounts;
  const isComplete = amounts.every((amount) => amount !== undefined && Number.isFinite(amount));
  const problem = isRange
    ? settingProblem({ ...field, type: "range" }, { type: "range", min, max })
    : settingProblem(field, min);
  const use = () => {
    const next = isRange ? amounts : min;
    onAnswer(narrows ? { value: next, operator: compared } : { value: next });
  };
  const box = (index: 0 | 1, label: string) => (
    <Input
      type="number"
      inputMode="decimal"
      step="any"
      min={field.min}
      max={field.max}
      value={typed[index]}
      onChange={(event) => setTyped(index === 0 ? [event.target.value, typed[1]] : [typed[0], event.target.value])}
      placeholder={index === 0 ? field.placeholder : undefined}
      aria-label={label}
      className="h-12 w-32 text-lg md:text-lg"
      autoFocus={index === 0}
      data-testid={`answer-number-${index}`}
    />
  );
  return (
    <AnswerForm
      problem={isComplete && problem ? problem.message : null}
      canUse={isComplete && problem === null}
      onUse={use}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {comparisons.length > 1 && (
          <Select value={compared} onValueChange={(next) => setCompared(next as ConditionOperator)}>
            <SelectTrigger
              className="h-12 w-44 text-base"
              aria-label="How it should compare"
              data-testid="answer-compare"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {comparisons.map((choice) => (
                <SelectItem key={choice} value={choice}>
                  {NUMBER_WORDS.get(choice) ?? choice}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {box(0, isRange ? "From" : field.label)}
        {isRange && <span className="text-muted-foreground">and</span>}
        {isRange && box(1, "To")}
        {field.unit && <span className="text-muted-foreground">{field.unit}</span>}
      </div>
    </AnswerForm>
  );
}
