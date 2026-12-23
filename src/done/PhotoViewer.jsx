import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import useScreen from "../place/useScreen";
import { IconButton } from "../ui";
import useBackStep from "../ui/useBackStep.js";

// One photo, full screen. Arrows, Escape and Back work; swipe left/right moves.
export default function PhotoViewer({ photos, index, name, onIndex, onClose }) {
  const screen = useScreen(onClose), start = useRef(null);
  useBackStep(onClose);
  const step = (by) => onIndex((i) => Math.max(0, Math.min(photos.length - 1, i + by)));
  useEffect(() => {
    const key = (e) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  return createPortal(
    <div ref={screen} className="viewer" role="dialog" aria-modal="true" aria-label={name} tabIndex={-1}
      onPointerDown={(e) => { start.current = e.clientX; }}
      onPointerUp={(e) => {
        const dx = e.clientX - (start.current ?? e.clientX);
        if (Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
        start.current = null;
      }}>
      <div className="viewer-bar">
        <span aria-live="polite">{photos.length > 1 && `${index + 1} of ${photos.length}`}</span>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </div>
      <img src={photos[index]} alt={`Photo ${index + 1} from ${name}`} draggable={false} />
      {photos.length > 1 && (
        <div className="viewer-bar">
          <IconButton icon="back" label="Previous photo" disabled={index === 0} onClick={() => step(-1)} />
          <IconButton icon="forward" label="Next photo" disabled={index === photos.length - 1} onClick={() => step(1)} />
        </div>
      )}
    </div>,
    document.body,
  );
}
