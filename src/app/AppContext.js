import { createContext, useContext } from "react";

// Everything a screen needs, from one hook: const app = useApp().
//
// Navigation
//   page                  "map" | "list" | "you" | "pile" | "journal" | "settings" | "place" | "with"
//   friend                the list a friend's link opened (src/friends/useFriendList.js)
//   navigate(page)        change page (also updates the URL hash)
//   openPlace(place)      its own page, over the one you are on
// City (one set of places everywhere; see src/city/cityPlaces.js)
//   cities                [{id, name}] cities on this device
//   cityId, setCityId(id) the open one; remembered on this device
//   city                  {id, name, center:{lat,lng}, radiusKm, builtAt, source, licences}
//   cityStatus            "loading" | "ready" | "error"; cityError; retryCity()
//   places                the city's places [{id, name, lat, lng, category, kind,
//                         neighborhood, address, website, recommendation?, photo?}]
//   placeById             Map id -> place
//   states                Map id -> "done" | "planned" | "saved"
//   album                 the city's list (src/album/useAlbum.js); ranks: your order
// Journal (private, on this device unless signed in)
//   outings               every record
//   saves                 status "saved", newest first
//   plans                 status "planned", soonest first
//   done                  status "visited", newest first
//   ready, canEdit        journal loaded / writable
//   actions               {put, remove, addPlan, saveVisit, visit, edit, manual,
//                         openEditor({outing, isNew, recovery}) for drafts}
//                         (src/app/useOutingActions.js)
//   toast(text, {action}) one line of news across the foot of the screen
//   confirm(title, {action, detail}) a yes or no; resolves true on the action
// Settings plumbing: account, backup, store, journal, drafts
export const AppContext = createContext(null);
export function useApp() {
  const app = useContext(AppContext);
  if (!app) throw new Error("useApp() needs <App>.");
  return app;
}
