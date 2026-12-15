export const PHOTO_LOG_AREAS = [
  {
    id: "left-hand",
    iconArea: "left_hand",
    label: "Left Hand",
    side: "L",
    anatomy: "hand",
    pluralLabel: "Fingernails",
    digitLabel: "finger",
  },
  {
    id: "right-hand",
    iconArea: "right_hand",
    label: "Right Hand",
    side: "R",
    anatomy: "hand",
    pluralLabel: "Fingernails",
    digitLabel: "finger",
  },
  {
    id: "left-foot",
    iconArea: "left_foot",
    label: "Left Foot",
    side: "L",
    anatomy: "foot",
    pluralLabel: "Toenails",
    digitLabel: "toe",
  },
  {
    id: "right-foot",
    iconArea: "right_foot",
    label: "Right Foot",
    side: "R",
    anatomy: "foot",
    pluralLabel: "Toenails",
    digitLabel: "toe",
  },
] as const;

export type PhotoLogAreaId = (typeof PHOTO_LOG_AREAS)[number]["id"];
export type PhotoLogArea = (typeof PHOTO_LOG_AREAS)[number];
export type PhotoLogMode = "clinical" | "dermoscope";

export function getPhotoLogArea(value: string) {
  return PHOTO_LOG_AREAS.find((area) => area.id === value);
}

export function getPhotoLogMode(value?: string): PhotoLogMode {
  return value === "dermoscope" ? "dermoscope" : "clinical";
}

export function getPhotoLogDigitName(area: PhotoLogArea, digit: number) {
  if (area.anatomy === "hand") {
    const fingerNames: Record<number, string> = {
      1: "Thumb",
      2: "Index finger",
      3: "Middle finger",
      4: "Ring finger",
      5: "Little finger",
    };
    return fingerNames[digit];
  }

  const toeNames: Record<number, string> = {
    1: "Big toe",
    2: "Second toe",
    3: "Middle toe",
    4: "Fourth toe",
    5: "Little toe",
  };
  return toeNames[digit];
}
