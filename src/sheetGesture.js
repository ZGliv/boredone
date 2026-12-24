export function sheetDragAction({dx=0,dy=0,elapsed=1,expanded=false}){
 if(Math.abs(dx)>Math.abs(dy))return 'stay';
 if(dy>90 || (dy>35 && dy/Math.max(1,elapsed)>.55))return expanded?'collapse':'dismiss';
 if(dy < -45)return 'expand';
 return 'stay';
}
// How long a sheet takes over the rest of its way out (px), going on at the
// speed the finger had (px/ms), within reason. Closed by a press: 220 ms.
export function leaveTime(rest,speed=0){
 return speed>0?Math.min(220,Math.max(120,1.6*rest/speed)):220;
}
