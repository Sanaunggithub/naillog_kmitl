"use client";

import { useEffect, useRef, useState } from "react";

type FacingMode = "environment" | "user";
type CameraStatus = "loading" | "ready" | "error";
export type CameraZoom = { min: number; max: number; step: number; value: number };
type ZoomCapabilities = MediaTrackCapabilities & { zoom?: { min: number; max: number; step: number } };
type ZoomSettings = MediaTrackSettings & { zoom?: number };
type ZoomConstraint = MediaTrackConstraintSet & { zoom: number };
const CAMERA_PREFERENCE = "naillog.cameraFacingMode";

function getCameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Camera access was blocked. Allow camera access in your browser settings, then try again.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No camera was found. Connect a camera or add a photo from Gallery.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "The camera is in use by another app. Close it and try again.";
    }
  }
  return "Could not start the camera. Check your camera connection and try again.";
}

export function useCamera(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [facingMode, setFacingMode] = useState<FacingMode>("environment");
  const [actualFacingMode, setActualFacingMode] = useState<FacingMode>("environment");
  const [status, setStatus] = useState<CameraStatus>("loading");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);
  const [zoom, setZoomState] = useState<CameraZoom | null>(null);
  const [zoomError, setZoomError] = useState("");
  const [zoomChanging, setZoomChanging] = useState(false);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const zoomQueue = useRef<{ track: MediaStreamTrack; pending: number | null; applied: number } | null>(null);

  useEffect(() => {
    if (sessionStorage.getItem(CAMERA_PREFERENCE) === "user") {
      setFacingMode("user");
    }
    setPreferenceLoaded(true);
  }, []);

  useEffect(() => {
    if (!enabled || !preferenceLoaded) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    const video = videoRef.current;
    setStatus("loading");
    setError("");
    setZoomState(null);
    setZoomError("");
    setZoomChanging(false);
    zoomQueue.current = null;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Live camera preview requires camera access over HTTPS or localhost. You can still add a photo from Gallery.");
        setStatus("error");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 4096 },
            height: { ideal: 2160 },
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        if (!video) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error("Camera preview is not available on this page.");
        }
        const track = stream.getVideoTracks()[0];
        trackRef.current = track ?? null;
        const settings = track?.getSettings() as ZoomSettings | undefined;
        const reportedFacing = settings?.facingMode;
        if (typeof track?.getCapabilities === "function") {
          const capability = (track.getCapabilities() as ZoomCapabilities).zoom;
          if (capability && Number.isFinite(capability.min) && Number.isFinite(capability.max) &&
              Number.isFinite(capability.step) && capability.step > 0 && capability.max > capability.min) {
            setZoomState({ ...capability, value: settings?.zoom ?? capability.min });
          }
        }
        setActualFacingMode(
          reportedFacing === "user" || reportedFacing === "environment"
            ? reportedFacing
            : facingMode,
        );
        video.srcObject = stream;
        stream.getVideoTracks().forEach((track) => {
          track.addEventListener("ended", () => {
            if (!cancelled) {
              setError("The camera stopped. Try starting the preview again.");
              setStatus("error");
              setZoomState(null);
            }
          }, { once: true });
        });
      } catch (caught) {
        if (cancelled) return;
        setError(getCameraErrorMessage(caught));
        setStatus("error");
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      trackRef.current = null;
      zoomQueue.current = null;
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [enabled, facingMode, attempt, preferenceLoaded]);

  function switchCamera() {
    const next = facingMode === "environment" ? "user" : "environment";
    sessionStorage.setItem(CAMERA_PREFERENCE, next);
    setFacingMode(next);
  }

  async function setZoom(value: number) {
    const track = trackRef.current;
    if (!track || !zoom || !Number.isFinite(value)) return;
    const next = Number(Math.min(zoom.max, Math.max(zoom.min, value)).toPrecision(12));
    setZoomState({ ...zoom, value: next });
    if (zoomQueue.current?.track === track) {
      zoomQueue.current.pending = next;
      return;
    }
    const queue = { track, pending: next as number | null, applied: zoom.value };
    zoomQueue.current = queue;
    setZoomChanging(true);
    setZoomError("");
    try {
      while (queue.pending !== null && zoomQueue.current === queue) {
        const requested = queue.pending;
        queue.pending = null;
        await track.applyConstraints({ advanced: [{ zoom: requested } as ZoomConstraint] });
        if (zoomQueue.current !== queue) return;
        queue.applied = (track.getSettings() as ZoomSettings).zoom ?? requested;
        if (queue.pending === null) setZoomState({ ...zoom, value: queue.applied });
      }
    } catch {
      if (zoomQueue.current === queue) {
        setZoomState({ ...zoom, value: queue.applied });
        setZoomError("Could not change camera zoom. Please try again.");
      }
    } finally {
      if (zoomQueue.current === queue) {
        zoomQueue.current = null;
        setZoomChanging(false);
      }
    }
  }

  return {
    videoRef,
    status,
    error,
    isFrontCamera: actualFacingMode === "user",
    zoom,
    zoomError,
    zoomChanging,
    setZoom,
    markReady: () => setStatus("ready"),
    retry: () => setAttempt((value) => value + 1),
    switchCamera,
  };
}

export async function captureCameraFile(video: HTMLVideoElement, name: string) {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error("Wait for the camera preview to start before taking a photo.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare the camera image.");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error("Could not create an image from the preview."));
    }, "image/jpeg", 1);
  });
  return new File([blob], name, { type: blob.type || "image/jpeg" });
}
