import React from 'react';

export default function CityCoverage({ city, status, error, retry }) {
  if (status === 'loading') return <p className="page-status" role="status">{city.nearby ? 'Downloading nearby places…' : 'Loading places…'}</p>;
  if (status === 'error') return <p className="page-status" role="alert">{error || "Places didn't load"}<button type="button" onClick={retry}>Retry</button></p>;
  if (!city.nearby) return null;
  return <>
    <p className="city-coverage">
      <span>Nearby guide · {city.areas?.length > 1 ? `${city.areas.length} areas` : `${city.radiusKm} km`} · {city.builtAt ? `saved ${new Date(city.builtAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : 'map places'}</span>
      <button type="button" onClick={retry}>{error ? 'Retry refresh' : 'Refresh'}</button>
      {city.persisted === false && <span>Device storage is full; this guide lasts only for this session.</span>}
    </p>
    {error && <p className="page-status city-refresh-warning" role="alert">Refresh failed. Your {city.persisted === false ? 'current' : 'saved'} guide is still available.</p>}
  </>;
}
