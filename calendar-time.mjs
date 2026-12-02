// Las horas del calendario de Flow se interpretan en la zona del usuario de Asturias.
export function calendarInstant(day,time='12:00',zone='Europe/Madrid'){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||! /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('Día u hora no válidos.');
 const [year,month,date]=day.split('-').map(Number),[hour,minute]=time.split(':').map(Number);
 const target=Date.UTC(year,month-1,date,hour,minute);let guess=target;
 const formatter=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 for(let i=0;i<3;i++){const parts=Object.fromEntries(formatter.formatToParts(new Date(guess)).map(p=>[p.type,p.value]));const actual=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute));const delta=actual-target;if(!delta)break;guess-=delta;}
 if(formatter.format(new Date(guess))!==`${day} ${time}`)throw new Error('Esa hora no existe en Europe/Madrid por el cambio de horario. Elige otra hora.');
 return new Date(guess).toISOString();
}
