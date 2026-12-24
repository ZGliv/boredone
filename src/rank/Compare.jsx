// "Which did you like more?": the new place on the left, one you have ranked on
// the right, until its spot is known (album/compare.js). Shown in the visit's
// form and when you put waiting places in order. Give it a key that changes
// with the places, so a list changed elsewhere starts the questions again.
//   place, own: the new place and your photo of it
//   rivals: the visits it could stand among, best first
//   look(visit): that visit's place, with its photo
//   onPlaced(at): it goes before that one of them; onSkip(): not now
import React, { useEffect, useRef, useState } from "react";
import { answer, start } from "../album/compare.js";
import { kindLabel } from "../city/placeText";
import { normalizeKind } from "../venues";
import PlaceThumb from "../place/PlaceThumb";
import { Button } from "../ui";
import "./rank.css";

const HOLD = 150, SETTLE = 350;
// What an answer brings up stands where the cards were, so the second tap of a
// hurried pair would land on something nobody has read: the next question, a row
// of the ranking, the page below. For a moment nothing but the foot hears it.
function settle() {
  const deaf = (event) => { if (!event.target.closest?.(".panel-foot")) { event.preventDefault(); event.stopPropagation(); } };
  window.addEventListener("click", deaf, true);
  setTimeout(() => window.removeEventListener("click", deaf, true), SETTLE);
}

export default function Compare({ place, own = "", rivals, look, onPlaced, onSkip }) {
  const [state, setState] = useState(() => start(rivals.map((o) => ({ kind: normalizeKind(o.place.category) })), normalizeKind(place.category)));
  // The one you pressed keeps its outline for a moment before the next pair.
  const [liked, setLiked] = useState(""), timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const rival = rivals[state.ask], name = place.name || "This place";
  function press(which) {
    if (liked) return;
    setLiked(which);
    timer.current = setTimeout(() => {
      setLiked("");
      settle();
      const next = answer(state, which);
      if (next.at == null) setState(next); else onPlaced(next.at);
    }, HOLD);
  }
  // Only what is on the card changes with the question; the button stays, and
  // the focus on it.
  const card = (which, id, title, shown, photo) => (
    <button type="button" className={`versus-card${liked === which ? " is-liked" : ""}`} aria-label={`I liked ${title} more`} onClick={() => press(which)}>
      <span key={id} className="versus-in">
        <PlaceThumb place={shown} own={photo} size={160} />
        <b>{title}</b><small>{kindLabel(shown.category)}</small>
      </span>
    </button>
  );
  return (
    <div className="versus" role="group" aria-label="Which did you like more?">
      <h2 className="group-title">Which did you like more?</h2>
      <div className="versus-pair">
        {card("new", "new", name, place, own)}
        {card("old", rival.id, rival.place.name, look(rival), rival.photos[0])}
      </div>
      <div className="versus-out">
        <Button kind="text" onClick={() => press("close")}>Too close to call</Button>
        <Button kind="text" onClick={() => { settle(); onSkip(); }}>Skip</Button>
      </div>
      <span className="sr-only" role="status">{`${name}, or ${rival.place.name}?`}</span>
    </div>
  );
}
