import type { newBackend } from "./convexTest.testing";

/** Turns a flag on for everyone, as an operator would for staging. */
export async function turnFlagOn(t: ReturnType<typeof newBackend>, key: string): Promise<void> {
  await t.run(async (ctx) => {
    await ctx.db.insert("featureFlags", {
      key,
      description: "For a test",
      owner: "test",
      removeBy: "2027-03-31",
      state: "on",
      updatedAt: 1,
      updatedBy: "test",
    });
  });
}
