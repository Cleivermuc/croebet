import type { SpyfallLocationCard } from "@croebet/shared";
import { cn } from "@/lib/utils";

export type LocationAppearance = Pick<SpyfallLocationCard, "name"> &
  Partial<Pick<SpyfallLocationCard, "imageUrl">>;

export function LocationArtwork({
  imageUrl,
  discarded = false,
}: {
  imageUrl?: string | null;
  discarded?: boolean;
}) {
  if (!imageUrl) return null;

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 bg-cover bg-center",
        discarded && "opacity-45 grayscale",
      )}
      style={{ backgroundImage: `url("${imageUrl}")` }}
    />
  );
}

export function LocationCard({
  location,
  discarded = false,
  selected,
  onToggle,
}: {
  location: LocationAppearance;
  discarded?: boolean;
  selected?: boolean;
  onToggle?: () => void;
}) {
  const Tag = onToggle ? "button" : "div";

  return (
    <Tag
      type={onToggle ? "button" : undefined}
      title={location.name}
      aria-label={onToggle ? location.name : undefined}
      aria-pressed={onToggle ? selected ?? discarded : undefined}
      data-discarded={discarded || undefined}
      onClick={onToggle}
      className={cn(
        "relative isolate flex h-full min-h-15 w-full items-end overflow-hidden rounded-panel border border-transparent bg-contrast/6 p-2 text-left",
        onToggle &&
          "cursor-pointer transition-shadow hover:ring-1 hover:ring-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
        discarded && "border-contrast/10",
        selected && "border-brand ring-2 ring-inset ring-brand",
      )}
    >
      <LocationArtwork
        imageUrl={location.imageUrl}
        discarded={discarded}
      />

      {location.imageUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/95 via-black/50 to-transparent inset-shadow-[0_0_1rem] inset-shadow-white/30"
        />
      )}

      <span
        className={cn(
          "relative min-w-0 line-clamp-2 text-lg leading-[1.1] wrap-anywhere font-medium",
          location.imageUrl && "text-white",
          discarded && "opacity-45",
        )}
      >
        {location.name}
      </span>

      {discarded && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top_right,transparent_49%,var(--color-brand)_49%_51%,transparent_51%),linear-gradient(to_bottom_right,transparent_49%,var(--color-brand)_49%_51%,transparent_51%)] opacity-45"
        />
      )}
    </Tag>
  );
}