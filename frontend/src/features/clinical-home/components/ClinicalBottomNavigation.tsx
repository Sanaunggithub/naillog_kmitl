import Link from "next/link";
import { ClinicalIcon, type ClinicalIconName } from "./ClinicalIcon";

type NavigationItem = {
  label: string;
  icon: ClinicalIconName;
  href?: string;
};

const NAVIGATION_ITEMS: NavigationItem[] = [
  { label: "Home", icon: "home", href: "/doctor/home" },
  { label: "Calendar", icon: "calendar", href: "/doctor/calendar" },
  { label: "Patients", icon: "patient", href: "/doctor/patients" },
  { label: "Settings", icon: "settings", href: "/doctor/settings" },
];

type ClinicalBottomNavigationProps = {
  active: "home" | "calendar" | "patients" | "settings";
};

export default function ClinicalBottomNavigation({
  active,
}: ClinicalBottomNavigationProps) {
  return (
    <nav
      aria-label="Clinical navigation"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5dfdb] bg-white/95 px-2 pb-[max(10px,env(safe-area-inset-bottom))] pt-[11px] backdrop-blur"
    >
      <div className="mx-auto grid w-full max-w-[1080px] grid-cols-4">
        {NAVIGATION_ITEMS.map((item) => {
          const isActive = item.label.toLowerCase() === active;
          const className = `flex flex-col items-center gap-[5px] py-[5px] ${
            isActive ? "text-[#f15a0a]" : "text-[#928982]"
          }`;
          const content = (
            <>
              <ClinicalIcon className="size-[24px]" name={item.icon} />
              <span className="text-[12px] font-medium">{item.label}</span>
            </>
          );

          if (item.href) {
            return (
              <Link
                aria-current={isActive ? "page" : undefined}
                className={className}
                href={item.href}
                key={item.label}
              >
                {content}
              </Link>
            );
          }

          return (
            <div
              aria-label={item.label}
              className={className}
              key={item.label}
            >
              {content}
            </div>
          );
        })}
      </div>
    </nav>
  );
}
