"use client";

import { useEffect, useRef } from "react";

export type CameraProblem = "denied" | "failed" | "load";

/** Reads QR codes with the camera while it is on the page. The picture stays on this phone. */
export default function QrCamera({ onRead, onProblem }: { onRead: (text: string) => void; onProblem: (problem: CameraProblem) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  // Always the newest functions, without starting the camera again.
  const tell = useRef({ onRead, onProblem });
  useEffect(() => {
    tell.current = { onRead, onProblem };
  });

  useEffect(() => {
    let over = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let last = { text: "", at: 0 };

    async function start() {
      try {
        // Asked first, so that the phone's own question appears straight after the tap.
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
      } catch (error) {
        if (!over) tell.current.onProblem((error as Error)?.name === "NotAllowedError" ? "denied" : "failed");
        return;
      }
      const view = video.current;
      if (over || !view) return stream.getTracks().forEach((t) => t.stop());
      view.srcObject = stream;
      await view.play().catch(() => {});
      const readQr = await import("jsqr").then((m) => m.default).catch(() => null);
      if (over) return;
      if (!readQr) return tell.current.onProblem("load");
      const canvas = document.createElement("canvas");
      const pen = canvas.getContext("2d", { willReadFrequently: true })!;

      const look = () => {
        if (over) return;
        if (view.videoWidth > 0) {
          // The middle square is where people hold the label. A smaller picture keeps old phones quick.
          const side = Math.min(view.videoWidth, view.videoHeight);
          canvas.width = canvas.height = Math.min(side, 640);
          pen.drawImage(view, (view.videoWidth - side) / 2, (view.videoHeight - side) / 2, side, side, 0, 0, canvas.width, canvas.height);
          const seen = readQr(pen.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: "dontInvert" });
          if (seen?.data) {
            // A label that stays in front of the camera counts once. Take it away for a moment to scan it again.
            const again = seen.data === last.text && Date.now() - last.at < 1500;
            last = { text: seen.data, at: Date.now() };
            if (!again) tell.current.onRead(seen.data);
          }
        }
        timer = setTimeout(look, 150);
      };
      look();
    }
    void start();
    return () => {
      over = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="relative mx-auto mb-4 aspect-square w-full max-w-sm overflow-hidden rounded-2xl bg-night">
      <video ref={video} muted playsInline className="h-full w-full object-cover" />
      <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-4 border-white/80" />
    </div>
  );
}
