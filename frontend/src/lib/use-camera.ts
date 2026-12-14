"use client";

import { useEffect, useRef, useState } from "react";

type FacingMode = "environment" | "user";
type CameraStatus = "loading" | "ready" | "error";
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
        const reportedFacing = stream.getVideoTracks()[0]?.getSettings().facingMode;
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
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [enabled, facingMode, attempt, preferenceLoaded]);

  function switchCamera() {
    const next = facingMode === "environment" ? "user" : "environment";
    sessionStorage.setItem(CAMERA_PREFERENCE, next);
    setFacingMode(next);
  }

  return {
    videoRef,
    status,
    error,
    isFrontCamera: actualFacingMode === "user",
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
    }, "image/jpeg", 0.92);
  });
  return new File([blob], name, { type: blob.type || "image/jpeg" });
}
