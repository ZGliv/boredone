// Everything you have collected, across every city: totals, one card per
// city, your rankings, and the way to Saved, Journal and Settings.
import React, { useEffect, useMemo, useState } from "react";
import { useApp } from "../app/AppContext";
import { targetHash } from "../app/routes";
import { placeLine } from "../city/placeText";
import { albumPlaces, albumRowNear, stampVisits, standing } from "../album/album.js";
import { loadAlbum } from "../album/albumData.js";
import { RANK_GROUPS, rankedVisits } from "../album/ranks.js";
import LevelBar from "../album/LevelBar";
import ShareCard from "../album/ShareCard";
import Stamp from "../album/Stamp";
import { Button, Icon, Row, Sheet } from "../ui";
import "../album/album.css";

const plural = (n, one, many = `${one}s`) => `${n === 1 ? one : many}`;

export default function PassportPage() {
  const { album, outings, done, saves, ranks, navigate, setCityId, cities } = useApp();
  const [others, setOthers] = useState([]), [missing, setMissing] = useState(false), [group, setGroup] = useState("food"), [all, setAll] = useState(false), [sharing, setSharing] = useState(null);
  // The albums your visits belong to, other than the open one.
  const rows = useMemo(() => {
    const found = new Map();
    for (const outing of done) {
      const row = albumRowNear(outing.place, album.index);
      if (row && row[0] !== album.id) found.set(row[0], row);
    }
    return [...found.values()];
  }, [done, album.index, album.id]);
  useEffect(() => {
    let live = true;
    Promise.all(rows.map((row) => loadAlbum(row[0]).then((file) => ({ row, file }), () => null))).then((files) => {
      if (live) { setOthers(files.filter(Boolean)); setMissing(files.includes(null)); }
    });
    return () => { live = false; };
  }, [rows]);
  const cards = useMemo(() => {
    const list = others.filter(({ row }) => row[0] !== album.id).map(({ row, file }) => {
      const stamps = albumPlaces(file, album.swaps[row[0]]);
      return { id: row[0], name: row[1], region: row[2], country: row[3], geonames: row[7], center: { lat: row[4], lng: row[5] }, stamps, visits: stampVisits(stamps, outings) };
    });
    if (album.stamps.length) list.push({ id: album.id, name: album.name, country: album.index?.find((r) => r[0] === album.id)?.[3] || "", stamps: album.stamps, visits: album.visits, open: true });
    return list.filter((card) => card.visits.size || card.open).map((card) => ({ ...card, standing: standing(card.visits.size, card.stamps.length) }))
      .sort((a, b) => b.visits.size - a.visits.size || a.name.localeCompare(b.name));
  }, [others, album, outings]);
  const stamped = cards.filter((c) => c.visits.size), total = stamped.reduce((sum, c) => sum + c.visits.size, 0);
  const countries = new Set(stamped.map((c) => c.country).filter(Boolean)).size;
  const byId = useMemo(() => new Map(outings.map((o) => [o.id, o])), [outings]);
  const ranked = useMemo(() => rankedVisits(ranks, outings, group), [ranks, outings, group]);

  function openCity(card) {
    if (!card.open) {
      const id = `geonames-${card.geonames}`;
      const known = cities.find((c) => c.id === id || (c.name === card.name && c.center && Math.abs(c.center.lat - card.center.lat) < 0.5));
      setCityId(known || { id, name: card.name, detail: [card.region, card.country].filter(Boolean).join(", "), center: card.center, radiusKm: 3, nearby: true });
    }
    navigate("list");
  }
  const newest = (card) => card.stamps.filter((s) => card.visits.has(s.id)).sort((a, b) => card.visits.get(b.id).visitDate.localeCompare(card.visits.get(a.id).visitDate)).slice(0, 4);

  return (
    <div className="passport">
      <header className="page-head">
        <h1 className="page-title">Passport</h1>
        <Button variant="text" icon="settings" aria-label="Settings" onClick={() => navigate("settings")} />
      </header>
      <dl className="passport-totals">
        <div><dd className="t-num">{total}</dd><dt>{plural(total, "stamp")}</dt></div>
        <div><dd className="t-num">{stamped.length}</dd><dt>{plural(stamped.length, "city", "cities")}</dt></div>
        <div><dd className="t-num">{countries}</dd><dt>{plural(countries, "country", "countries")}</dt></div>
      </dl>

      <ul className="passport-cities">
        {cards.map((card) => (
          <li key={card.id} className="passport-card">
            <button type="button" className="passport-open" onClick={() => openCity(card)}>
              <span className="passport-name">{card.name}</span>
              <span className="passport-level">{card.visits.size ? `${card.standing.name} · ${card.standing.done} of ${card.standing.total}` : `${card.standing.total} stamps to collect`}</span>
              <Icon name="forward" size={18} />
            </button>
            <LevelBar standing={card.standing} />
            {card.visits.size > 0 && <div className="passport-row">
              <div className="passport-stamps" aria-hidden="true">{newest(card).map((stamp) => <Stamp key={stamp.id} size="sm" place={stamp} date={card.visits.get(stamp.id).visitDate} photo={byId.get(card.visits.get(stamp.id).outingId)?.photos[0]} />)}</div>
              <Button variant="quiet" icon="share" aria-label={`Share ${card.name}`} onClick={() => setSharing(card)} />
            </div>}
          </li>
        ))}
      </ul>
      {missing && <p className="page-status" role="status">Some cities need a connection to show.</p>}

      <section>
        <h2 className="passport-heading">Your rankings</h2>
        <div className="set-chips" role="radiogroup" aria-label="Ranking">
          {RANK_GROUPS.map((g) => <button key={g.id} type="button" role="radio" aria-checked={group === g.id} onClick={() => { setGroup(g.id); setAll(false); }}>{g.name}</button>)}
        </div>
        {ranked.length ? <ol className="ranks">
          {(all ? ranked : ranked.slice(0, 10)).map(({ outing, score }, i) => (
            <li key={outing.id}><Row lead={<span className="rank-no t-num">{i + 1}</span>} title={outing.place.name} detail={placeLine(outing.place)} trail={<b className="rank-score t-num">{score.toFixed(1)}</b>} onClick={() => navigate(targetHash("journal", outing.id))} /></li>
          ))}
        </ol> : <p className="empty-line">Say how a place was after you go, and it lands here.</p>}
        {!all && ranked.length > 10 && <Button variant="text" onClick={() => setAll(true)}>Show all {ranked.length}</Button>}
      </section>

      <nav className="passport-links" aria-label="More">
        <Row icon="pile" title="Saved" detail="Places you want to get to" trail={saves.length || null} onClick={() => navigate("pile")} />
        <Row icon="journal" title="Journal" detail="Every visit, with notes and photos" trail={done.length || null} onClick={() => navigate("journal")} />
      </nav>
      {sharing && <Sheet label={`Share ${sharing.name}`} onClose={() => setSharing(null)} className="after-sheet"><ShareCard cityName={sharing.name} stamps={sharing.stamps} visits={sharing.visits} outings={outings} standing={sharing.standing} /></Sheet>}
    </div>
  );
}
