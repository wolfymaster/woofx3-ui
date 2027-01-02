import { v } from "convex/values";

// The shapes of @woofx3/api/module-removal, as Convex checks them.

/** Absent from an engine without the `modules.removal` capability, and for an item that waits for nothing. */
export const waitingForField = v.optional(v.array(v.object({ moduleId: v.string(), name: v.string() })));

const itemType = v.union(v.literal("workflow"), v.literal("command"));

export const moduleItemField = v.object({ type: itemType, id: v.string() });

export const removalAnswersField = v.object({
  decisions: v.array(
    v.object({
      type: itemType,
      id: v.string(),
      action: v.union(v.literal("keep"), v.literal("keep_without_steps"), v.literal("remove")),
    })
  ),
  deleteSavedData: v.boolean(),
});
