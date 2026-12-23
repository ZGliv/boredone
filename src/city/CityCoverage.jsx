import React from 'react';
import { awayText } from '../map/homeText.js';

// Where "Everything" stands for this city: loading, failed, or how far a
// downloaded guide reaches and how old it is.
export default function CityCoverage({ city, status, error, retry, miles = false }) {
  if (status === 'loading') return <p role="status">{city.nearby ? 'Downloading nearby places' : 'Loading places'}</p>;
  if (status === 'error') return <p role="alert">{error || "Places didn't load."}<button type="button" onClick={retry}>Try again</button></p>;
  if (!city.nearby) return null;
  return <>
    <p>
      <span>Places {city.areas?.length > 1 ? `in ${city.areas.length} areas` : `within ${awayText(city.radiusKm, miles)}`}{city.builtAt ? `, saved ${new Date(city.builtAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}.</span>{' '}
      {city.persisted === false && <span>This device is full, so they last until you close the app.</span>}
      <button type="button" onClick={retry}>{error ? 'Try again' : 'Refresh'}</button>
    </p>
    {error && <p role="alert">Refresh failed. The {city.persisted === false ? 'current' : 'saved'} places are still here.</p>}
  </>;
}
