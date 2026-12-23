import React from "react";
import { IconButton } from "../ui";

// The way back and the X, over the photo when there is one; they stay as the
// page scrolls under them.
export default function PlaceBar({ back, onBack, onClose }) {
  return (
    <div className="place-bar">
      {back ? <IconButton icon="back" label={`Back to ${back}`} className="page-back" onClick={onBack} /> : <span />}
      <IconButton icon="close" label="Close, back to the map" className="page-close" onClick={onClose} />
    </div>
  );
}
