import { generateMaintenanceTypes } from "./maintenance/generate";

await Bun.write("convex/lib/maintenance/schema.generated.ts", await generateMaintenanceTypes());
