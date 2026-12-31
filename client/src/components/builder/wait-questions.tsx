import { useState } from "react";
import { DurationInput } from "@/components/flow/duration-input";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BuilderCatalog } from "@/lib/builder/catalog";
import { stepOf } from "@/lib/builder/settings";
import {
  enoughOf,
  type IfNot,
  ifNotChoices,
  ifNotOf,
  setEnough,
  setIfNot,
  WAIT_SETTINGS,
  waitForTime,
} from "@/lib/builder/waits";
import {
  DEFAULT_DELAY_MS,
  DEFAULT_TIMEOUT,
  DELAY_BOUNDS,
  type DurationUnit,
  isDelayWait,
  parseGoDuration,
  TIMEOUT_BOUNDS,
} from "@/lib/wait-config";
import { thresholdProblem, type WaitHowMany } from "@/lib/wait-event";
import type { WorkflowTree } from "@/lib/workflow-tree";
import { AnswerForm } from "./answer-form";
import { AnswerTiles } from "./pick-question";

interface WaitQuestionProps {
  nodeId: string;
  tree: WorkflowTree;
  onAnswer: (tree: WorkflowTree) => void;
}

const UNITS: readonly DurationUnit[] = ["seconds", "minutes", "hours"];

export function WaitForQuestion({
  nodeId,
  tree,
  onSetting,
}: Omit<WaitQuestionProps, "onAnswer"> & {
  onSetting: (fieldId: string) => void;
}) {
  const wait = waitOf(tree, nodeId);
  const isTime = isDelayWait(wait);
  return (
    <AnswerTiles
      empty=""
      answers={[
        {
          id: "time",
          label: "A set time",
          note: "Such as 5 seconds",
          icon: "timer",
          isChosen: isTime,
          onChoose: () => onSetting(WAIT_SETTINGS.time),
        },
        {
          id: "event",
          label: "Something to happen",
          note: "Such as someone answering in chat",
          icon: "bell",
          isChosen: !isTime && wait.event !== "",
          onChoose: () => onSetting(WAIT_SETTINGS.event),
        },
      ]}
    />
  );
}

export function WaitTimeQuestion({ nodeId, tree, onAnswer }: WaitQuestionProps) {
  const wait = waitOf(tree, nodeId);
  const [durationMs, setDurationMs] = useState(isDelayWait(wait) ? wait.durationMs : DEFAULT_DELAY_MS);
  return (
    <AnswerForm onUse={() => onAnswer(waitForTime(tree, nodeId, durationMs))}>
      <DurationInput
        id="wait-time"
        label="How long"
        valueMs={durationMs}
        units={UNITS}
        bounds={DELAY_BOUNDS}
        onChange={setDurationMs}
      />
    </AnswerForm>
  );
}

const HOW_SAID: Record<WaitHowMany, { label: string; note?: string }> = {
  first: { label: "The first time" },
  count: { label: "After it happens several times" },
  sum: { label: "When it adds up", note: "Such as 1,000 bits between everyone" },
  threshold: { label: "When one is big enough" },
};

export function WaitEnoughQuestion({
  nodeId,
  tree,
  catalog,
  onAnswer,
}: WaitQuestionProps & { catalog: BuilderCatalog }) {
  const saved = enoughOf(tree, nodeId, catalog);
  const [how, setHow] = useState<WaitHowMany>(saved.how);
  // Each way of counting starts at its own usual amount, which the core knows.
  const fresh = how === saved.how ? saved : enoughOf(setEnough(tree, nodeId, { how }, catalog), nodeId, catalog);
  const [typed, setTyped] = useState<string | null>(null);
  const [field, setField] = useState<string | undefined>();
  const target = typed === null ? fresh.target : typed.trim() === "" ? Number.NaN : Number(typed);
  const problem = target === undefined ? null : thresholdProblem(how, target);

  const choose = (next: WaitHowMany) => {
    if (next === "first") {
      onAnswer(setEnough(tree, nodeId, { how: next }, catalog));
      return;
    }
    setHow(next);
    setTyped(null);
  };
  return (
    <div className="flex flex-col gap-5">
      <AnswerTiles
        empty=""
        answers={saved.offered.map((choice) => ({
          id: choice,
          ...HOW_SAID[choice],
          isChosen: choice === how,
          onChoose: () => choose(choice),
        }))}
      />
      {how !== "first" && (
        <AnswerForm
          problem={typed === null ? null : problem}
          canUse={problem === null}
          onUse={() => onAnswer(setEnough(tree, nodeId, { how, target, field: field ?? fresh.field }, catalog))}
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <Input
              type="number"
              inputMode="decimal"
              step="any"
              value={typed ?? String(fresh.target ?? "")}
              onChange={(event) => setTyped(event.target.value)}
              aria-label={how === "count" ? "How many times" : "How much"}
              className="h-12 w-32 text-lg md:text-lg"
              data-testid="answer-number-0"
            />
            {how === "count" ? (
              <span className="text-muted-foreground">times</span>
            ) : (
              fresh.amounts.length > 1 && (
                <Select value={field ?? fresh.field} onValueChange={setField}>
                  <SelectTrigger className="h-12 w-56 text-base" aria-label="Of what">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fresh.amounts.map((amount) => (
                      <SelectItem key={amount.field} value={amount.field}>
                        {amount.label ?? amount.path}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )
            )}
          </div>
        </AnswerForm>
      )}
    </div>
  );
}

const IF_NOT_SAID: Record<IfNot, { label: string; note: string }> = {
  keepWaiting: { label: "Keep waiting", note: "However long it takes" },
  stop: { label: "Stop here", note: "Nothing after this happens" },
  carryOn: { label: "Carry on anyway", note: "What comes next still happens" },
  somethingElse: { label: "Do something else instead", note: "You choose what" },
};

export function WaitIfNotQuestion({ nodeId, tree, onAnswer }: WaitQuestionProps) {
  const [choice, setChoice] = useState<IfNot>(() => ifNotOf(tree, nodeId));
  const wait = waitOf(tree, nodeId);
  const limit = isDelayWait(wait) ? undefined : wait.timeout;
  const [timeoutMs, setTimeoutMs] = useState(() => parseGoDuration(String(limit ?? DEFAULT_TIMEOUT)));

  const choose = (next: IfNot) => {
    if (next === "keepWaiting") {
      onAnswer(setIfNot(tree, nodeId, next));
      return;
    }
    setChoice(next);
  };
  return (
    <div className="flex flex-col gap-5">
      <AnswerTiles
        empty=""
        answers={ifNotChoices(tree, nodeId).map((option) => ({
          id: option,
          ...IF_NOT_SAID[option],
          isChosen: option === choice,
          onChoose: () => choose(option),
        }))}
      />
      {choice !== "keepWaiting" && (
        <AnswerForm onUse={() => onAnswer(setIfNot(tree, nodeId, choice, timeoutMs ?? undefined))}>
          <div className="flex flex-col gap-2">
            <span className="font-medium">After how long?</span>
            <DurationInput
              id="wait-limit"
              label="After how long"
              valueMs={timeoutMs}
              units={UNITS}
              bounds={TIMEOUT_BOUNDS}
              onChange={setTimeoutMs}
            />
          </div>
        </AnswerForm>
      )}
    </div>
  );
}

function waitOf(tree: WorkflowTree, nodeId: string) {
  const step = stepOf(tree, nodeId);
  if (step.type !== "wait") {
    throw new Error(`${nodeId} is not a wait`);
  }
  return step.wait;
}
