// Only validated, openly licensed Commons URLs reach this loader. Three
// concurrent decodes and a bounded session cache keep city changes cheap.
const loaded = new Map(), queue = [];
let active = 0;
function drain() {
  while(active < 3 && queue.length) {
    const {url,resolve,reject}=queue.shift();active++;
    const image=new Image();image.crossOrigin='anonymous';image.decoding='async';
    const timer=setTimeout(()=>{image.src='';finish(new Error('Photo unavailable'));},12000);
    let done=false;
    function finish(error) {
      if(done)return;done=true;clearTimeout(timer);image.onload=image.onerror=null;
      active--;error?reject(error):resolve(image);drain();
    }
    image.onload=()=>finish();image.onerror=()=>finish(new Error('Photo unavailable'));image.src=url;
  }
}
export function loadRemotePhoto(url) {
  if(!loaded.has(url)) {
    const job=new Promise((resolve,reject)=>{queue.push({url,resolve,reject});drain();});
    loaded.set(url,job);job.catch(()=>loaded.delete(url));
    while(loaded.size>64)loaded.delete(loaded.keys().next().value);
  }
  return loaded.get(url);
}
