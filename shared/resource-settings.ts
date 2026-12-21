/**
 * The first number setting of a resource kind's create/edit form that is outside the
 * `min`/`max` its manifest declares, in the streamer's words; null when all are fine.
 * Unset values pass: required-ness is the form's concern and the engine applies defaults.
 *
 * Runs in the form and again before Convex hands the settings to the engine, so a
 * client that skips the form cannot store a value the form would have refused.
 */
export function numberSettingsProblem(schema: readonly unknown[], settings: Record<string, unknown>): string | null {
  for (const entry of schema) {
    if (typeof entry !== "object" || entry === null) {
      continue;
    }
    const { id, label, type, min, max } = entry as Record<string, unknown>;
    if (type !== "number" || typeof id !== "string") {
      continue;
    }
    const value = settings[id];
    if (value === undefined || value === null || value === "") {
      continue;
    }
    const name = typeof label === "string" ? label : id;
    const amount = typeof value === "string" ? Number(value) : value;
    if (typeof amount !== "number" || !Number.isFinite(amount)) {
      return `${name} must be a number.`;
    }
    const lowest = typeof min === "number" ? min : undefined;
    const highest = typeof max === "number" ? max : undefined;
    if ((lowest !== undefined && amount < lowest) || (highest !== undefined && amount > highest)) {
      return `${name} must be ${boundsText(lowest, highest)}.`;
    }
  }
  return null;
}

function boundsText(lowest: number | undefined, highest: number | undefined): string {
  if (lowest !== undefined && highest !== undefined) {
    return `between ${lowest} and ${highest}`;
  }
  return lowest !== undefined ? `${lowest} or more` : `${highest} or less`;
}
