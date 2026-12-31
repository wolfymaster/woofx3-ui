import type { InstalledModule } from "@/engine/types";

export interface LibraryGroup {
  id: "installed" | "uploads" | "builtIn";
  title: string;
  note?: string;
  modules: InstalledModule[];
}

/**
 * What is installed, by where it came from, narrowed to the names that hold
 * `query`. Every group is always there, so an empty one can say what it is for.
 * An item nothing recorded a source for counts as installed.
 */
export function libraryGroups(modules: readonly InstalledModule[], query: string): LibraryGroup[] {
  const wanted = query.trim().toLowerCase();
  const shown = modules
    .filter((module) => module.status === "installed" && module.name.toLowerCase().includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name));
  return [
    {
      id: "installed",
      title: "Installed",
      modules: shown.filter(({ provenance }) => provenance !== "uploaded" && provenance !== "builtIn"),
    },
    {
      id: "uploads",
      title: "Your uploads",
      note: "They go into your woofx3 only. Nobody else can see them.",
      modules: shown.filter(({ provenance }) => provenance === "uploaded"),
    },
    {
      id: "builtIn",
      title: "Comes with woofx3",
      modules: shown.filter(({ provenance }) => provenance === "builtIn"),
    },
  ];
}
