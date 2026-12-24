import { useEffect, useMemo, useRef, useState } from "react";
import { CITY_PACKS, DEFAULT_CITY, packById } from "./packs.js";
import { cityFromPack, enrichPlaces } from "./cityPlaces.js";
import { downloadCity, GUIDE_MADE, mergeArea, rememberGuide, renewGuide, savedCities, savedGuide, validCity, withGuideAvailability, MAX_GUIDE_PLACES, MAX_GUIDE_AREAS, withinCityArea } from "./worldCities.js";
import { attachImagery, fetchImagery, withGuidePhotos } from './worldImagery.js';
import { distance } from '../recommendations.js';
// The id of the open city, and beside it the city itself: a guide that has not
// downloaded yet leaves nothing else to open it by.
const KEY = "boredone.city", CHOICE = "boredone.city.choice", loaded = new Map(), EMPTY = [];
export function storedChoice() {
  try { const city = JSON.parse(localStorage.getItem(CHOICE)); return validCity(city) && city.id === localStorage.getItem(KEY) ? city : null; } catch { return null; }
}
// Whether a city was ever picked here, rather than the first one shown.
export const hasChosen = () => { try { return localStorage.getItem(KEY) != null; } catch { return false; } };
function storedCity() {
  try { const id = localStorage.getItem(KEY); return packById(id) || savedGuide(id) || storedChoice() ? id : DEFAULT_CITY; } catch { return DEFAULT_CITY; }
}
export function prepareGuide(guide, persisted = true) {
  const {board,places}=cityFromPack(guide);
  return {guide,pack:{...guide,places:undefined,persisted},board,places:withGuidePhotos(places)};
}
// The same city, whatever it is called (Köln, Cologne). An older version could
// keep a city under the id of the town next to it.
export const sameCity=(a,b)=>!!a?.center&&!!b?.center&&(a.name===b.name||distance(a.center,b.center)<=8);
export function loadCity(id, { city, signal, refresh = false } = {}) {
  if (!packById(id)) return (async () => {
    let guide=savedGuide(id),persisted=guide?.persisted!==false;
    if(guide&&city&&!sameCity(guide,city))guide=null;
    if(!guide||refresh) {
      const fresh=await downloadCity(city,{signal});
      guide=guide?{...mergeArea(guide,fresh),imagesAt:null}:fresh;
      persisted=rememberGuide(guide);
    }
    return prepareGuide(guide,persisted);
  })();
  if (!loaded.has(id)) {
    const job=Promise.all([packById(id).load(),import('../data/pittsburgh-editorial.json'),import('../data/place-photos.json')]).then(([pack,guide,photos])=>{
      const data=pack.default||pack,{board,places}=cityFromPack(data);
      return {pack:{id,name:data.shortName||data.city,center:data.center,radiusKm:data.radiusKm,builtAt:data.builtAt,source:data.source,licences:data.licences},board,places:enrichPlaces(places,(guide.default||guide).places,photos.default||photos)};
    });
    loaded.set(id,job);job.catch(()=>loaded.delete(id));
  }
  return loaded.get(id);
}

