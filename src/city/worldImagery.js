import { sameVenue } from '../cityBoard.js';

const https = (value, hosts) => {
  try {const url=new URL(value);return url.protocol==='https:' && (!hosts || hosts.includes(url.hostname)) ? url.href : ''; } catch {return '';}
};
// Exact article links already returned with a matched venue photo. Keep this
// separate from Commons credit URLs and never accept arbitrary redirects/hosts.
export function validArticleUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url=new URL(value),id=url.searchParams.get('curid');
    if (url.protocol!=='https:' || url.username || url.password || url.port || url.hash || url.pathname!=='/' ||
      !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*\.wikipedia\.org$/.test(url.hostname) ||
      ['www.wikipedia.org','api.wikipedia.org'].includes(url.hostname) ||
      [...url.searchParams.keys()].length!==1 || !/^[1-9]\d{0,11}$/.test(id||'')) return '';
    return `${url.origin}/?curid=${id}`;
  } catch { return ''; }
}
export function validPhoto(photo) {
  if(!photo || !/^(CC BY(?:-SA)?(?: \d\.\d)?|CC0(?: \d\.\d)?|Public domain)$/i.test(photo.license||'') || typeof photo.author!=='string' || !photo.author.trim())return null;
  const url=https(photo.url,['upload.wikimedia.org','thumb.wikimedia.org']);
  const sourceUrl=https(photo.sourceUrl,['commons.wikimedia.org']);
  if(!url || !sourceUrl)return null;
  const articleUrl=validArticleUrl(photo.articleUrl);
  return {url,sourceUrl,author:photo.author.slice(0,300),license:photo.license.slice(0,80),licenseUrl:https(photo.licenseUrl),title:String(photo.title||'').slice(0,300),cropped:true,...(articleUrl && {articleUrl})};
}
function photoKey(url) {
  let hash=2166136261;
  for(const ch of url){hash^=ch.codePointAt(0);hash=Math.imul(hash,16777619)>>>0;}
  return hash.toString(36);
}
export function withGuidePhotos(places) {
  return places.map(place=> {
    const photo=validPhoto(place.remotePhoto);
    return photo ? {...place,mapPhoto:{kind:'licensed',remoteKey:photoKey(photo.url),card:photo.url,credit:photo}} : place;
  });
}

// Every venue photo needs a matching name AND coordinate. A city's cover
// never enters this list. Original provider ids survive photo enrichment.
export function attachImagery(guide, result) {
  const extra=new Map();
  for(const candidate of result?.places||[]) {
    const photo=validPhoto({...candidate.photo,articleUrl:validArticleUrl(candidate.articleUrl)});
    if(!photo || typeof candidate.name!=='string')continue;
    const match=sameVenue(candidate,guide.places);
    if(match && !extra.has(match.place.id))extra.set(match.place.id,photo);
  }
  return {...guide,places:guide.places.map(place=>extra.has(place.id)?{...place,remotePhoto:extra.get(place.id)}:place),
    cityPhoto:validPhoto(result?.cover)||(guide.coverChecked?guide.cityPhoto:null)||null,
    coverChecked:!!(guide.coverChecked||result.coverChecked),
    identityAttempted:!!(guide.identityAttempted||result.identityAttempted),
    imagesAt:result.fetchedAt,imagesPartial:!!result.partial};
}
export async function fetchImagery(city, area, {signal,fetcher=fetch,cover=true,retryPartial=false}={}) {
  const params=new URLSearchParams({lat:area.center.lat,lng:area.center.lng,cityLat:city.center.lat,cityLng:city.center.lng,radius:area.radius,category:'all',city:city.name,country:city.detail?.match(/(^|, )([A-Z]{2})$/)?.[2]||'',cover:cover?'1':'0',geonames:/^geonames-\d+$/.test(city.id||'')?city.id.slice(9):''});
  if(retryPartial)params.set('retry','1');
  const response=await fetcher(`/api/place-images?${params}`,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(26000)]):AbortSignal.timeout(26000)});
  if(!response.ok)throw Error('Photos are unavailable right now.');
  return response.json();
}
