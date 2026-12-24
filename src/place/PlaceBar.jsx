import React, { useEffect, useRef, useState } from "react";
import { IconButton } from "../ui";

// The way back and the X, over the photo when there is one; they stay as the
// page scrolls. Before any words get to them they stand on a solid bar, and
// once the name has gone under it, the bar says it.
const BAR = 56;
export default function PlaceBar({ back, onBack, onClose }) {
  const bar = useRef(null), [name, setName] = useState(""), [solid, setSolid] = useState(false);
  useEffect(() => {
    const scroller = bar.current.parentElement, title = scroller.querySelector(".place-text h1");
    if (!title) return;
    const words = title.closest(".place-text").firstElementChild;
    const look = () => {
      const top = scroller.getBoundingClientRect().top, first = words.getBoundingClientRect().top - top, down = scroller.scrollTop;
      // Without a photo the words start higher than the bar is deep: there it
      // waits until they reach the handle.
      setSolid(down > 0 && first < Math.min(BAR, first + down - 12));
      setName(down > 0 && title.getBoundingClientRect().bottom - top < BAR ? title.textContent : "");
    };
    look();
    scroller.addEventListener("scroll", look, { passive: true });
    return () => scroller.removeEventListener("scroll", look);
  }, []);
  return (
    <div ref={bar} className={`place-bar${solid ? " is-solid" : ""}`}>
      {back && <IconButton icon="back" label={`Back to ${back}`} className="page-back" onClick={onBack} />}
      <span className="place-bar-name" aria-hidden="true">{name}</span>
      <IconButton icon="close" label="Close, back to the map" className="page-close" onClick={onClose} />
    </div>
  );
}
