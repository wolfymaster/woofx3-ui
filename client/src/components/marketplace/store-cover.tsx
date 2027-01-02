import type { MarketplaceIconUrls } from "@shared/marketplace-images";
import { useState } from "react";
import { ModuleIconImage } from "@/components/modules/module-image";
import type { StoreCategorySlug } from "@/lib/new-store-route";
import { type StoreItem, storeCategoryLook } from "@/lib/store-category";
import { cn } from "@/lib/utils";

/** The largest an icon is drawn, in CSS pixels: on the cover in the showcase. */
const ICON_SIZE = 256;
const MAX_LINES = 3;

interface StoreIconProps {
  icon: MarketplaceIconUrls | undefined;
  category: StoreCategorySlug;
  className?: string;
}

/** An item's icon, or its category's symbol when it has none or it can't be loaded. */
export function StoreIcon({ icon, category, className }: StoreIconProps) {
  const [broken, setBroken] = useState<string | null>(null);
  const { icon: Glyph, light } = storeCategoryLook(category);
  return (
    <span className={cn("grid aspect-square shrink-0 place-items-center overflow-hidden bg-white", className)}>
      {icon && icon.md !== broken ? (
        <ModuleIconImage icon={icon} displaySize={ICON_SIZE} onError={() => setBroken(icon.md)} />
      ) : (
        <Glyph aria-hidden="true" className="h-[58%] w-[58%]" style={{ color: light }} strokeWidth={1.8} />
      )}
    </span>
  );
}

interface StoreCoverProps {
  item: StoreItem;
  /** True things about the item, the most telling first. */
  lines: readonly string[];
  className?: string;
}

/**
 * The picture of an item that brought none, drawn from its category's color, its icon and what it
 * does. Hidden from screen readers: its name is always beside it. Too small to read, it is the icon alone.
 */
export function StoreCover({ item, lines, className }: StoreCoverProps) {
  const { slug } = item.category;
  const { light, dark } = storeCategoryLook(slug);
  const shown = [...new Set(lines)].filter((line) => line !== "").slice(0, MAX_LINES);
  return (
    <div
      aria-hidden="true"
      data-testid="store-cover"
      className={cn("relative aspect-video overflow-hidden rounded-xl [container-type:inline-size]", className)}
      style={{
        background: `linear-gradient(107deg, color-mix(in oklab, ${light} 72%, black) 42%, color-mix(in oklab, ${light}, ${dark} 40%) 42.3%)`,
      }}
    >
      <StoreIcon
        icon={item.listing.images.icon}
        category={slug}
        className="absolute left-1/2 top-1/2 w-[32cqw] -translate-x-1/2 -translate-y-1/2 rounded-[6cqw] [@container_(min-width:240px)]:left-[7cqw] [@container_(min-width:240px)]:w-[27cqw] [@container_(min-width:240px)]:translate-x-0"
      />
      <ul className="absolute left-[44cqw] right-[4cqw] top-1/2 hidden -translate-y-1/2 space-y-[2cqw] text-[4.5cqw] font-semibold leading-tight text-white [@container_(min-width:240px)]:block">
        {shown.map((line) => (
          <li key={line} className="w-fit max-w-full rounded-[2cqw] bg-black/70 px-[3cqw] py-[2cqw]">
            <span className="line-clamp-3">{line}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
