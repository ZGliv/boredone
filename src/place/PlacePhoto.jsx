import React, { useState } from "react";
import { photoCredit, photoSrc } from "../city/placePhotos.js";

// A place's photo with its one line of credit: author and licence for an openly
// licensed one, the site it came from for a venue's own. No photo, or one that
// will not load, leaves nothing (onNone hears of it). width: about how wide it
// stands, in CSS px.
export default function PlacePhoto({ photo, own = "", name, width = 480, className = "", onNone, children }) {
  const wide = own || photoSrc(photo, width * 1.5), [failed, setFailed] = useState([]);
  // An old, small original has no large version: then the card's size will do.
  const left = [wide, own ? "" : photo?.card].filter((url) => url && !failed.includes(url)), src = left[0], credit = !own && photoCredit(photo);
  if (!src) return null;
  return (
    <figure className={`photo ${className}`}>
      <div className="photo-frame">
        <img key={src} src={src} crossOrigin={!own && photo.remoteKey ? "anonymous" : undefined} referrerPolicy={!own && photo.site ? "no-referrer" : undefined} alt={own ? `Your photo of ${name}` : ""} loading="lazy" decoding="async" onError={() => { setFailed((was) => [...was, src]); if (left.every((url) => url === src)) onNone?.(); }} />
        {children}
      </div>
      {credit && <figcaption>
        {credit.href ? <a href={credit.href} target="_blank" rel="noreferrer">{credit.text}</a> : credit.text}
        {credit.licence && <> · {credit.licenceHref ? <a href={credit.licenceHref} target="_blank" rel="noreferrer">{credit.licence}</a> : credit.licence}</>}
        {photo.kind === "licensed" && photo.remoteKey && " · cropped"}
      </figcaption>}
    </figure>
  );
}
