import { Link } from "wouter";
import { cn } from "@/lib/utils";

export const ALERTS_PATH = "/stream/alerts";
export const ALERTS_ACTIVITY_PATH = `${ALERTS_PATH}/activity`;

const TABS = [
  { href: ALERTS_PATH, label: "My alerts" },
  { href: ALERTS_ACTIVITY_PATH, label: "Activity" },
];

/** The two halves of the Alerts page: what is set up, and what has played. Each has its own address. */
export function AlertsTabs({ current }: { current: string }) {
  return (
    <nav aria-label="Alerts" className="mb-6 flex gap-6 border-b">
      {TABS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className={cn(
            "-mb-px border-b-2 border-transparent pb-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            href === current && "border-primary text-foreground"
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
