export const localDate=(time:number)=>new Date(time+9*3600000).toISOString().slice(0,16);
export const fromKst=(value:string)=>Date.parse(value+':00+09:00');
