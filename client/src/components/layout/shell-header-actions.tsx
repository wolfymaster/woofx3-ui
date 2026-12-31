import { Search } from "lucide-react";
import { useCallback } from "react";
import { Link } from "wouter";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuthActions, useConvexUser } from "@/hooks/use-convex-auth";
import { useIsInstanceAdmin } from "@/hooks/use-instance-role";
import { IS_DESKTOP } from "@/lib/desktop";
import { shortcutModifierLabel } from "@/lib/shortcut-modifier";
import { $commandPaletteOpen } from "@/lib/stores";
import { EngineMenuSection } from "./engine-menu";
import type { NavSection } from "./nav-config";
import { NotificationsMenu } from "./notifications-menu";
import { ThemeMenuSub } from "./theme-menu";

interface ShellHeaderActionsProps {
  /** Sections of the menu that this frame offers in the account menu; empty when it has them elsewhere. */
  sections: NavSection[];
}

function AccountMenu({ sections }: ShellHeaderActionsProps) {
  const { user } = useConvexUser();
  const { signOut } = useAuthActions();
  const isAdmin = useIsInstanceAdmin() ?? false;

  const displayName = user?.name || "User";
  const initials = displayName
    .split(" ")
    .map((n: string) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-9 w-9 rounded-full p-0" data-testid="button-user-menu">
          <Avatar className="h-8 w-8">
            <AvatarImage src={user?.image} />
            <AvatarFallback className="bg-muted text-muted-foreground text-xs font-medium">{initials}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col space-y-1">
            <p className="text-sm font-medium">{displayName}</p>
            <p className="text-xs text-muted-foreground">{user?.email || ""}</p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <EngineMenuSection />
        <DropdownMenuSeparator />
        <ThemeMenuSub />
        <DropdownMenuSeparator />
        {IS_DESKTOP && (
          <DropdownMenuItem asChild>
            <Link href="/settings/profile" data-testid="menu-your-settings">
              Your settings
            </Link>
          </DropdownMenuItem>
        )}
        {sections.map((section) => (
          <DropdownMenuItem key={section.id} asChild>
            <Link href={section.href} data-testid={`menu-${section.id}`}>
              {section.label}
            </Link>
          </DropdownMenuItem>
        ))}
        {IS_DESKTOP && sections.length === 0 && (
          <>
            <DropdownMenuItem asChild>
              <Link href="/team">Team Settings</Link>
            </DropdownMenuItem>
            {isAdmin && (
              <DropdownMenuItem asChild>
                <Link href="/admin">Admin</Link>
              </DropdownMenuItem>
            )}
          </>
        )}
        {!IS_DESKTOP && (
          <DropdownMenuItem asChild>
            <Link href="/account" data-testid="menu-account">
              Account
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => signOut()} className="text-destructive focus:text-destructive">
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The right end of the hosted app's header: quick actions, notifications and the account menu. */
export function ShellHeaderActions({ sections }: ShellHeaderActionsProps) {
  const openCommandPalette = useCallback(() => {
    $commandPaletteOpen.set(true);
  }, []);

  return (
    <>
      <Button
        variant="outline"
        className="hidden xl:flex items-center gap-2 text-muted-foreground w-48 justify-start bg-background/50"
        onClick={openCommandPalette}
        data-testid="button-command-palette"
      >
        <Search className="h-4 w-4" />
        <span className="flex-1 text-left text-xs">Quick actions...</span>
        <kbd className="pointer-events-none flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-system-mono text-[10px] font-medium text-muted-foreground">
          {shortcutModifierLabel(navigator.userAgent)}
          <span>K</span>
        </kbd>
      </Button>

      <NotificationsMenu />

      <AccountMenu sections={sections} />
    </>
  );
}