// waiting: a link is about to say which city to open, so none loads yet.
export default function useCityData(waiting = false) {
  const [cityId,setCityIdState]=useState(storedCity),[attempt,setAttempt]=useState(0);
  const [cachedCities,setCachedCities]=useState(savedCities);
  const [worldCities,setWorldCities]=useState(()=>{const choice=storedChoice();return choice&&!cachedCities.some(city=>city.id===choice.id)?[choice,...cachedCities]:cachedCities;});
  const [data,setData]=useState({id:null,status:'loading',error:''});
  const [areaStatus,setAreaStatus]=useState('idle'),[areaMessage,setAreaMessage]=useState('');
  const [photoStatus,setPhotoStatus]=useState('idle');
  const dataRef=useRef(data),idRef=useRef(cityId),areaJob=useRef(null),photoJob=useRef(null);
  dataRef.current=data;idRef.current=cityId;
  const selectedCity=packById(cityId)||worldCities.find(city=>city.id===cityId);
  function publish(id,guide,persisted) {
    if(idRef.current!==id)return;
    const next={id,status:'ready',error:dataRef.current.error||'',...prepareGuide(guide,persisted)};
    dataRef.current=next;setData(next);
    setCachedCities(savedCities());
    setWorldCities(previous=>[{...next.pack},...previous.filter(city=>city.id!==id)].slice(0,12));
  }
  async function images(id,area,{cover=true,retryPartial=false}={}) {
    const current=dataRef.current;
    if(current.id!==id||!current.guide)return;
    photoJob.current?.abort();
    const controller=new AbortController();photoJob.current=controller;setPhotoStatus('loading');
    try {
      const result=await fetchImagery(current.pack,area,{signal:controller.signal,cover,retryPartial});
      if(controller.signal.aborted||idRef.current!==id||dataRef.current.id!==id)return;
      const guide=attachImagery(dataRef.current.guide,result);
      publish(id,guide,rememberGuide(guide));setPhotoStatus(result.partial?'partial':'ready');
    }catch{if(!controller.signal.aborted&&idRef.current===id)setPhotoStatus('unavailable');}
  }
  // An older guide is on screen at once, and brought up to date behind it.
  async function renew(id,signal) {
    const {guide,pack}=dataRef.current,areas=[];
    try {
      for(const area of guide.areas)areas.push(await downloadCity(pack,{center:area.center,signal}));
      if(signal.aborted||idRef.current!==id)return;
      const renewed=renewGuide(dataRef.current.guide,areas);
      publish(id,renewed,rememberGuide(renewed));
    }catch{/* It stands as it is, and is asked for again next time. */}
  }
  useEffect(()=>{
    if(waiting)return;
    let active=true;const controller=new AbortController();
    const retained=dataRef.current.id===cityId?dataRef.current:null;
    areaJob.current?.abort();photoJob.current?.abort();setAreaStatus('idle');setAreaMessage('');setPhotoStatus('idle');
    setData(previous=>({...(previous.id===cityId?previous:{id:cityId}),status:'loading',error:''}));
    loadCity(cityId,{city:selectedCity,signal:controller.signal,refresh:attempt>0}).then(async city=>{
      if(!active)return;
      const next={id:cityId,status:'ready',error:'',...city};dataRef.current=next;setData(next);
      setCachedCities(savedCities());
      if(city.guide?.imagesAt)setPhotoStatus(city.guide.imagesPartial?'partial':'ready');
      if(city.guide&&city.guide.made!==GUIDE_MADE)await renew(cityId,controller.signal);
      const guide=active&&dataRef.current.guide;
      if(guide&&(!guide.imagesAt||!guide.coverChecked))images(cityId,guide.areas[0],{cover:!guide.cityPhoto});
    },()=>{
      if(!active)return;
      // The browser's own words ("Failed to fetch") are not for the screen.
      const message="Places didn't load.";
      if(retained?.guide) {
        const next={...retained,status:'ready',error:message};dataRef.current=next;setData(next);
        setPhotoStatus(retained.guide.imagesPartial?'partial':retained.guide.imagesAt&&retained.guide.coverChecked?'ready':'unavailable');
      } else setData({id:cityId,status:'error',error:message});
    });
    return()=>{active=false;controller.abort();areaJob.current?.abort();photoJob.current?.abort();};
  },[cityId,attempt,waiting]);
  function setCityId(value) {
    // Availability is a picker projection, never part of stored geographic metadata.
    if(value&&typeof value==='object'){const {guideAvailability,...choice}=value;value=choice;}
    // A city found before the directory was in may go by another id after it.
    const known=typeof value==='object'&&worldCities.find(city=>city.name===value.name&&city.center.lat===value.center?.lat&&city.center.lng===value.center?.lng);
    const id=typeof value==='string'?value:(known||value).id;
    const choice=packById(id)||worldCities.find(city=>city.id===id&&(typeof value==='string'||sameCity(city,value)))||(typeof value==='object'&&value);
    if(!choice)return;
    if(!packById(id))setWorldCities(previous=>[choice,...previous.filter(city=>city.id!==id)].slice(0,12));
    setAttempt(0);try{localStorage.setItem(KEY,id);if(!packById(id)){const {name,detail,center,radiusKm}=choice;localStorage.setItem(CHOICE,JSON.stringify({id,name,detail,center,radiusKm,nearby:true}));}}catch{}
    setCityIdState(id);
    return id;
  }
  async function searchArea(center) {
    const current=dataRef.current,id=idRef.current;
    if(!current.guide||current.id!==id||areaStatus==='loading')return;
    if(!withinCityArea(current.pack,center)){setAreaStatus('error');setAreaMessage('Choose a city near this area before adding places.');return;}
    if(current.guide.places.length>=MAX_GUIDE_PLACES||current.guide.areas.length>=MAX_GUIDE_AREAS){setAreaMessage('This guide is full. Your saved places stay available.');return;}
    areaJob.current?.abort();photoJob.current?.abort();setPhotoStatus(current.guide.imagesAt?(current.guide.imagesPartial?'partial':'ready'):'idle');
    const controller=new AbortController();areaJob.current=controller;
    setAreaStatus('loading');setAreaMessage('Downloading this area…');
    try {
      const addition=await downloadCity(current.pack,{center,signal:controller.signal});
      if(controller.signal.aborted||idRef.current!==id)return;
      const before=dataRef.current.places.length,guide=mergeArea(dataRef.current.guide,addition);
      publish(id,guide,rememberGuide(guide));
      const added=dataRef.current.places.length-before;setAreaStatus('ready');setAreaMessage(added?`${added} more places added`:'No new mapped places here');
      images(id,addition.areas[0],{cover:!guide.cityPhoto});
    }catch{if(!controller.signal.aborted&&idRef.current===id){setAreaStatus('error');setAreaMessage('This area could not be loaded. Your places are still available.');}}
  }
  const current=data.id===cityId?data:{},places=current.places||EMPTY;
  const choices=useMemo(()=>withGuideAvailability(worldCities,cachedCities),[worldCities,cachedCities]);
  return {cities:[...CITY_PACKS.map(({id,name,center})=>({id,name,center})),...choices],cityId,setCityId,
    status:data.id===cityId?data.status:'loading',error:data.id===cityId?data.error:'',retry:()=>setAttempt(n=>n+1),
    city:current.pack||selectedCity,places,
    searchArea,areaStatus,areaMessage,photoStatus,retryPhotos:()=>current.guide&&images(cityId,current.guide.areas.at(-1),{cover:!current.guide.cityPhoto,retryPartial:true})};
}
