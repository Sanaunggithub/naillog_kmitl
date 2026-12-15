import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureCameraFile, useCamera } from "./use-camera";

function Camera({ enabled = true }: { enabled?: boolean }) {
  const camera = useCamera(enabled);
  return (
    <>
      {enabled && <video data-testid="preview" ref={camera.videoRef} onLoadedMetadata={camera.markReady} />}
      <span data-testid="status">{camera.status}</span>
      <span data-testid="facing">{camera.isFrontCamera ? "user" : "environment"}</span>
      <span role="alert">{camera.error}</span>
      <button onClick={camera.switchCamera}>Switch camera</button>
    </>
  );
}

function mockStream(facingMode: "user" | "environment") {
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn(),
    getSettings: () => ({ facingMode }),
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
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => callback(new Blob(["photo"], { type: "image/jpeg" })));
    const file = await captureCameraFile(video, "patient.jpg");
    expect(drawImage).toHaveBeenCalledWith(video, 0, 0, 1280, 720);
    expect(file.name).toBe("patient.jpg");
    expect(file.type).toBe("image/jpeg");
  });
});
