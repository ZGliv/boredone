import React, { useState } from "react";
import { Button, Sheet } from "../ui";
import { answerRanking, finishRanking, rankedVisits, RANK_GROUPS, startRanking } from "./ranks.js";
import ShareCard from "./ShareCard";
import Stamp from "./Stamp";

// Right after a visit is saved: the stamp lands, a few "better or worse"
// questions place it among your others, and a new level is announced.
//   visit: the saved record; effect: stampEffect() or null when the place is
//   not on this city's list; onRanks(next) stores the order
export default function AfterVisit({ visit, effect, outings, ranks, onRanks, cityName, stamps, visits, onClose }) {
  const [ranking, setRanking] = useState(() => startRanking(ranks, outings, visit));
  const [step, setStep] = useState(effect ? "stamp" : "rank"), [result, setResult] = useState(null);

  function settle(state) {
    const next = finishRanking(ranks, state);
    onRanks(next);
    const rows = rankedVisits(next, outings, state.group), at = rows.findIndex((row) => row.outing.id === visit.id);
    setResult(at < 0 ? null : { score: rows[at].score, at: at + 1, of: rows.length, group: RANK_GROUPS.find((g) => g.id === state.group).name });
    setStep("ranked");
  }
  function answer(better) {
    const next = answerRanking(ranking, better);
    setRanking(next);
    if (!next.against) settle(next);
  }
  const choice = (outing, better) => (
    <button type="button" className="versus" onClick={() => answer(better)}>
      {outing.photos[0] ? <img src={outing.photos[0]} alt="" /> : <Stamp size="sm" place={{ ...outing.place, number: "" }} date={outing.visitDate} />}
      <span>{outing.place.name}</span>
    </button>
  );
  const finish = (close) => (effect?.level && step !== "level" ? setStep("level") : close());

  return (
    <Sheet label="Visit saved" onClose={onClose} className="after-sheet">
      {(close) => <>
        {step === "stamp" && <div className="after">
          <div className="after-stamp"><Stamp size="lg" place={effect.stamp} photo={visit.photos[0]} date={visit.visitDate} /></div>
          <h2 className="after-title">Stamp {effect.done} of {effect.total}</h2>
          <p className="after-line">{effect.set.done === effect.set.total ? `${effect.set.name} finished in ${cityName}` : `${effect.set.name}: ${effect.set.done} of ${effect.set.total} in ${cityName}`}</p>
          <Button variant="primary" block onClick={() => { if (ranking?.against) setStep("rank"); else if (ranking) settle(ranking); else finish(close); }}>
            {ranking?.against ? "Rank it" : ranking ? "See your score" : effect.level ? "Next" : "Done"}</Button>
        </div>}

        {step === "rank" && ranking?.against && <div className="after">
          <h2 className="after-title">Which was better?</h2>
          <div className="versus-pair">{choice(visit, true)}<span className="versus-or">or</span>{choice(ranking.against, false)}</div>
          <Button variant="text" block onClick={() => settle({ ...ranking, lo: ranking.mid })}>Too close to call</Button>
        </div>}

        {step === "ranked" && <div className="after">
          {result && <>
            <p className="after-score t-num">{result.score.toFixed(1)}</p>
            <h2 className="after-title">{visit.place.name}</h2>
            <p className="after-line">{result.of === 1 ? `Your first in ${result.group}` : `No. ${result.at} of ${result.of} in ${result.group}`}</p>
          </>}
          <Button variant="primary" block onClick={() => finish(close)}>{effect?.level ? "Next" : "Done"}</Button>
        </div>}

        {step === "level" && <div className="after">
          <ShareCard cityName={cityName} stamps={stamps} visits={visits} outings={outings} standing={effect.level} />
          <h2 className="after-title">{effect.level.complete ? `You finished ${cityName}` : `${effect.level.name} of ${cityName}`}</h2>
          <p className="after-line">{effect.level.complete ? "Every stamp in the album." : `${effect.level.at} stamps. ${effect.level.toNext} to the next level.`}</p>
          <Button variant="text" block onClick={close}>Done</Button>
        </div>}
      </>}
    </Sheet>
  );
}
