import { type EngineScope, isEngineScope } from "@woofx3/api/api-keys";

/** `full` can hand out every other access, so whoever has it can do anything. */
export type ScopeAccess = "view" | "change" | "full";

export interface ScopeCopy {
  /** The part of the engine it is about; scopes of one area are listed together. */
  area: string;
  access: ScopeAccess;
  /** What it allows, as the end of "This key can …". */
  allows: string;
}

/** Every scope in the order people read them. A scope the engine gains fails the type check here until it has words. */
const SCOPE_COPY: Record<EngineScope, ScopeCopy> = {
  "stream:read": { area: "Stream", access: "view", allows: "see status, sessions, events and who is in chat" },
  "stream:control": {
    area: "Stream",
    access: "change",
    allows: "trigger alerts, run commands, send chat, make clips and change the title",
  },
  "chat:moderate": {
    area: "Chat moderation",
    access: "change",
    allows: "ban and time out viewers, pin messages, and see and change chat rules",
  },
  "automation:read": { area: "Alerts and commands", access: "view", allows: "see your alerts, commands and groups" },
  "automation:write": {
    area: "Alerts and commands",
    access: "change",
    allows: "add, change and delete alerts, commands and groups",
  },
  "scenes:read": { area: "Scenes", access: "view", allows: "see your scenes, alert designs and widgets" },
  "scenes:write": {
    area: "Scenes",
    access: "change",
    allows: "change scenes and alert designs, and get your overlay links",
  },
  "files:read": { area: "Files", access: "view", allows: "see your uploaded files and folders" },
  "files:write": { area: "Files", access: "change", allows: "upload, change and delete files and folders" },
  "data:read": { area: "Saved data", access: "view", allows: "see databases, viewers and dashboard settings" },
  "data:write": { area: "Saved data", access: "change", allows: "change databases, viewers and dashboard settings" },
  "modules:read": {
    area: "Modules",
    access: "view",
    allows: "see installed modules, their settings and the marketplace",
  },
  "modules:write": { area: "Modules", access: "change", allows: "install, set up and remove modules" },
  "logs:read": { area: "Logs", access: "view", allows: "read and download the engine's logs" },
  "engine:read": { area: "Engine", access: "view", allows: "see its version, features and linked accounts" },
  "engine:admin": {
    area: "Engine",
    access: "change",
    allows: "change storage, linked accounts and backups",
  },
  "clients:admin": {
    area: "Keys and sign-ins",
    access: "full",
    allows: "create and revoke API keys, and approve sign-ins",
  },
};

export const FULL_ACCESS_WARNING =
  "This can create keys with any access and approve sign-ins, so it's the same as full access to your engine.";

const ORDERED_SCOPES = Object.keys(SCOPE_COPY) as EngineScope[];

export interface ScopeArea {
  area: string;
  scopes: Array<{ scope: EngineScope; copy: ScopeCopy }>;
}

/** Every scope under its area, in reading order. */
export const SCOPE_AREAS: readonly ScopeArea[] = [
  ...new Set(ORDERED_SCOPES.map((scope) => SCOPE_COPY[scope].area)),
].map((area) => ({
  area,
  scopes: ORDERED_SCOPES.filter((scope) => SCOPE_COPY[scope].area === area).map((scope) => ({
    scope,
    copy: SCOPE_COPY[scope],
  })),
}));

/** What a new key starts with: seeing everything, changing nothing. */
export const DEFAULT_SCOPES: readonly EngineScope[] = ORDERED_SCOPES.filter(
  (scope) => SCOPE_COPY[scope].access === "view"
);

/** The words for a scope; null for one a newer engine has and this build does not know. */
export function scopeCopy(scope: string): ScopeCopy | null {
  return isEngineScope(scope) ? SCOPE_COPY[scope] : null;
}

const ACCESS_WORDS: Record<ScopeAccess, string> = { view: "view", change: "change", full: "full access" };

/** A scope in a few words, such as "Stream: view". A scope this build does not know reads as its own name. */
export function scopeLabel(scope: string): string {
  const copy = scopeCopy(scope);
  return copy === null ? scope : `${copy.area}: ${ACCESS_WORDS[copy.access]}`;
}

export function grantsFullAccess(scopes: readonly string[]): boolean {
  return scopes.some((scope) => scopeCopy(scope)?.access === "full");
}
