import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHOTO_LOG_AREAS } from "@/features/photo-logs/data/photo-log-creation";
import { PhotoLogSessionProvider } from "./PhotoLogSessionProvider";
import PhotoLogCapturePage from "./PhotoLogCapturePage";

const mocks = vi.hoisted(() => ({ push: vi.fn(), upload: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn() }) }));
vi.mock("@/features/photo-logs/api/photo-uploads", () => ({ uploadPatientPhoto: mocks.upload }));
vi.mock("./PhotoLogPhotoEditor", () => ({
  default: ({ onSave }: { onSave: (settings: object) => void }) => (
    <button onClick={() => onSave({ version: 1, rotation: 90, crop: null, aspectRatio: "free" })}>Save edit</button>
  ),
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.upload.mockResolvedValue({});
  vi.stubGlobal("URL", { ...URL, createObjectURL: vi.fn(() => "blob:photo"), revokeObjectURL: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

function renderCapturePage() {
  return render(
    <PhotoLogSessionProvider>
      <PhotoLogCapturePage
        area={PHOTO_LOG_AREAS[0]}
        digit={1}
        mode="clinical"
        patient={{ id: "p1", name: "Patient", initials: "P", hospitalNumber: "123", lastVisit: "", tags: [] }}
        returnToProfile={false}
      />
    </PhotoLogSessionProvider>,
  );
}

function photoWithSize(name: string, size: number) {
  const file = new File(["photo"], name, { type: "image/jpeg" });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("PhotoLogCapturePage camera", () => {
  it("adds a phone camera photo through the existing edit and upload flow", async () => {
    renderCapturePage();
    const input = screen.getByLabelText("Phone camera photo") as HTMLInputElement;
    const click = vi.spyOn(input, "click");
    fireEvent.click(screen.getByRole("button", { name: "Use phone camera" }));
    expect(click).toHaveBeenCalledOnce();
    expect(input.accept).toBe("image/*");
    expect(input.getAttribute("capture")).toBe("environment");
    const file = new File(["photo"], "phone.jpg", { type: "image/jpeg" });
    fireEvent.change(input, { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: "View photo 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Done · Save 1 photo" }));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledOnce());
    expect(mocks.upload.mock.calls[0][1]).toMatchObject({
      file,
      cropSettings: { rotation: 90 },
    });
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/doctor/photo-logs/new/saved?patientId=p1"));
  });

  it.each(["Gallery photos", "Phone camera photo"])(
    "rejects oversized photos from %s before upload",
    (inputLabel) => {
      renderCapturePage();
      const file = photoWithSize("large.jpg", 25 * 1024 * 1024 + 1);
      fireEvent.change(screen.getByLabelText(inputLabel), { target: { files: [file] } });

      expect(screen.getByText("This photo is too large (max 25 MB). Lower the camera resolution and try again.").getAttribute("role")).toBe("alert");
      expect(screen.queryByRole("button", { name: "View photo 1" })).toBeNull();
      expect((screen.getByRole("button", { name: "Done · Save 0 photos" }) as HTMLButtonElement).disabled).toBe(true);
      expect(URL.createObjectURL).not.toHaveBeenCalled();
      expect(mocks.upload).not.toHaveBeenCalled();
    },
  );

  it("accepts a photo at the limit from a mixed gallery selection and uploads only it", async () => {
    renderCapturePage();
    const atLimit = photoWithSize("at-limit.jpg", 25 * 1024 * 1024);
    const oversized = photoWithSize("oversized.jpg", 25 * 1024 * 1024 + 1);
    fireEvent.change(screen.getByLabelText("Gallery photos"), { target: { files: [atLimit, oversized] } });

    expect(screen.getByText("This photo is too large (max 25 MB). Lower the camera resolution and try again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "View photo 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "View photo 2" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done · Save 1 photo" }));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledOnce());
    expect(mocks.upload.mock.calls[0][1].file).toBe(atLimit);
  });
});
