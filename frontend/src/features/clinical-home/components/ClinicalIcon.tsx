export type ClinicalIconName =
  | "arrow-right"
  | "back"
  | "calendar"
  | "camera"
  | "chevron"
  | "edit"
  | "filter"
  | "home"
  | "hospital"
  | "mail"
  | "patient"
  | "person"
  | "photo"
  | "plus"
  | "search"
  | "settings"
  | "switch"
  | "tag";

type ClinicalIconProps = {
  name: ClinicalIconName;
  className?: string;
};

export function ClinicalIcon({
  name,
  className = "size-6",
}: ClinicalIconProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      {name === "arrow-right" && <path d="M5 12h14m-6-6 6 6-6 6" />}
      {name === "back" && <path d="m15 18-6-6 6-6" />}
      {name === "home" && (
        <>
          <path d="m3 10 9-7 9 7" />
          <path d="M5 9v12h14V9M9 21v-7h6v7" />
        </>
      )}
      {name === "calendar" && (
        <>
          <rect height="17" rx="2" width="18" x="3" y="5" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </>
      )}
      {name === "patient" && (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
        </>
      )}
      {name === "person" && (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M5 21v-2a7 7 0 0 1 14 0v2" />
        </>
      )}
      {name === "settings" && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
        </>
      )}
      {name === "camera" && (
        <>
          <path d="M14 4h-4L8 7H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2-3Z" />
          <circle cx="12" cy="13" r="3.5" />
        </>
      )}
      {name === "hospital" && (
        <>
          <path d="M4 21V7l8-4 8 4v14M9 21v-6h6v6M12 7v5M9.5 9.5h5" />
        </>
      )}
      {name === "switch" && (
        <>
          <path d="m8 8 4-4 4 4M16 16l-4 4-4-4" />
        </>
      )}
      {name === "chevron" && <path d="m9 18 6-6-6-6" />}
      {name === "photo" && (
        <>
          <rect height="16" rx="2" width="18" x="3" y="4" />
          <circle cx="9" cy="10" r="1.5" />
          <path d="m5 18 5-5 3 3 2-2 4 4" />
        </>
      )}
      {name === "search" && (
        <>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-4-4" />
        </>
      )}
      {name === "filter" && <path d="M4 6h16M7 12h10m-7 6h4" />}
      {name === "plus" && <path d="M12 5v14m-7-7h14" />}
      {name === "edit" && (
        <>
          <path d="m15 5 4 4" />
          <path d="M4 20h4l11-11a2.8 2.8 0 0 0-4-4L4 16v4Z" />
        </>
      )}
      {name === "mail" && (
        <>
          <rect height="16" rx="2" width="20" x="2" y="4" />
          <path d="m3 6 9 7 9-7" />
        </>
      )}
      {name === "tag" && (
        <>
          <path d="M20 13 13 20 3 10V4h6l11 9Z" />
          <circle cx="7.5" cy="7.5" r="1" />
        </>
      )}
    </svg>
  );
}
