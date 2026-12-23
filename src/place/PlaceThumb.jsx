import React, { useState } from "react";
import { photoSrc } from "../city/placePhotos.js";
import { Icon, kindIcon } from "../ui";

// A place in small, the same everywhere: your photo of it, else its own photo,
// else its kind's icon on a pale tile. state adds the mark for been or saved.
export default function PlaceThumb({ place, state = "", own = "", size = 56 }) {
  const [failed, setFailed] = useState(false), src = own || photoSrc(place?.mapPhoto, size * 2);
  return (
    <span className="thumb" style={size === 56 ? undefined : { width: size, height: size }}>
      {src && !failed ? <img src={src} alt="" loading="lazy" decoding="async" crossOrigin={!own && place.mapPhoto?.remoteKey ? "anonymous" : undefined} referrerPolicy={!own && place.mapPhoto?.site ? "no-referrer" : undefined} onError={() => setFailed(true)} />
        : <Icon name={kindIcon(place?.category)} size={Math.round(size * 0.44)} />}
      {state && <span className={`thumb-mark${state === "done" ? "" : " is-saved"}`}><Icon name={state === "done" ? "check" : "bookmark"} size={11} fill={state !== "done"} /></span>}
    </span>
  );
}
