import { memo, useEffect, useRef, useState } from "react";
import type { Theme } from "../types";

interface StudioBackdropProps {
  theme: Theme;
}

/**
 * Full-bleed looping background video (`bg-animation.mp4`) with theme-calibrated
 * readability scrims, tab-visibility pause, and reduced-motion support.
 */
export const StudioBackdrop = memo(function StudioBackdrop({
  theme,
}: StudioBackdropProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const isDark = theme === "dark";
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    const reducedQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => setPrefersReducedMotion(reducedQuery.matches);
    reducedQuery.addEventListener("change", onMotionChange);
    return () => reducedQuery.removeEventListener("change", onMotionChange);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || prefersReducedMotion) return;

    const syncPlayback = () => {
      if (document.hidden) {
        video.pause();
      } else {
        void video.play().catch(() => {});
      }
    };

    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    return () => document.removeEventListener("visibilitychange", syncPlayback);
  }, [prefersReducedMotion]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {!prefersReducedMotion && (
        <video
          ref={videoRef}
          src="/bg-animation.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          className={`h-full w-full object-cover scale-[1.16] transition-opacity duration-300 ${
            isDark
              ? "opacity-65"
              : "opacity-80 brightness-[0.78] contrast-[1.12] saturate-110"
          }`}
        />
      )}
      <div
        className="absolute inset-0"
        style={{
          background: isDark
            ? "linear-gradient(125deg, rgba(11, 12, 16, 0.84) 0%, rgba(11, 12, 16, 0.56) 55%, rgba(11, 12, 16, 0.72) 100%)"
            : "linear-gradient(125deg, rgba(241, 245, 252, 0.64) 0%, rgba(226, 232, 245, 0.42) 55%, rgba(235, 240, 250, 0.54) 100%)",
        }}
      />
    </div>
  );
});
