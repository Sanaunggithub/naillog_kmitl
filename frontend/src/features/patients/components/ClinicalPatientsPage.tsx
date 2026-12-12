"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ClinicalBottomNavigation from "@/features/clinical-home/components/ClinicalBottomNavigation";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import useClinicalIdentity from "@/features/clinical-home/hooks/useClinicalIdentity";
import { ApiClientError } from "@/lib/api-client";
import {
  getPatientTags,
  getPatients,
  type PatientListItem,
  type PatientTag,
} from "@/features/patients/api/patients";
import { PATIENT_TAG_PRESENTATION } from "@/features/patients/data/patient-tag-presentation";
import { PATIENT_LIST_URL_KEY } from "@/features/patients/data/patient-list-url";

const PAGE_SIZE = 20;
const TAGS_PARAM = "tags";

/** Tag ids kept in the URL (?tags=a,b) so the filter survives opening a patient and coming back. */
function readTagIdsFromUrl(): string[] {
  if (typeof window === "undefined") return [];
  const value = new URLSearchParams(window.location.search).get(TAGS_PARAM);
  return value ? [...new Set(value.split(",").filter(Boolean))] : [];
}


function writeTagIdsToUrl(tagIds: string[]) {
  const url = new URL(window.location.href);
  if (tagIds.length) url.searchParams.set(TAGS_PARAM, tagIds.join(","));
  else url.searchParams.delete(TAGS_PARAM);
  window.history.replaceState(window.history.state, "", url);
  try {
    sessionStorage.setItem(PATIENT_LIST_URL_KEY, `${url.pathname}${url.search}`);
  } catch {
    // Storage can be unavailable (private mode); Back then shows the full list.
  }
}

function getPatientInitials(name: string) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0] ?? "")
    .join("")
    .toLocaleUpperCase();
  return initials || "?";
}

function formatLastVisit(lastVisit: string | null) {
  if (!lastVisit) return "—";
  const date = new Date(lastVisit);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Bangkok",
  }).format(date);
}

