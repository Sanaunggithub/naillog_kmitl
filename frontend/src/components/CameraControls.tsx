"use client";

import { useRef, type ChangeEvent } from "react";
import type { CameraZoom } from "@/lib/use-camera";

export function CameraZoomControls({
  zoom,
  error,
  changing,
  onZoom,
}: {
  zoom: CameraZoom | null;
  error: string;
  changing: boolean;
  onZoom: (value: number) => Promise<void>;
}) {
  if (!zoom) {
    return <p className="text-center text-xs text-[#625b56]">Zoom is not available on this device. Use the phone camera instead.</p>;
  }
  return (
    <div>
      <div className="flex items-center gap-3">
        <button aria-label="Zoom out" className="rounded-lg border border-[#e5dfdb] bg-white px-3 py-1 text-lg disabled:opacity-50" disabled={changing || zoom.value <= zoom.min} onClick={() => void onZoom(zoom.value - zoom.step)} type="button">−</button>
        <input aria-label="Camera zoom" className="min-w-0 flex-1 accent-[#d94b00]" max={zoom.max} min={zoom.min} onChange={(event) => void onZoom(Number(event.target.value))} step={zoom.step} type="range" value={zoom.value} />
        <button aria-label="Zoom in" className="rounded-lg border border-[#e5dfdb] bg-white px-3 py-1 text-lg disabled:opacity-50" disabled={changing || zoom.value >= zoom.max} onClick={() => void onZoom(zoom.value + zoom.step)} type="button">+</button>
        <span className="text-xs font-semibold text-[#625b56]">{Number(zoom.value.toFixed(2))}×</span>
      </div>
      {error && <p className="mt-1 text-xs text-[#b42318]" role="alert">{error}</p>}
    </div>
  );
}

export function PhoneCameraInput({ onChange, disabled = false }: {
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <input accept="image/*" aria-label="Phone camera photo" capture="environment" className="hidden" onChange={onChange} ref={inputRef} type="file" />
      <button className="rounded-[10px] border border-[#e5dfdb] bg-white px-3 py-2 text-xs font-semibold text-[#625b56] disabled:opacity-50" disabled={disabled} onClick={() => inputRef.current?.click()} type="button">Use phone camera</button>
    </>
  );
}
