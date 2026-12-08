export type ClinicalIconName =
  | "arrow-right"
  | "back"
  | "calendar"
  | "camera"
  | "chevron"
  | "check"
  | "crop"
  | "edit"
  | "filter"
  | "flash"
  | "foot"
  | "hand"
  | "home"
  | "hospital"
  | "logout"
  | "mail"
  | "patient"
  | "person"
  | "photo"
  | "plus"
  | "reset"
  | "rotate-left"
  | "rotate-right"
  | "search"
  | "settings"
  | "switch"
  | "tag"
  | "trash";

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
      {name === "check" && <path d="m5 12 4 4L19 6" />}
      {name === "crop" && (
        <path d="M6 3v12a3 3 0 0 0 3 3h12M18 21V9a3 3 0 0 0-3-3H3" />
      )}
      {name === "flash" && <path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z" />}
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
      {name === "logout" && (
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9" />
      )}
      {name === "hand" && (
        <path d="M8 11V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v7c0 4-2.7 7-6.5 7h-1c-2.5 0-4.1-1.2-5.3-3.1L4.5 15a1.7 1.7 0 0 1 2.8-1.9L8 14" />
      )}
      {name === "foot" && (
        <>
          <path d="M9 3.5c-1.4 0-2 1.3-1.8 3.1.3 2.9 1.2 5.4 1.3 8 .1 1.8-1.4 3.4-1.6 5.1-.2 1.9 1.1 3 3.2 3.3 2.5.4 7.2.1 8.6-1.4 1.1-1.2.4-3.2-.8-4.6-1.1-1.3-2.5-2.6-2.8-4.8-.3-2.6-.7-5.7-2.4-7.7-1.1-1.3-2.5-1.6-3.7-.8" />
          <path d="M17.3 4.1h.1m2.2 2.2h.1m.4 3h.1" />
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
      {name === "reset" && (
        <path d="M4 7V3m0 0h4M4 3l4 4a8 8 0 1 1-1 10" />
      )}
      {name === "rotate-left" && (
        <path d="M4 8V3m0 0h5M4 3l4 4a8 8 0 1 1-2 9" />
      )}
      {name === "rotate-right" && (
        <path d="M20 8V3m0 0h-5m5 0-4 4a8 8 0 1 0 2 9" />
      )}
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
      {name === "trash" && (
        <>
          <path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3" />
        </>
      )}
    </svg>
  );
}
