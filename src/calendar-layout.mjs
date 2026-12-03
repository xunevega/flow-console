export const HOUR_HEIGHT=60;
export const dayKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
export const minutes=time=>{const m=/^(\d{2}):(\d{2})/.exec(time||'');return m?Number(m[1])*60+Number(m[2]):null;};
export const clock=value=>`${String(Math.floor(value/60)%24).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
export const duration=value=>Math.max(5,Math.min(720,Math.round(Number(value)||60)));
export function viewDays(selected,mode){const start=new Date(selected.getFullYear(),selected.getMonth(),selected.getDate(),12);if(mode==='week')start.setDate(start.getDate()-((start.getDay()+6)%7));return Array.from({length:mode==='day'?1:7},(_,i)=>new Date(start.getFullYear(),start.getMonth(),start.getDate()+i,12));}
export function dayEntries(items,date){
 const key=dayKey(date);return items.flatMap(item=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(item.day)||(!item.allDay&&!Number.isFinite(item.start)))return [];
  if(item.allDay)return item.day===key?[item]:[];
  const offset=Math.round((new Date(key+'T12:00:00')-new Date(item.day+'T12:00:00'))/86400000);
  // Point records reserve only a visual hit area, never a claimed work duration.
  const start=item.start-offset*1440,end=item.start+(item.point?22:item.duration)-offset*1440;
  if(end<=0||start>=1440)return [];
  return [{...item,start:Math.max(0,start),end:Math.min(1440,end),continuation:start<0,continues:end>1440}];
 });
}
export function arrange(items){
 const sorted=items.filter(i=>!i.allDay).sort((a,b)=>a.start-b.start||b.end-a.end);const result=[];
 let cluster=[],until=0;
 const finish=()=>{const ends=[];const placed=cluster.map(item=>{let lane=ends.findIndex(end=>end<=item.start);if(lane<0)lane=ends.length;ends[lane]=item.end;return {...item,lane};});result.push(...placed.map(item=>{let laneSpan=1;for(let lane=item.lane+1;lane<ends.length;lane++){if(placed.some(other=>other.lane===lane&&other.start<item.end&&other.end>item.start))break;laneSpan++;}return {...item,lanes:ends.length,laneSpan};}));};
 for(const item of sorted){if(cluster.length&&item.start>=until){finish();cluster=[];}cluster.push(item);until=Math.max(cluster.length===1?0:until,item.end);}if(cluster.length)finish();return result;
}
export function calendarOverflow(items,dayWidth,minimumWidth=68){
 const narrow=items.filter(item=>item.lanes>1&&(item.laneSpan||1)/item.lanes*dayWidth-7<minimumWidth).sort((a,b)=>a.start-b.start),groups=[];let current=[],until=0;
 const finish=()=>{if(current.length>1)groups.push({id:'overlap:'+current.map(item=>item.id).join('|'),start:current[0].start,end:Math.max(...current.map(item=>item.end)),items:current});};
 for(const item of narrow){if(current.length&&item.start>=until){finish();current=[];}current.push(item);until=Math.max(current.length===1?0:until,item.end);}if(current.length)finish();
 const hidden=new Set(groups.flatMap(group=>group.items.map(item=>item.id)));return {items:items.filter(item=>!hidden.has(item.id)),groups};
}
