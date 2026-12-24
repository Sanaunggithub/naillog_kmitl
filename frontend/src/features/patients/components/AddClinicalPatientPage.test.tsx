import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AddClinicalPatientPage from "./AddClinicalPatientPage";
import { PatientCreationProvider } from "./PatientCreationProvider";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
const router = { push: mocks.push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/patients/api/patients", () => ({
  getNextPatientHn: vi.fn().mockResolvedValue("000124"),
}));

function renderPage() {
  return render(
    <PatientCreationProvider>
      <AddClinicalPatientPage />
    </PatientCreationProvider>,
  );
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: /Add patient/ }));
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe("AddClinicalPatientPage", () => {
  it("shows field errors instead of continuing with invalid details", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(/Patient ID \(HN\)/), { target: { value: "HN 0001" } });
    fireEvent.change(screen.getByLabelText(/First name/), { target: { value: "Somchai2" } });

    submit();

    expect(await screen.findByText(/no spaces/)).toBeTruthy();
    expect(screen.getByText(/Use Thai or English letters/)).toBeTruthy();
    expect(screen.getByText("Enter the patient's last name.")).toBeTruthy();
    expect(screen.getByLabelText(/Patient ID \(HN\)/).getAttribute("aria-invalid")).toBe("true");
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("continues to consent with valid details and keeps them for a reload", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(/Patient ID \(HN\)/), { target: { value: "HN-000123" } });
    fireEvent.change(screen.getByLabelText(/First name/), { target: { value: "สมชาย" } });
    fireEvent.change(screen.getByLabelText(/Last name/), { target: { value: "Jaidee" } });

    submit();

    expect(mocks.push).toHaveBeenCalledWith("/doctor/patients/new/consent");
    await waitFor(() =>
      expect(JSON.parse(sessionStorage.getItem("naillog.newPatientDraft") ?? "{}")).toMatchObject({
        hospitalNumber: "HN-000123",
        firstName: "สมชาย",
        lastName: "Jaidee",
      }),
    );
  });

  it("fills the next HN as the field's value and can switch back to it", async () => {
    renderPage();
    const hn = screen.getByLabelText(/Patient ID \(HN\)/) as HTMLInputElement;
    await waitFor(() => expect(hn.value).toBe("000124"));
    expect(screen.getByText(/filled in automatically/)).toBeTruthy();

    fireEvent.change(hn, { target: { value: "OLD-77" } });
    expect(screen.getByText(/Using the HN you typed/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Use automatic HN" }));
    expect(hn.value).toBe("000124");

    fireEvent.change(screen.getByLabelText(/First name/), { target: { value: "Ann" } });
    fireEvent.change(screen.getByLabelText(/Last name/), { target: { value: "Lee" } });
    submit();

    expect(mocks.push).toHaveBeenCalledWith("/doctor/patients/new/consent");
  });

  it("restores the details saved in this tab", async () => {
    sessionStorage.setItem(
      "naillog.newPatientDraft",
      JSON.stringify({ hospitalNumber: "HN-9", firstName: "Ann", lastName: "Lee" }),
    );
    renderPage();

    await waitFor(() =>
      expect((screen.getByLabelText(/Patient ID \(HN\)/) as HTMLInputElement).value).toBe("HN-9"),
    );
    expect((screen.getByLabelText(/Last name/) as HTMLInputElement).value).toBe("Lee");
  });

  it("refreshes an automatic HN restored from this tab", async () => {
    sessionStorage.setItem(
      "naillog.newPatientDraft",
      JSON.stringify({ hospitalNumber: "000120", autoHospitalNumber: "000120" }),
    );
    renderPage();

    await waitFor(() =>
      expect((screen.getByLabelText(/Patient ID \(HN\)/) as HTMLInputElement).value).toBe(
        "000124",
      ),
    );
  });

  it("keeps Gallery available when camera permission is denied", async () => {
    const getUserMedia = vi.fn().mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    vi.stubGlobal("navigator", Object.create(navigator, {
      mediaDevices: { value: { getUserMedia }, configurable: true },
    }));
    try {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Capture photo" }));
      expect(await screen.findByText("Camera access was blocked. Allow camera access in your browser settings, then try again.")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Gallery" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Try camera again" })).toBeTruthy();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows the full unmirrored frame for both cameras", async () => {
    function stream(facingMode: "environment" | "user") {
      const track = { stop: vi.fn(), addEventListener: vi.fn(), getSettings: () => ({ facingMode }) };
      return { getTracks: () => [track], getVideoTracks: () => [track] };
    }
    const getUserMedia = vi.fn()
      .mockResolvedValueOnce(stream("environment"))
      .mockResolvedValueOnce(stream("user"));
    vi.stubGlobal("navigator", Object.create(navigator, {
      mediaDevices: { value: { getUserMedia }, configurable: true },
    }));
    try {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Capture photo" }));
      const preview = await screen.findByLabelText("Patient photo live camera preview");
      await waitFor(() => expect((preview as HTMLVideoElement).srcObject).toBeTruthy());
      expect(preview.className).not.toContain("-scale-x-100");
      fireEvent.loadedMetadata(preview);
      fireEvent.click(screen.getByRole("button", { name: "Switch camera" }));
      await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
      expect(preview.className).not.toContain("-scale-x-100");
      expect(preview.className).toContain("object-contain");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("passes the phone camera file to the patient draft", async () => {
    vi.stubGlobal("URL", { ...URL, createObjectURL: vi.fn(() => "blob:patient"), revokeObjectURL: vi.fn() });
    try {
      renderPage();
      fireEvent.click(screen.getByRole("button", { name: "Capture photo" }));
      const input = screen.getByLabelText("Phone camera photo") as HTMLInputElement;
      const click = vi.spyOn(input, "click");
      fireEvent.click(screen.getByRole("button", { name: "Use phone camera" }));
      expect(click).toHaveBeenCalledOnce();
      expect(input.accept).toBe("image/*");
      expect(input.getAttribute("capture")).toBe("environment");
      const file = new File(["photo"], "phone.jpg", { type: "image/jpeg" });
      fireEvent.change(input, { target: { files: [file] } });
      await waitFor(() => expect(screen.getByAltText("Selected patient")).toBeTruthy());
      expect(URL.createObjectURL).toHaveBeenCalledWith(file);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
