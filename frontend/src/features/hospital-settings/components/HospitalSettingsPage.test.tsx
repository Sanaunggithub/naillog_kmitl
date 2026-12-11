import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api-client";
import HospitalSettingsPage from "./HospitalSettingsPage";
vi.mock("@/components/layouts/admin-sidebar", () => ({
  AdminSidebar: () => <nav><a href="/hospital-admin/invitations">Invitations</a><a href="/hospital-admin/settings" aria-current="page">Hospital settings</a></nav>,
}));

const mocks = vi.hoisted(() => ({
  getHospital: vi.fn(), listVersions: vi.fn(), getVersion: vi.fn(), createVersion: vi.fn(),
  saveVersion: vi.fn(), previewVersion: vi.fn(), publishVersion: vi.fn(), getOutdatedPatients: vi.fn(),
  router: { replace: vi.fn() },
}));
vi.mock("../api/hospital-settings", () => mocks);
vi.mock("next/navigation", () => ({ useRouter: () => mocks.router }));

const draft = { id: "d", version: "2", status: "draft", effectiveAt: null, createdAt: "2026-01-01T00:00:00Z", publishedAt: null, translations: { th: "ข้อความไทย", en: "English text" }, signedPatientCount: 0 };
const published = { ...draft, id: "p", version: "1", status: "published", effectiveAt: "2026-01-01T00:00:00Z", publishedAt: "2026-01-01T00:00:00Z", signedPatientCount: 4 };
const hospital = { name: "Hospital A", address: "Address", phone: "123", consent: { status: "published", version: "1", effectiveAt: published.effectiveAt }, warningNoPublishedConsent: false };
function show() { return render(<HospitalSettingsPage hospitalName="Hospital A" />); }
async function loaded() { await screen.findByText("Maintained by the platform administrator"); }

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getHospital.mockResolvedValue(hospital);
  mocks.listVersions.mockResolvedValue([draft, published]);
  mocks.getVersion.mockResolvedValue(published);
  mocks.createVersion.mockResolvedValue(draft);
  mocks.saveVersion.mockImplementation(async (_id, translations) => ({ ...draft, translations }));
  mocks.previewVersion.mockResolvedValue(draft);
  mocks.publishVersion.mockResolvedValue({ ...draft, status: "published" });
  mocks.getOutdatedPatients.mockResolvedValue([{ id: "patient", firstName: "Jane", lastName: "Doe", patientHn: "HN123", consentVersion: "0", consentedAt: "2026-01-01T00:00:00Z" }]);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("hospital settings (FR-HAS-01–05)", () => {
  it("shows a warning and empty state only when publication is missing", async () => {
    mocks.getHospital.mockResolvedValueOnce({ ...hospital, warningNoPublishedConsent: true, consent: { status: "missing", version: null, effectiveAt: null } });
    mocks.listVersions.mockResolvedValueOnce([]);
    show(); await loaded();
    expect(screen.getByText(/No consent statement is published/)).toBeTruthy();
    expect(screen.getByText("No versions yet")).toBeTruthy();
    expect(mocks.getOutdatedPatients).not.toHaveBeenCalled();
  });
  it("shows current text, history and outdated patients in Bangkok time", async () => {
    show(); await loaded();
    expect(screen.queryByText(/No consent statement is published/)).toBeNull();
    expect(screen.getByText("Jane Doe")).toBeTruthy();
    expect(screen.getByText("HN123")).toBeTruthy();
    expect(screen.getAllByText(/1 Jan 2026, 07:00 ICT/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not available")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Hospital settings" }).getAttribute("aria-current")).toBe("page");
  });
  it.each(["published", "superseded"])("opens %s versions read-only", async (status) => {
    mocks.getVersion.mockResolvedValueOnce({ ...published, status });
    show(); await loaded();
    fireEvent.click(screen.getByRole("button", { name: "Version 1" }));
    const section = await screen.findByRole("region", { name: "Selected version" });
    expect(within(section).queryByRole("textbox")).toBeNull();
    expect(within(section).queryByRole("button", { name: "Edit" })).toBeNull();
    fireEvent.click(within(section).getByRole("button", { name: "English" }));
    expect(within(section).getByText("English text")).toBeTruthy();
  });
  it("creates and saves a draft and warns about unsaved changes", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    mocks.listVersions.mockResolvedValueOnce([published]);
    show(); await loaded();
    fireEvent.click(screen.getByRole("button", { name: "Create new version" }));
    expect(await screen.findByText("Draft created successfully.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Thai/), { target: { value: "New Thai" } });
    expect((screen.getByRole("button", { name: "Preview" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Save the draft to preview it")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(mocks.previewVersion).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close editor" }));
    expect(window.confirm).toHaveBeenCalled();
    expect(screen.getByLabelText(/^Thai/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("Draft saved successfully.")).toBeTruthy();
    expect(mocks.saveVersion).toHaveBeenCalledWith("d", { th: "New Thai", en: "English text" });
    expect((screen.getByRole("button", { name: "Preview" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText("Save the draft to preview it")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(mocks.previewVersion).toHaveBeenCalledWith("d");
  });
  it("offers editing instead of creation when drafts exist and keeps multiple drafts available", async () => {
    mocks.listVersions.mockResolvedValueOnce([{ ...draft, id: "d2", version: "3" }, draft, published]);
    show(); await loaded();
    expect(screen.queryByRole("button", { name: "Create new version" })).toBeNull();
    expect(screen.getByText(/There are multiple drafts/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit draft" }));
    expect(screen.getByRole("heading", { name: "Edit draft · Version 3" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^Thai/), { target: { value: "Unsaved" } });
    fireEvent.click(screen.getByRole("button", { name: "Edit draft" }));
    expect((screen.getByLabelText(/^Thai/) as HTMLTextAreaElement).value).toBe("Unsaved");
    expect(screen.getAllByRole("button", { name: "Preview" }).every((item) => (item as HTMLButtonElement).disabled)).toBe(true);
    expect(mocks.createVersion).not.toHaveBeenCalled();
  });
  it("previews saved plain text from the preview endpoint", async () => {
    mocks.previewVersion.mockResolvedValueOnce({ ...draft, translations: { th: "<b>plain</b>\nnext", en: "Preview English" } });
    show(); await loaded(); fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("<b>plain</b> next").tagName).toBe("DIV");
    fireEvent.click(within(dialog).getByRole("button", { name: "English" }));
    expect(within(dialog).getByText("Preview English")).toBeTruthy();
    expect(mocks.previewVersion).toHaveBeenCalledWith("d");
  });
  it("publishes immediately with explicit confirmation and the time of confirmation, then reloads", async () => {
    mocks.listVersions.mockResolvedValueOnce([draft, published])
      .mockResolvedValueOnce([{ ...draft, status: "published", effectiveAt: "2026-01-02T03:30:00Z" }, { ...published, status: "superseded" }]);
    show(); await loaded(); fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Effective immediately")).toBeTruthy();
    expect(within(dialog).queryByLabelText(/Effective date/)).toBeNull();
    expect(within(dialog).getByText("A published version cannot be edited.")).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Confirm publish" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("checkbox"));
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-02T03:30:45.123Z"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm publish" }));
    expect(mocks.publishVersion).toHaveBeenCalledWith("d", "2026-01-02T03:30:45.123Z");
    vi.useRealTimers();
    expect(await screen.findByText("Consent statement published successfully.")).toBeTruthy();
    expect(mocks.listVersions).toHaveBeenCalledTimes(2);
    expect(screen.getByText("superseded")).toBeTruthy();
  });
  it("blocks publication when a language is empty", async () => {
    mocks.listVersions.mockResolvedValueOnce([{ ...draft, translations: { th: " ", en: "text" } }]);
    show(); await loaded(); fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    const dialog = screen.getByRole("dialog"); fireEvent.click(within(dialog).getByRole("checkbox"));
    expect((within(dialog).getByRole("button", { name: "Confirm publish" }) as HTMLButtonElement).disabled).toBe(true);
    expect(mocks.publishVersion).not.toHaveBeenCalled();
  });
  it.each([
    ["CONSENT_TRANSLATIONS_REQUIRED", "Both Thai and English statements must be non-empty"],
    ["CONSENT_VERSION_IMMUTABLE", "This version is no longer a draft"],
    ["CONSENT_VERSION_NOT_PUBLISHED", "This version is no longer published"],
  ])("maps backend error %s", async (code, message) => {
    mocks.publishVersion.mockRejectedValueOnce(new ApiClientError("Conflict", "http", 409, code));
    show(); await loaded(); fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    const dialog = screen.getByRole("dialog"); fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm publish" }));
    expect(await within(dialog).findByText(new RegExp(message))).toBeTruthy();
  });
  it("offers retry for loading errors", async () => {
    mocks.getHospital.mockRejectedValueOnce(new ApiClientError("Network error", "network"));
    show(); expect(await screen.findByText(/Network error/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" })); await loaded();
  });
  it("warns before leaving a modified draft via a sidebar link or page unload", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    show(); await loaded(); fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText(/^English/), { target: { value: "Changed" } });
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    screen.getByRole("link", { name: "Invitations" }).dispatchEvent(event);
    expect(window.confirm).toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
  });
  it.each([
    [400, "Invalid input"],
    [404, "no longer available"],
  ])("reports HTTP %s errors", async (status, message) => {
    mocks.createVersion.mockRejectedValueOnce(new ApiClientError("Bad request", "http", status));
    mocks.listVersions.mockResolvedValueOnce([published]);
    show(); await loaded(); fireEvent.click(screen.getByRole("button", { name: "Create new version" }));
    expect(await screen.findByText(new RegExp(message))).toBeTruthy();
  });
  it("redirects 401 and shows forbidden for 403", async () => {
    mocks.getHospital.mockRejectedValueOnce(new ApiClientError("Unauthorized", "unauthorized", 401));
    const first = show(); await waitFor(() => expect(mocks.router.replace).toHaveBeenCalledWith("/hospital-admin"));
    first.unmount();
    mocks.getHospital.mockRejectedValueOnce(new ApiClientError("Forbidden", "unauthorized", 403));
    show(); expect(await screen.findByText(/You do not have permission/)).toBeTruthy();
  });
});
