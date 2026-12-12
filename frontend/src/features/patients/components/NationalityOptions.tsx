import {
  NATIONALITY_OPTIONS,
  nationalityOptionLabel,
} from "@/features/patients/data/nationalities";

/** Suggestion list for a nationality input; search by English or Thai name, or code. */
export default function NationalityOptions({ id }: { id: string }) {
  return (
    <datalist id={id}>
      {NATIONALITY_OPTIONS.map((option) => (
        <option key={option.code} value={nationalityOptionLabel(option)}>
          {option.thaiName}
        </option>
      ))}
    </datalist>
  );
}
