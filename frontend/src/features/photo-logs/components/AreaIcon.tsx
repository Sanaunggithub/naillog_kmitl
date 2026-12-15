export type AreaIconArea = "left_hand" | "right_hand" | "left_foot" | "right_foot";

type AreaIconProps = {
  area: AreaIconArea;
  size?: number | string;
  className?: string;
  "aria-hidden"?: boolean;
};

const MIRRORED_AREAS: ReadonlySet<AreaIconArea> = new Set([
  "left_hand",
  "left_foot",
]);

const AREA_LABELS: Record<AreaIconArea, string> = {
  left_hand: "Left hand",
  right_hand: "Right hand",
  left_foot: "Left foot",
  right_foot: "Right foot",
};

export function AreaIcon({
  area,
  size = 24,
  className,
  "aria-hidden": ariaHidden = false,
}: AreaIconProps) {
  return (
    <svg
      aria-hidden={ariaHidden || undefined}
      aria-label={ariaHidden ? undefined : AREA_LABELS[area]}
      className={className}
      fill="none"
      height={size}
      role={ariaHidden ? undefined : "img"}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      style={MIRRORED_AREAS.has(area) ? { transform: "scaleX(-1)" } : undefined}
      viewBox="0 0 24 24"
      width={size}
    >
      {area.endsWith("_hand") ? (
        <path d="M8 13V6.4c0-1.8 2.8-1.8 2.8 0v3.8-6c0-1.8 2.8-1.8 2.8 0v6-4.8c0-1.8 2.8-1.8 2.8 0v5.7-3.1c0-1.8 2.8-1.8 2.8 0v7.5c0 3.8-2.6 6.5-6.2 6.5h-1c-2.2 0-3.9-1-5.3-2.8L2 14.4c-1.1-1.4.7-3 2-1.9L8 16v-3Z" />
      ) : (
        <>
          <path d="M9 3.5c-1.4 0-2 1.3-1.8 3.1.3 2.9 1.2 5.4 1.3 8 .1 1.8-1.4 3.4-1.6 5.1-.2 1.9 1.1 3 3.2 3.3 2.5.4 7.2.1 8.6-1.4 1.1-1.2.4-3.2-.8-4.6-1.1-1.3-2.5-2.6-2.8-4.8-.3-2.6-.7-5.7-2.4-7.7-1.1-1.3-2.5-1.6-3.7-.8" />
          <path d="M17.3 4.1h.1m2.2 2.2h.1m.4 3h.1" />
        </>
      )}
    </svg>
  );
}
