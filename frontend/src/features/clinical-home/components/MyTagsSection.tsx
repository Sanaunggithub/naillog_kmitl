"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ApiClientError } from "@/lib/api-client";
import { ClinicalIcon } from "@/features/clinical-home/components/ClinicalIcon";
import {
  createPatientTag,
  deletePatientTag,
  getPatientTags,
  PATIENT_TAG_COLORS,
  updatePatientTag,
  type PatientTag,
  type PatientTagColor,
} from "@/features/patients/api/patients";
import { PATIENT_TAG_PRESENTATION } from "@/features/patients/data/patient-tag-presentation";

const TAG_NAME_MAX_LENGTH = 30;

type Editor = { tagId: string | null; name: string; color: PatientTagColor };

function sortTags(tags: PatientTag[]) {
  return [...tags].sort((a, b) =>
    a.tagName.localeCompare(b.tagName, undefined, { sensitivity: "base" }),
  );
}

function colorLabel(color: PatientTagColor) {
  return `${color[0].toUpperCase()}${color.slice(1)}`;
}

function presentation(color: string) {
  return (
    PATIENT_TAG_PRESENTATION[color as PatientTagColor] ??
    PATIENT_TAG_PRESENTATION.grey
  );
}

/** Lets a doctor or staff member create, rename, recolor and delete their own tags (BR-06). */
export default function MyTagsSection() {
  const router = useRouter();
  const [tags, setTags] = useState<PatientTag[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    setLoadState("loading");
    getPatientTags()
      .then((result) => {
        if (!active) return;
        setTags(sortTags(result));
        setLoadState("ready");
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        if (loadError instanceof ApiClientError && loadError.status === 401) {
          router.replace("/login");
          return;
        }
        setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [retry, router]);

  function messageFor(failure: unknown, fallback: string) {
    if (failure instanceof ApiClientError) {
      if (failure.status === 401) {
        router.replace("/login");
        return "";
      }
      if (failure.code === "TAG_NAME_EXISTS" || failure.status === 409) {
        return "You already have a tag with this name.";
      }
      if (failure.status === 404) return "This tag no longer exists. Refresh the page.";
    }
    return failure instanceof Error && failure.message ? failure.message : fallback;
  }

  function startCreate() {
    setEditor({ tagId: null, name: "", color: "orange" });
    setConfirmDeleteId(null);
    setError("");
    setNotice("");
  }

  function startEdit(tag: PatientTag) {
    setEditor({ tagId: tag.id, name: tag.tagName, color: tag.color });
    setConfirmDeleteId(null);
    setError("");
    setNotice("");
  }

  function cancelEditor() {
    if (busy) return;
    setEditor(null);
    setError("");
  }

  async function saveEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy) return;
    const name = editor.name.trim();
    if (!name) {
      setError("Enter a tag name.");
      return;
    }
    const duplicate = tags.some(
      (tag) =>
        tag.id !== editor.tagId &&
        tag.tagName.localeCompare(name, undefined, { sensitivity: "base" }) === 0,
    );
    if (duplicate) {
      setError("You already have a tag with this name.");
      return;
    }
    const current = editor.tagId ? tags.find((tag) => tag.id === editor.tagId) : undefined;
    setBusy(true);
    setError("");
    try {
      if (current) {
        const changes = {
          ...(name !== current.tagName ? { name } : {}),
          ...(editor.color !== current.color ? { color: editor.color } : {}),
        };
        if (Object.keys(changes).length) {
          const updated = await updatePatientTag(current.id, changes);
          setTags((list) => sortTags(list.map((tag) => (tag.id === updated.id ? updated : tag))));
        }
        setNotice(`Tag “${name}” saved.`);
      } else {
        const created = await createPatientTag({ name, color: editor.color });
        setTags((list) => sortTags([...list, created]));
        setNotice(`Tag “${created.tagName}” created.`);
      }
      setEditor(null);
    } catch (failure) {
      setError(messageFor(failure, "Couldn't save the tag. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete(tag: PatientTag) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await deletePatientTag(tag.id);
      setTags((list) => list.filter((item) => item.id !== tag.id));
      setConfirmDeleteId(null);
      setNotice(`Tag “${tag.tagName}” deleted.`);
    } catch (failure) {
      setError(messageFor(failure, "Couldn't delete the tag. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const editorForm = editor && (
    <form
      aria-label={editor.tagId ? "Edit tag" : "New tag"}
      className="rounded-[14px] border border-[#e5dfdb] bg-[#faf8f5] p-[12px]"
      onSubmit={(event) => void saveEditor(event)}
    >
      <label className="block text-[12px] font-semibold text-[#625b56]" htmlFor="tag-name">
        Tag name
      </label>
      <input
        autoFocus
        className="mt-[6px] h-[40px] w-full rounded-[10px] border border-[#e5dfdb] bg-white px-[10px] text-[14px] text-[#211b17] outline-none focus:border-[#c95708] focus:ring-2 focus:ring-[#c95708]/15"
        disabled={busy}
        id="tag-name"
        maxLength={TAG_NAME_MAX_LENGTH}
        onChange={(event) => setEditor({ ...editor, name: event.target.value })}
        placeholder="e.g. Follow-up"
        value={editor.name}
      />
      <fieldset className="mt-[10px]">
        <legend className="text-[12px] font-semibold text-[#625b56]">Color</legend>
        <div className="mt-[6px] flex flex-wrap gap-[8px]">
          {PATIENT_TAG_COLORS.map((color) => {
            const selected = editor.color === color;
            return (
              <button
                aria-label={colorLabel(color)}
                aria-pressed={selected}
                className={`flex size-[30px] items-center justify-center rounded-full border-2 transition ${
                  selected ? "border-[#211b17]" : "border-transparent hover:border-[#d1c8c2]"
                }`}
                disabled={busy}
                key={color}
                onClick={() => setEditor({ ...editor, color })}
                type="button"
              >
                <span className={`size-[18px] rounded-full ${presentation(color).dot}`} />
              </button>
            );
          })}
        </div>
      </fieldset>
      {error && (
        <p className="mt-[8px] text-[13px] text-[#b42318]" role="alert">
          {error}
        </p>
      )}
      <div className="mt-[12px] flex justify-end gap-[8px]">
        <button
          className="h-[36px] rounded-full border border-[#e5dfdb] bg-white px-[14px] text-[13px] font-semibold text-[#625b56]"
          disabled={busy}
          onClick={cancelEditor}
          type="button"
        >
          Cancel
        </button>
        <button
          className="h-[36px] rounded-full bg-[#d94b00] px-[16px] text-[13px] font-semibold text-white disabled:opacity-50"
          disabled={busy || !editor.name.trim()}
          type="submit"
        >
          {busy ? "Saving…" : editor.tagId ? "Save tag" : "Create tag"}
        </button>
      </div>
    </form>
  );

  return (
    <section
      aria-labelledby="my-tags-heading"
      className="mt-[20px] rounded-[19px] border border-[#e5dfdb] bg-white p-[16px] sm:p-[18px]"
    >
      <div className="flex items-center gap-[13px]">
        <span className="flex size-[42px] shrink-0 items-center justify-center rounded-[13px] bg-[#fde9e1] text-[#d94b00]">
          <ClinicalIcon className="size-[18px]" name="tag" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-[#211b17]" id="my-tags-heading">
            My tags
          </h2>
          <p className="mt-[2px] text-[12px] text-[#716a65]">
            Personal tags for organizing patient records. Only you see them, in this hospital.
          </p>
        </div>
        {loadState === "ready" && (
          <span className="shrink-0 text-[12px] font-medium text-[#716a65]">
            {tags.length} {tags.length === 1 ? "tag" : "tags"}
          </span>
        )}
      </div>

      {notice && (
        <p aria-live="polite" className="mt-[10px] text-[12px] font-medium text-[#28673b]">
          {notice}
        </p>
      )}

      {loadState === "loading" ? (
        <p className="mt-[13px] text-[13px] text-[#716a65]">Loading tags…</p>
      ) : loadState === "error" ? (
        <p className="mt-[13px] text-[13px] text-[#b42318]" role="alert">
          Couldn&apos;t load your tags.{" "}
          <button
            className="font-semibold underline underline-offset-2"
            onClick={() => setRetry((count) => count + 1)}
            type="button"
          >
            Retry
          </button>
        </p>
      ) : (
        <>
          <ul aria-label="Your tags" className="mt-[13px] space-y-[8px]">
            {tags.length === 0 && !editor && (
              <li className="text-[13px] text-[#716a65]">
                No tags yet. Create one to group patients, such as “Follow-up”.
              </li>
            )}
            {tags.map((tag) => {
              if (editor?.tagId === tag.id) return <li key={tag.id}>{editorForm}</li>;
              const style = presentation(tag.color);
              const confirming = confirmDeleteId === tag.id;
              return (
                <li
                  className="flex flex-wrap items-center gap-[8px] rounded-[12px] border border-[#f0ebe7] px-[10px] py-[8px]"
                  key={tag.id}
                >
                  <span
                    className={`inline-flex min-w-0 items-center gap-[6px] rounded-full px-[10px] py-[4px] text-[12px] font-semibold ${style.badge}`}
                  >
                    <span aria-hidden="true" className={`size-[9px] shrink-0 rounded-full ${style.dot}`} />
                    <span className="truncate">{tag.tagName}</span>
                  </span>
                  <span className="flex-1" />
                  {confirming ? (
                    <span className="flex w-full flex-wrap items-center justify-end gap-[8px] sm:w-auto">
                      <span className="text-[12px] text-[#625b56]">
                        Delete this tag? It will be removed from your patients.
                      </span>
                      <button
                        className="h-[30px] rounded-full border border-[#e5dfdb] px-[12px] text-[12px] font-semibold text-[#625b56]"
                        disabled={busy}
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setError("");
                        }}
                        type="button"
                      >
                        Cancel
                      </button>
                      <button
                        className="h-[30px] rounded-full bg-[#b42318] px-[12px] text-[12px] font-semibold text-white disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void confirmDelete(tag)}
                        type="button"
                      >
                        {busy ? "Deleting…" : "Delete"}
                      </button>
                    </span>
                  ) : (
                    <>
                      <button
                        aria-label={`Edit tag ${tag.tagName}`}
                        className="flex size-[32px] items-center justify-center rounded-full text-[#716a65] hover:bg-[#faf8f5]"
                        disabled={busy}
                        onClick={() => startEdit(tag)}
                        type="button"
                      >
                        <ClinicalIcon className="size-[15px]" name="edit" />
                      </button>
                      <button
                        aria-label={`Delete tag ${tag.tagName}`}
                        className="flex size-[32px] items-center justify-center rounded-full text-[#b42318] hover:bg-[#fef3f2]"
                        disabled={busy}
                        onClick={() => {
                          setConfirmDeleteId(tag.id);
                          setEditor(null);
                          setError("");
                          setNotice("");
                        }}
                        type="button"
                      >
                        <ClinicalIcon className="size-[15px]" name="trash" />
                      </button>
                    </>
                  )}
                  {confirming && error && (
                    <p className="w-full text-right text-[12px] text-[#b42318]" role="alert">
                      {error}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          {editor && editor.tagId === null ? (
            <div className="mt-[10px]">{editorForm}</div>
          ) : (
            <button
              className="mt-[12px] inline-flex h-[38px] items-center gap-[6px] rounded-full bg-[#fde9e1] px-[14px] text-[13px] font-semibold text-[#d94b00] transition hover:bg-[#fbded2] disabled:opacity-50"
              disabled={busy}
              onClick={startCreate}
              type="button"
            >
              <ClinicalIcon className="size-[14px]" name="plus" />
              New tag
            </button>
          )}
        </>
      )}
    </section>
  );
}
