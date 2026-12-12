"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import {
  createPatientTag,
  getPatientTags,
  PATIENT_TAG_COLORS,
  replacePatientTags,
  type PatientListTag,
  type PatientTag,
  type PatientTagColor,
} from "@/features/patients/api/patients";
import { PATIENT_TAG_PRESENTATION } from "@/features/patients/data/patient-tag-presentation";
import { ApiClientError } from "@/lib/api-client";

const TAG_NAME_MAX_LENGTH = 30;

function presentation(color: string) {
  return (
    PATIENT_TAG_PRESENTATION[color as PatientTagColor] ??
    PATIENT_TAG_PRESENTATION.grey
  );
}

function sameName(a: string, b: string) {
  return a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;
}

/**
 * The current user's personal tags on one patient (BR-06): only they see them.
 * Every change is saved straight away with PUT /patients/:id/tags.
 */
export default function PatientTagsSection({
  patientId,
  initialTags,
}: {
  patientId: string;
  initialTags: PatientListTag[];
}) {
  const router = useRouter();
  const [assigned, setAssigned] = useState(initialTags);
  const [myTags, setMyTags] = useState<PatientTag[] | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const pickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(event: MouseEvent | KeyboardEvent) {
      if (event instanceof KeyboardEvent) {
        if (event.key === "Escape") setOpen(false);
        return;
      }
      if (!pickerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  function fail(failure: unknown, fallback: string) {
    if (failure instanceof ApiClientError && failure.status === 401) {
      router.replace("/login");
      return;
    }
    if (failure instanceof ApiClientError && failure.code === "TAG_NAME_EXISTS") {
      setError("You already have a tag with this name.");
      return;
    }
    setError(failure instanceof Error && failure.message ? failure.message : fallback);
  }

  async function openPicker() {
    setOpen((current) => !current);
    setError("");
    setQuery("");
    if (myTags) return;
    try {
      setMyTags(await getPatientTags());
    } catch (failure) {
      fail(failure, "Couldn't load your tags.");
    }
  }

  async function save(tagIds: string[]) {
    setSaving(true);
    setError("");
    try {
      const result = await replacePatientTags(patientId, tagIds);
      setAssigned(result.tags);
      return true;
    } catch (failure) {
      fail(failure, "Couldn't save the tags. Please try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  function toggle(tagId: string) {
    if (saving) return;
    const ids = assigned.map((tag) => tag.id);
    void save(ids.includes(tagId) ? ids.filter((id) => id !== tagId) : [...ids, tagId]);
  }

  async function createAndAssign() {
    const name = query.trim();
    if (!name || saving) return;
    setSaving(true);
    setError("");
    try {
      const color = PATIENT_TAG_COLORS[(myTags?.length ?? 0) % PATIENT_TAG_COLORS.length];
      const created = await createPatientTag({ name, color });
      setMyTags((tags) => [...(tags ?? []), created]);
      setQuery("");
      const result = await replacePatientTags(patientId, [
        ...assigned.map((tag) => tag.id),
        created.id,
      ]);
      setAssigned(result.tags);
    } catch (failure) {
      fail(failure, "Couldn't create the tag. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const search = query.trim();
  const visibleTags = (myTags ?? [])
    .filter((tag) => !search || tag.tagName.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
    .sort((a, b) => a.tagName.localeCompare(b.tagName, undefined, { sensitivity: "base" }));
  const canCreate =
    myTags !== null && search.length > 0 && !myTags.some((tag) => sameName(tag.tagName, search));

  return (
    <section
      aria-label="Personal tags"
      className="relative mt-[18px] rounded-[18px] border border-[#e5dfdb] bg-white px-[14px] py-[13px] sm:mt-[22px] sm:px-[18px] sm:py-[15px]"
    >
      <h2 className="flex items-center gap-[7px] text-[12px] font-medium text-[#827a74] sm:text-[13px]">
        <svg
          aria-hidden="true"
          className="size-[14px]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          viewBox="0 0 24 24"
        >
          <rect height="10" rx="2" width="14" x="5" y="11" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        My tags · only you see these
      </h2>
      <ul aria-label="Tags on this patient" className="mt-[8px] flex flex-wrap items-center gap-[7px]">
        {assigned.map((tag) => {
          const style = presentation(tag.color);
          return (
            <li key={tag.id}>
              <span
                className={`inline-flex items-center gap-[6px] rounded-full py-[4px] pl-[10px] pr-[4px] text-[12px] font-semibold ${style.badge}`}
              >
                <span aria-hidden="true" className={`size-[9px] rounded-full ${style.dot}`} />
                {tag.name}
                <button
                  aria-label={`Remove tag ${tag.name}`}
                  className="flex size-[22px] items-center justify-center rounded-full text-[14px] leading-none opacity-70 hover:bg-black/5 hover:opacity-100 disabled:opacity-40"
                  disabled={saving}
                  onClick={() => toggle(tag.id)}
                  type="button"
                >
                  ×
                </button>
              </span>
            </li>
          );
        })}
        <li>
          <button
            aria-expanded={open}
            aria-haspopup="dialog"
            className="inline-flex h-[31px] items-center gap-[5px] rounded-full border border-dashed border-[#d9d3cf] px-[10px] text-[12px] font-semibold text-[#625b56] hover:border-[#c95708] hover:text-[#c95708]"
            onClick={() => void openPicker()}
            type="button"
          >
            <ClinicalIcon className="size-[14px]" name="plus" />
            Tag
          </button>
        </li>
      </ul>

      {error && !open && (
        <p className="mt-[8px] text-[12px] text-[#b42318]" role="alert">
          {error}
        </p>
      )}

      {open && (
        <div
          aria-label="Choose tags"
          className="absolute left-[12px] top-full z-20 mt-2 w-[260px] rounded-[14px] border border-[#e5dfdb] bg-white p-2 shadow-lg"
          ref={pickerRef}
          role="dialog"
        >
          <input
            aria-label="Find or create a tag"
            autoFocus
            className="h-[36px] w-full rounded-[10px] border border-[#e5dfdb] px-[10px] text-[13px] outline-none focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
            disabled={saving}
            maxLength={TAG_NAME_MAX_LENGTH}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && canCreate) {
                event.preventDefault();
                void createAndAssign();
              }
            }}
            placeholder="Find or create a tag"
            value={query}
          />
          <div className="mt-[6px] max-h-[220px] overflow-y-auto">
            {myTags === null ? (
              <p className="px-2.5 py-2 text-[12px] text-[#827a74]">
                {error ? "" : "Loading your tags…"}
              </p>
            ) : (
              <>
                {visibleTags.map((tag) => {
                  const checked = assigned.some((item) => item.id === tag.id);
                  return (
                    <button
                      aria-checked={checked}
                      className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] text-[#211b17] hover:bg-[#faf8f5] disabled:opacity-50"
                      disabled={saving}
                      key={tag.id}
                      onClick={() => toggle(tag.id)}
                      role="menuitemcheckbox"
                      type="button"
                    >
                      <span aria-hidden="true" className={`size-[9px] shrink-0 rounded-full ${presentation(tag.color).dot}`} />
                      <span className="min-w-0 flex-1 truncate">{tag.tagName}</span>
                      {checked && <ClinicalIcon className="size-[15px] text-[#d94b00]" name="check" />}
                    </button>
                  );
                })}
                {canCreate && (
                  <button
                    className="flex w-full items-center gap-2 rounded-[9px] px-2.5 py-2 text-left text-[13px] font-semibold text-[#d94b00] hover:bg-[#fff4ee] disabled:opacity-50"
                    disabled={saving}
                    onClick={() => void createAndAssign()}
                    type="button"
                  >
                    <ClinicalIcon className="size-[14px]" name="plus" />
                    Create “{search}”
                  </button>
                )}
                {myTags.length === 0 && !search && (
                  <p className="px-2.5 py-2 text-[12px] text-[#827a74]">
                    You have no tags yet. Type a name to create one.
                  </p>
                )}
                {myTags.length > 0 && visibleTags.length === 0 && !canCreate && (
                  <p className="px-2.5 py-2 text-[12px] text-[#827a74]">No matching tags.</p>
                )}
              </>
            )}
          </div>
          {error && (
            <p className="px-2.5 pt-1 text-[12px] text-[#b42318]" role="alert">
              {error}
            </p>
          )}
          <div className="mt-[4px] flex items-center justify-between border-t border-[#f0ebe7] px-2.5 pt-2 text-[12px]">
            <span className="text-[#827a74]">{saving ? "Saving…" : "Changes save automatically"}</span>
            <Link className="font-semibold text-[#d94b00] hover:underline" href="/doctor/settings">
              Manage tags
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
