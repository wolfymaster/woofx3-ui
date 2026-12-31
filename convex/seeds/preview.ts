import { internalMutation } from "../_generated/server";
import { logger } from "../logger";
import { seedDefaultSetupPlatforms } from "../setupPlatforms";
import { seedMissingTierPlans } from "./plans";

/**
 * Seeds a pull request's preview deployment with the product data the app
 * cannot run without. A preview deployment starts with empty tables, and
 * production's rows were added by hand with `bunx convex run`, so without this
 * a preview cannot get through onboarding.
 *
 * `.github/workflows/preview.yml` runs it after every preview deploy through
 * `bunx convex deploy --preview-run seeds/preview:default`. Every seed called
 * here must therefore be idempotent and must leave rows it did not create
 * alone. Add a seed here whenever a feature depends on a table that only
 * operators fill.
 *
 * Only data that is safe to hold in the repository belongs here. Secrets, such
 * as the OAuth apps in `integrationCredentials`, are not seeded.
 */
export default internalMutation({
  args: {},
  handler: async (ctx): Promise<{ setupPlatforms: string[]; plans: string[] }> => {
    const setupPlatforms = await seedDefaultSetupPlatforms(ctx);
    const plans = await seedMissingTierPlans(ctx, "preview-seed");
    for (const key of ["alerts.newBuilder", "modules.keepOrRemove"]) {
      const flag = await ctx.db
        .query("featureFlags")
        .filter((q) => q.eq(q.field("key"), key))
        .first();
      if (flag) {
        await ctx.db.delete(flag._id);
      }
      await ctx.db.insert("featureFlags", {
        key,
        description: "Preview check",
        owner: "preview",
        removeBy: "2027-01-31",
        state: "on",
        updatedAt: Date.now(),
        updatedBy: "preview-seed",
      });
    }
    logger.info("preview seed", { setupPlatforms, plans });
    return { setupPlatforms, plans };
  },
});