function PatientCard({ patient }: { patient: PatientListItem }) {
  const visibleTags = patient.tags.slice(0, 2);
  const hiddenTagCount = patient.tags.length - visibleTags.length;

  return (
    <Link
      aria-label={`View ${patient.name}'s profile`}
      className="block rounded-[17px] outline-none focus-visible:ring-2 focus-visible:ring-[#c95708] focus-visible:ring-offset-2"
      href={`/doctor/patients/${patient.id}`}
    >
      <article className="flex min-h-[96px] items-center gap-[14px] rounded-[17px] border border-[#e5dfdb] bg-white px-[13px] py-[13px] transition hover:border-[#d1c8c2] sm:min-h-[100px] sm:gap-[16px] sm:px-[16px]">
        <span
          className="flex size-[46px] shrink-0 items-center justify-center rounded-full bg-[#fde9e1] text-[14px] font-semibold text-[#d94b00]"
          style={
            patient.photoUrl
              ? {
                  backgroundImage: `url(${JSON.stringify(patient.photoUrl)})`,
                  backgroundPosition: "center",
                  backgroundSize: "cover",
                  color: "transparent",
                }
              : undefined
          }
        >
          {getPatientInitials(patient.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-[1.35] text-[#211b17] sm:text-[16px]">
            {patient.name}
          </h2>
          <p className="mt-[2px] text-[13px] leading-[1.35] text-[#716a65] sm:text-[14px]">
            {patient.patientHn} · Last visit {formatLastVisit(patient.lastVisit)}
          </p>
          {patient.tags.length > 0 && (
            <ul
              aria-label={`${patient.name} tags`}
              className="mt-[7px] flex flex-wrap items-center gap-[5px]"
            >
              {visibleTags.map((tag) => (
                <li
                  className={`inline-flex items-center gap-[5px] rounded-full px-[8px] py-[3px] text-[11px] font-semibold leading-[1.2] ${PATIENT_TAG_PRESENTATION[tag.color].badge}`}
                  key={tag.id}
                >
                  <span
                    aria-hidden="true"
                    className={`size-[9px] rounded-full ${PATIENT_TAG_PRESENTATION[tag.color].dot}`}
                  />
                  {tag.name}
                </li>
              ))}
              {hiddenTagCount > 0 && (
                <li className="text-[11px] font-medium text-[#716a65]">
                  +{hiddenTagCount}
                </li>
              )}
            </ul>
          )}
        </div>
        <ClinicalIcon
          className="size-[20px] shrink-0 text-[#9b928c]"
          name="chevron"
        />
      </article>
    </Link>
  );
}

export default function ClinicalPatientsPage() {
  const router = useRouter();
  const { snapshot: identitySnapshot } = useClinicalIdentity();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  // Empty means "All". Several tags show patients with any of them.
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [urlRead, setUrlRead] = useState(false);
  const [patients, setPatients] = useState<PatientListItem[]>([]);
  const [tags, setTags] = useState<PatientTag[]>([]);
  const [listStatus, setListStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [tagsStatus, setTagsStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [listError, setListError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listRetry, setListRetry] = useState(0);
  const [tagsRetry, setTagsRetry] = useState(0);
  const listRequestId = useRef(0);
  const loadMoreInProgress = useRef(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedTagIds(readTagIdsFromUrl());
    setUrlRead(true);
  }, []);

  useEffect(() => {
    if (urlRead) writeTagIdsToUrl(selectedTagIds);
  }, [selectedTagIds, urlRead]);

  function toggleTag(tagId: string) {
    setSelectedTagIds((current) =>
      current.includes(tagId)
        ? current.filter((id) => id !== tagId)
        : [...current, tagId],
    );
  }

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [query]);

  useEffect(() => {
    let active = true;
    setTagsStatus("loading");

    getPatientTags()
      .then((result) => {
        if (!active) return;
        setTags(result);
        setTagsStatus("ready");
        // Drop tags from an old link that were deleted since.
        setSelectedTagIds((current) => {
          const known = current.filter((id) => result.some((tag) => tag.id === id));
          return known.length === current.length ? current : known;
        });
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setTagsStatus("error");
      });

    return () => {
      active = false;
    };
  }, [router, tagsRetry]);

  // With tags from a link, wait for the tag list so deleted tags are dropped first
  // (the API rejects unknown tag ids).
  const waitingForTags = selectedTagIds.length > 0 && tagsStatus === "loading";

  useEffect(() => {
    if (!urlRead || waitingForTags) return;
    let active = true;
    const requestId = ++listRequestId.current;
    loadMoreInProgress.current = false;
    setPatients([]);
    setNextCursor(null);
    setListError(false);
    setLoadMoreError(false);
    setIsLoadingMore(false);
    setListStatus("loading");

    getPatients({
      search: debouncedQuery || undefined,
      limit: PAGE_SIZE,
      tagIds: selectedTagIds.length ? selectedTagIds : undefined,
    })
      .then((result) => {
        if (!active || requestId !== listRequestId.current) return;
        setPatients(result.items);
        setNextCursor(result.nextCursor);
        setListStatus("ready");
      })
      .catch((error: unknown) => {
        if (!active || requestId !== listRequestId.current) return;
        if (error instanceof ApiClientError && error.status === 401) {
          router.replace("/login");
          return;
        }
        setListError(true);
        setListStatus("error");
      });

    return () => {
      active = false;
      if (listRequestId.current === requestId) listRequestId.current += 1;
    };
  }, [selectedTagIds, debouncedQuery, listRetry, router, urlRead, waitingForTags]);

  const loadMore = useCallback(async () => {
    if (!nextCursor || loadMoreInProgress.current) return;
    const requestId = listRequestId.current;
    loadMoreInProgress.current = true;
    setIsLoadingMore(true);
    setLoadMoreError(false);

    try {
      const result = await getPatients({
        search: debouncedQuery || undefined,
        limit: PAGE_SIZE,
        cursor: nextCursor,
        tagIds: selectedTagIds.length ? selectedTagIds : undefined,
      });
      if (requestId !== listRequestId.current) return;
      setPatients((current) => [...current, ...result.items]);
      setNextCursor(result.nextCursor);
    } catch (error: unknown) {
      if (requestId !== listRequestId.current) return;
      if (error instanceof ApiClientError && error.status === 401) {
        router.replace("/login");
        return;
      }
      setLoadMoreError(true);
    } finally {
      if (requestId === listRequestId.current) {
        loadMoreInProgress.current = false;
        setIsLoadingMore(false);
      }
    }
  }, [selectedTagIds, debouncedQuery, nextCursor, router]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (
      !sentinel ||
      !nextCursor ||
      listStatus !== "ready" ||
      isLoadingMore ||
      loadMoreError ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void loadMore();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isLoadingMore, loadMore, loadMoreError, listStatus, nextCursor]);

  const hospitalName =
    identitySnapshot.status === "ready"
      ? identitySnapshot.identity.hospital?.name ?? "No current hospital"
      : identitySnapshot.status === "error"
        ? "Unable to load hospital"
        : "Loading hospital...";

  return (
    <main className="min-h-screen bg-[#faf8f5] pb-[106px] sm:pb-[112px]">
      <div className="mx-auto w-full max-w-[1080px] px-6 pb-8 pt-[24px] sm:px-8 sm:pt-[30px] lg:px-12 lg:pt-[38px]">
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-[26px] font-semibold leading-[1.2] tracking-[-0.03em] text-[#211b17] sm:text-[30px]">
              Patients
            </h1>
            <p className="mt-[5px] max-w-[420px] text-[13px] leading-[1.45] text-[#716a65] sm:text-[15px]">
              {hospitalName} · search by name or HN
            </p>
          </div>
          <Link
            className="inline-flex h-[48px] shrink-0 items-center gap-[8px] rounded-full bg-[#d94b00] px-[17px] text-[14px] font-semibold text-white shadow-[0_8px_16px_rgba(181,66,0,0.15)] transition hover:bg-[#c94300] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c75100] sm:px-[20px] sm:text-[15px]"
            href="/doctor/patients/new"
          >
            <ClinicalIcon className="size-[18px]" name="plus" />
            Add
          </Link>
        </header>

        <div className="mt-[20px]">
          <label className="flex h-[53px] items-center gap-[13px] rounded-[16px] border border-[#e5dfdb] bg-white px-[16px] text-[#918982] transition focus-within:border-[#c95708] focus-within:ring-2 focus-within:ring-[#c95708]/15 sm:h-[56px]">
            <ClinicalIcon className="size-[19px] shrink-0" name="search" />
            <span className="sr-only">Search patients by name or HN number</span>
            <input
              className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-[#211b17] outline-none placeholder:text-[#9a928c] sm:text-[15px]"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by name or HN number"
              type="search"
              value={query}
            />
          </label>
        </div>

        <div
          aria-label="Filter patients"
          className="mt-[12px] flex items-center gap-[7px] overflow-x-auto pb-[2px] sm:gap-[8px] lg:flex-wrap lg:overflow-visible"
          role="group"
        >
          <button
            aria-label="Clear search and tag filters"
            className="flex size-[40px] shrink-0 items-center justify-center rounded-full border border-[#e5dfdb] bg-white text-[#625b56] transition hover:border-[#d1c8c2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708]"
            onClick={() => {
              setQuery("");
              setSelectedTagIds([]);
            }}
            title="Clear search and tag filters"
            type="button"
          >
            <ClinicalIcon className="size-[17px]" name="filter" />
          </button>
          <button
            aria-pressed={selectedTagIds.length === 0}
            className={`inline-flex h-[40px] shrink-0 items-center gap-[7px] rounded-full border px-[14px] text-[13px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:px-[15px] sm:text-[14px] ${
              selectedTagIds.length === 0
                ? "border-[#211b17] bg-[#211b17] text-white"
                : "border-[#e5dfdb] bg-white text-[#625b56] hover:border-[#d1c8c2]"
            }`}
            onClick={() => setSelectedTagIds([])}
            type="button"
          >
            All
          </button>
          {tagsStatus === "ready" &&
            tags.map((tag) => {
              const isActive = selectedTagIds.includes(tag.id);
              const tagStyle =
                PATIENT_TAG_PRESENTATION[tag.color] ?? PATIENT_TAG_PRESENTATION.grey;
              return (
                <button
                  aria-pressed={isActive}
                  className={`inline-flex h-[40px] shrink-0 items-center gap-[7px] rounded-full border px-[14px] text-[13px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:px-[15px] sm:text-[14px] ${
                    isActive
                      ? "border-[#211b17] bg-[#211b17] text-white"
                      : "border-[#e5dfdb] bg-white text-[#625b56] hover:border-[#d1c8c2]"
                  }`}
                  key={tag.id}
                  onClick={() => toggleTag(tag.id)}
                  type="button"
                >
                  <span
                    aria-hidden="true"
                    className={`size-[10px] rounded-full ${tagStyle.dot}`}
                  />
                  {tag.tagName}
                </button>
              );
            })}
          {tagsStatus === "ready" && tags.length === 0 && (
            <span className="shrink-0 px-[4px] text-[13px] text-[#716a65]">
              No tags yet.{" "}
              <Link
                className="font-semibold text-[#d94b00] underline underline-offset-2"
                href="/doctor/settings"
              >
                Create tags in Settings
              </Link>
            </span>
          )}
          {tagsStatus === "error" && (
            <button
              className="inline-flex h-[40px] shrink-0 items-center gap-[7px] rounded-full border border-[#e5dfdb] bg-white px-[14px] text-[13px] font-semibold text-[#625b56] transition hover:border-[#d1c8c2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c95708] sm:px-[15px] sm:text-[14px]"
              onClick={() => setTagsRetry((current) => current + 1)}
              type="button"
            >
              Could not load tags. Retry
            </button>
          )}
        </div>

        {selectedTagIds.length > 1 && (
          <p className="mt-[10px] text-[12px] text-[#716a65]">
            Showing patients with any of the selected tags.
          </p>
        )}

        <section
          aria-label="Patient records"
          className="mt-[17px] space-y-[9px] sm:mt-[19px] sm:space-y-[10px]"
        >
          {listStatus === "loading" ? (
            <p className="rounded-[17px] border border-[#e5dfdb] bg-white px-5 py-7 text-center text-[14px] text-[#716a65]">
              Loading patients...
            </p>
          ) : listError ? (
            <p className="rounded-[17px] border border-[#e5dfdb] bg-white px-5 py-7 text-center text-[14px] text-[#716a65]">
              Could not load patients.{" "}
              <button
                onClick={() => setListRetry((current) => current + 1)}
                type="button"
              >
                Retry
              </button>
            </p>
          ) : patients.length > 0 ? (
            patients.map((patient) => (
              <PatientCard key={patient.id} patient={patient} />
            ))
          ) : (
            <p className="rounded-[17px] border border-[#e5dfdb] bg-white px-5 py-7 text-center text-[14px] text-[#716a65]">
              {debouncedQuery
                ? "No patients match your search and filters."
                : selectedTagIds.length
                  ? selectedTagIds.length === 1
                    ? "No patients have this tag."
                    : "No patients have any of these tags."
                  : "No patients yet. Use Add to create one."}
            </p>
          )}
          {listStatus === "ready" && patients.length > 0 && nextCursor && (
            <div ref={loadMoreRef} aria-hidden="true" />
          )}
          {listStatus === "ready" && isLoadingMore && (
            <p className="rounded-[17px] border border-[#e5dfdb] bg-white px-5 py-7 text-center text-[14px] text-[#716a65]">
              Loading more patients...
            </p>
          )}
          {listStatus === "ready" && loadMoreError && (
            <p className="rounded-[17px] border border-[#e5dfdb] bg-white px-5 py-7 text-center text-[14px] text-[#716a65]">
              Could not load more patients.{" "}
              <button onClick={() => void loadMore()} type="button">
                Retry
              </button>
            </p>
          )}
        </section>
      </div>

      <ClinicalBottomNavigation active="patients" />
    </main>
  );
}
