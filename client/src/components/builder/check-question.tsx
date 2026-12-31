import { useState } from "react";
import { ValueControl } from "@/components/flow/condition-builder";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { findables, lookUp } from "@/lib/builder/lookups";
import { detailsBefore } from "@/lib/builder/scope";
import type { Asked } from "@/lib/builder/session";
import { answerCheck, removeCheck, stepOf } from "@/lib/builder/settings";
import { isBlankCheck } from "@/lib/builder/tree-reading";
import {
  conditionForField,
  isValuelessOperator,
  operatorChoices,
  selectedOperator,
  withOperator,
} from "@/lib/condition-builder";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { AnswerForm } from "./answer-form";
import { AnswerTiles, type ShownAnswer } from "./pick-question";

interface SubjectQuestionProps {
  asked: Extract<Asked, { ask: "subject" }>;
  tree: WorkflowTree;
  catalog: BuilderCatalog;
  onAnswer: (tree: WorkflowTree) => void;
}

/** What a check looks at: something the alert already knows, or something to look up first. */
export function SubjectQuestion({ asked: { nodeId, index }, tree, catalog, onAnswer }: SubjectQuestionProps) {
  const details = detailsBefore(tree, nodeId, catalog);
  const named = details.filter((detail) => detail.named);
  const canFind = findables(catalog);
  const [showsAll, setShowsAll] = useState(named.length + canFind.length === 0);
  const lookAt = (from: WorkflowTree, ref: string) =>
    onAnswer(answerCheck(from, nodeId, index, { field: ref, operator: "eq" }, catalog));

  const answers: ShownAnswer[] = [
    ...(showsAll ? details : named).map((detail) => ({
      id: detail.ref,
      label: capital(detail.label),
      ...(detail.description ? { note: detail.description } : {}),
      onChoose: () => lookAt(tree, detail.ref),
    })),
    ...canFind.map((findable) => ({
      id: `${findable.item.row.id} ${findable.path}`,
      label: capital(findable.label),
      note: findable.item.module.name,
      onChoose: () => {
        const found = lookUp(tree, nodeId, findable);
        lookAt(found.tree, found.ref);
      },
    })),
  ];
  return (
    <div className="flex flex-col items-start gap-3 [&>*]:max-w-full">
      <div className="w-full">
        <AnswerTiles answers={answers} empty="What starts this tells nothing to check." />
      </div>
      {!showsAll && named.length < details.length && (
        <Button variant="outline" onClick={() => setShowsAll(true)} data-testid="more-details">
          More details
        </Button>
      )}
      <RemoveCheck nodeId={nodeId} index={index} tree={tree} catalog={catalog} onAnswer={onAnswer} />
    </div>
  );
}

interface CompareQuestionProps {
  asked: Extract<Asked, { ask: "compare" }>;
  tree: WorkflowTree;
  catalog: BuilderCatalog;
  onAnswer: (tree: WorkflowTree) => void;
  onSubject: () => void;
}

/** What a check compares with. A yes or no is one press; anything else is put together first. */
export function CompareQuestion({ asked, tree, catalog, onAnswer, onSubject }: CompareQuestionProps) {
  const { nodeId, index, check, detail } = asked;
  const [draft, setDraft] = useState(() => (isBlankCheck(check) ? conditionForField(detail) : check));
  const use = (next: typeof draft) => onAnswer(answerCheck(tree, nodeId, index, next, catalog));
  const isYesOrNo = detail.kind === "boolean";
  const chosen = selectedOperator(detail.kind, draft);
  const values = [draft.value].flat();
  const isComplete =
    isValuelessOperator(draft.operator) ||
    (values.length > 0 && values.every((value) => value !== undefined && value !== ""));

  return (
    <div className="flex flex-col items-start gap-5">
      {isYesOrNo ? (
        <div className="w-full">
          <AnswerTiles
            empty=""
            answers={[true, false].map((value) => ({
              id: String(value),
              label: value ? "It is true" : "It isn't true",
              ...(detail.whenFalse ? { label: capital(value ? detail.label : detail.whenFalse) } : {}),
              isChosen: check.value === value,
              onChoose: () => use({ field: detail.ref, operator: "eq", value }),
            }))}
          />
        </div>
      ) : (
        <AnswerForm canUse={isComplete} onUse={() => use(draft)}>
          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={chosen?.id}
              onValueChange={(id) => {
                const next = operatorChoices(detail.kind).find((choice) => choice.id === id);
                if (next) {
                  setDraft(withOperator(draft, detail, next));
                }
              }}
            >
              <SelectTrigger className="w-44" aria-label="How it should compare" data-testid="answer-compare">
                <SelectValue placeholder="Compare" />
              </SelectTrigger>
              <SelectContent>
                {operatorChoices(detail.kind).map((choice) => (
                  <SelectItem key={choice.id} value={choice.id}>
                    {choice.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!isValuelessOperator(draft.operator) && (
              <ValueControl index={index} condition={draft} field={detail} onChange={setDraft} />
            )}
          </div>
        </AnswerForm>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={onSubject} data-testid="answer-subject">
          Check something else
        </Button>
        <RemoveCheck nodeId={nodeId} index={index} tree={tree} catalog={catalog} onAnswer={onAnswer} />
      </div>
    </div>
  );
}

/** A condition with several checks can do without one. Its last one goes with the condition. */
function RemoveCheck({
  nodeId,
  index,
  tree,
  catalog,
  onAnswer,
}: Pick<SubjectQuestionProps, "tree" | "catalog" | "onAnswer"> & { nodeId: string; index: number }) {
  const step = stepOf(tree, nodeId);
  if (step.type !== "condition" || step.conditions.length < 2) {
    return null;
  }
  return (
    <Button
      variant="outline"
      onClick={() => onAnswer(removeCheck(tree, nodeId, index, catalog))}
      data-testid="answer-remove-check"
    >
      Leave this one out
    </Button>
  );
}

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
