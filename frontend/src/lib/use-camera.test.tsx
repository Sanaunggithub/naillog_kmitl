import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureCameraFile, useCamera } from "./use-camera";
import { CameraZoomControls } from "@/components/CameraControls";

function Camera({ enabled = true }: { enabled?: boolean }) {
  const camera = useCamera(enabled);
  return (
    <>
      {enabled && <video data-testid="preview" ref={camera.videoRef} onLoadedMetadata={camera.markReady} />}
      <span data-testid="status">{camera.status}</span>
      <span data-testid="facing">{camera.isFrontCamera ? "user" : "environment"}</span>
      <span role="alert">{camera.error}</span>
      {camera.status === "ready" && <CameraZoomControls zoom={camera.zoom} error={camera.zoomError} changing={camera.zoomChanging} onZoom={camera.setZoom} />}
      <button onClick={camera.switchCamera}>Switch camera</button>
    </>
  );
}

function mockStream(facingMode: "user" | "environment", zoom?: { min: number; max: number; step: number }) {
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn(),
    getSettings: () => ({ facingMode }),
    getCapabilities: vi.fn(() => zoom ? { zoom } : {}),
    applyConstraints: vi.fn().mockResolvedValue(undefined),
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { stream, track };
}

const getUserMedia = vi.fn();

