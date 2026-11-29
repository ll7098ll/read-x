import {useEffect,useRef,useState} from 'react';

type CheckContext={current:()=>boolean;conceal:()=>void};
type Unavailable='access'|'connection';
type Handlers<T>={
  load:(context:CheckContext)=>Promise<T|undefined>;
  onCurrent:(value:T)=>void;
  onUnavailable:(reason:Unavailable)=>void;
};

export function useVisibleReportCheck<T>(key:string|null,handlers:Handlers<T>){
  const [concealedKey,setConcealedKey]=useState<string|null>(null);
  const latest=useRef(handlers);
  latest.current=handlers;

  useEffect(()=>{
    setConcealedKey(null);
    if(!key)return;
    let active=true,pending=false,generation=0;
    const showChecking=()=>setConcealedKey(key);
    const conceal=()=>{
      generation++;pending=false;
      showChecking();
    };
    const close=(reason:Unavailable)=>{
      active=false;
      conceal();
      latest.current.onUnavailable(reason);
    };
    const validate=async(resuming=false)=>{
      if(!active||document.hidden)return;
      if(resuming)showChecking();
      if(pending)return;
      const request=++generation;
      pending=true;
      const current=()=>active&&request===generation&&!document.hidden;
      try{
        const result=await latest.current.load({current,conceal:showChecking});
        if(!current())return;
        if(result!==undefined)latest.current.onCurrent(result);
        setConcealedKey(null);
      }catch(error){
        if(current()){
          const status=(error as {status?:number}|null)?.status;
          close([401,403,404,423].includes(status??0)?'access':'connection');
        }
      }finally{
        if(request===generation)pending=false;
      }
    };
    const resume=()=>void validate(true);
    const visibility=()=>document.hidden?conceal():resume();
    const offline=()=>{if(active)close('connection');};
    const timer=window.setInterval(()=>void validate(),15000);
    window.addEventListener('focus',resume);
    window.addEventListener('pagehide',conceal);
    window.addEventListener('pageshow',resume);
    window.addEventListener('offline',offline);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      active=false;
      window.clearInterval(timer);
      window.removeEventListener('focus',resume);
      window.removeEventListener('pagehide',conceal);
      window.removeEventListener('pageshow',resume);
      window.removeEventListener('offline',offline);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[key]);

  return !key||!document.hidden&&concealedKey!==key;
}