beforeEach(() => {
  sessionStorage.clear();
  getUserMedia.mockReset();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("useCamera (FR-CAM-01)", () => {
  it("requests a high-resolution rear camera without audio and stops it on unmount", async () => {
    const rear = mockStream("environment");
    getUserMedia.mockResolvedValue(rear.stream);
    const page = render(<Camera />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { facingMode: { ideal: "environment" }, width: { ideal: 4096 }, height: { ideal: 2160 } },
    }));
    await waitFor(() => expect((screen.getByTestId("preview") as HTMLVideoElement).srcObject).toBe(rear.stream));
    page.unmount();
    expect(rear.track.stop).toHaveBeenCalledOnce();
  });

  it("stops the old stream before switching, and remembers the selection for the tab", async () => {
    const rear = mockStream("environment");
    const front = mockStream("user");
    getUserMedia.mockResolvedValueOnce(rear.stream).mockImplementationOnce(() => {
      expect(rear.track.stop).toHaveBeenCalledOnce();
      return Promise.resolve(front.stream);
    }).mockResolvedValue(front.stream);
    const page = render(<Camera />);
    await waitFor(() => expect((screen.getByTestId("preview") as HTMLVideoElement).srcObject).toBe(rear.stream));
    fireEvent.click(screen.getByText("Switch camera"));
    await waitFor(() => expect(screen.getByTestId("facing").textContent).toBe("user"));
    expect(getUserMedia).toHaveBeenNthCalledWith(2, {
      audio: false,
      video: { facingMode: { ideal: "user" }, width: { ideal: 4096 }, height: { ideal: 2160 } },
    });
    page.unmount();
    expect(front.track.stop).toHaveBeenCalledOnce();
    render(<Camera />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(3));
    expect(getUserMedia.mock.calls[2][0].video.facingMode).toEqual({ ideal: "user" });
  });

  it("works with one camera when the browser returns a different facing mode", async () => {
    const onlyCamera = mockStream("user");
    getUserMedia.mockResolvedValue(onlyCamera.stream);
    render(<Camera />);
    await waitFor(() => expect(screen.getByTestId("facing").textContent).toBe("user"));
    expect((screen.getByTestId("preview") as HTMLVideoElement).srcObject).toBe(onlyCamera.stream);
  });

  it("reports permission denial without retrying", async () => {
    getUserMedia.mockRejectedValue(new DOMException("Denied", "NotAllowedError"));
    render(<Camera />);
    expect(await screen.findByText("Camera access was blocked. Allow camera access in your browser settings, then try again.")).toBeTruthy();
    expect(screen.getByTestId("status").textContent).toBe("error");
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it("stops a stream that resolves after unmount", async () => {
    const rear = mockStream("environment");
    let resolve!: (stream: MediaStream) => void;
    getUserMedia.mockReturnValue(new Promise<MediaStream>((done) => { resolve = done; }));
    const page = render(<Camera />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    page.unmount();
    await act(async () => resolve(rear.stream));
    expect(rear.track.stop).toHaveBeenCalledOnce();
  });

  it("captures the raw video without mirroring the stored image", async () => {
    const video = document.createElement("video");
    Object.defineProperties(video, { videoWidth: { value: 1280 }, videoHeight: { value: 720 } });
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
    const toBlob = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => callback(new Blob(["photo"], { type: "image/jpeg" })));
    const file = await captureCameraFile(video, "patient.jpg");
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 1280, 720);
    expect(file.name).toBe("patient.jpg");
    expect(file.type).toBe("image/jpeg");
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 1);
  });

  it("shows hardware zoom and applies slider and button constraints", async () => {
    const rear = mockStream("environment", { min: 1, max: 3, step: 0.5 });
    getUserMedia.mockResolvedValue(rear.stream);
    render(<Camera />);
    await waitFor(() => expect(rear.track.getCapabilities).toHaveBeenCalled());
    fireEvent.loadedMetadata(screen.getByTestId("preview"));
    fireEvent.change(screen.getByRole("slider", { name: "Camera zoom" }), { target: { value: "2" } });
    await waitFor(() => expect(rear.track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ zoom: 2 }] }));
    await waitFor(() => expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("2"));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await waitFor(() => expect(rear.track.applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ zoom: 2.5 }] }));
  });

  it("hides zoom and shows the alternative when the track lacks zoom", async () => {
    const rear = mockStream("environment");
    getUserMedia.mockResolvedValue(rear.stream);
    render(<Camera />);
    await waitFor(() => expect(rear.track.getCapabilities).toHaveBeenCalled());
    fireEvent.loadedMetadata(screen.getByTestId("preview"));
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByText("Zoom is not available on this device. Use the phone camera instead.")).toBeTruthy();
  });

  it("resets zoom on camera switch and reports constraint failures", async () => {
    const rear = mockStream("environment", { min: 1, max: 3, step: 1 });
    const front = mockStream("user", { min: 1, max: 2, step: 1 });
    getUserMedia.mockResolvedValueOnce(rear.stream).mockResolvedValueOnce(front.stream);
    render(<Camera />);
    await waitFor(() => expect(rear.track.getCapabilities).toHaveBeenCalled());
    fireEvent.loadedMetadata(screen.getByTestId("preview"));
    rear.track.applyConstraints.mockRejectedValueOnce(new Error("unsupported"));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(await screen.findByText("Could not change camera zoom. Please try again.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    await waitFor(() => expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("2"));
    fireEvent.click(screen.getByText("Switch camera"));
    await waitFor(() => expect(front.track.getCapabilities).toHaveBeenCalled());
    fireEvent.loadedMetadata(screen.getByTestId("preview"));
    expect((screen.getByRole("slider") as HTMLInputElement).value).toBe("1");
    expect(screen.queryByText("Could not change camera zoom. Please try again.")).toBeNull();
  });

  it("applies the latest slider value after an in-flight zoom change", async () => {
    const rear = mockStream("environment", { min: 1, max: 4, step: 1 });
    let finish!: () => void;
    rear.track.applyConstraints.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    getUserMedia.mockResolvedValue(rear.stream);
    render(<Camera />);
    await waitFor(() => expect(rear.track.getCapabilities).toHaveBeenCalled());
    fireEvent.loadedMetadata(screen.getByTestId("preview"));
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "2" } });
    fireEvent.change(slider, { target: { value: "3" } });
    fireEvent.change(slider, { target: { value: "4" } });
    expect(rear.track.applyConstraints).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await waitFor(() => expect(rear.track.applyConstraints).toHaveBeenLastCalledWith({ advanced: [{ zoom: 4 }] }));
    expect(rear.track.applyConstraints).toHaveBeenCalledTimes(2);
    await waitFor(() => expect((slider as HTMLInputElement).value).toBe("4"));
  });
});
