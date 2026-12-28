(() => {
 'use strict';
 const {request,keyName}=window.AllegranzaAuth;
 const root=document.documentElement;
 const access=location.pathname.endsWith('/acceso.html');
 const login=access && new URLSearchParams(location.search).get('interno')==='1';
 const id=name=>document.getElementById(name);
 const rpc=(name,args,token)=>request('/rest/v1/rpc/allegranza_'+name,{method:'POST',body:JSON.stringify(args),signal:AbortSignal.timeout(12000)},token);
 let state, busy=false, sequence=0;
 function token(){
  const fragment=new URLSearchParams(location.hash.slice(1));
  if(fragment.has('access_token'))return fragment.get('access_token');
  try{return JSON.parse(localStorage.getItem(keyName))?.access_token}catch{return null}
 }
 async function status(){
  const jwt=token();
  let result;
  try{result=await rpc('site_status',{},jwt)}
  catch(error){if(!jwt)throw error;result=await rpc('site_status',{},null)}
  if(typeof result?.maintenance!=='boolean'||typeof result?.superadmin!=='boolean')throw Error('Estado inválido');
  return result;
 }
 function apply(next){
  const blocked=!next || (next.maintenance&&!next.superadmin&&!login);
  const wasBlocked=root.dataset.site==='blocked';
  if(wasBlocked&&!blocked){location.reload();return false}
  state=next;
  root.dataset.site=blocked?'blocked':'open';
  if(blocked){
   document.querySelectorAll('dialog[open]').forEach(d=>d.close());
   document.querySelectorAll('video').forEach(v=>v.pause());
   if(!next){
    id('maintenanceTitle').textContent='No pudimos verificar el acceso';
    id('maintenanceText').textContent='Revisa tu conexión e inténtalo de nuevo.';
   }else{
    id('maintenanceTitle').textContent='Sitio en mantenimiento';
    id('maintenanceText').textContent='Estamos trabajando en Allegranza. Volveremos pronto.';
   }
   root.classList.remove('session-opening');
  }
  if(access && next?.maintenance){
   document.querySelector('.access-register').hidden=true;
   id('authIntro').textContent='Durante el mantenimiento solo puede ingresar el superadministrador.';
  }
  const panel=id('siteControl');
  if(panel){
   panel.hidden=!next?.superadmin;
   id('siteToggle').checked=!!next?.maintenance;
   if(next?.superadmin)id('siteState').textContent=next.maintenance?'Solo tú puedes acceder.':'El sitio está abierto.';
  }
  return !blocked;
 }
 async function check(){
  if(busy)return;
  const turn=++sequence;
  let next=null;
  try{next=await status()}catch{}
  if(turn===sequence)return apply(next);
 }
 const ready=check();
 window.AllegranzaSite={ready,get superadmin(){return state?.superadmin===true}};
 id('siteRetry').onclick=()=>location.reload();
 const toggle=id('siteToggle');
 if(toggle)toggle.onchange=async()=>{
  const wanted=toggle.checked;
  busy=true;sequence++;toggle.disabled=true;
  try{
   const saved=await rpc('set_maintenance',{p_enabled:wanted},token());
   if(saved!==wanted)throw Error();
   apply({...state,maintenance:saved});
  }catch{toggle.checked=!!state?.maintenance;id('siteState').textContent='No se pudo guardar. Recarga para verificar el estado.'}
  finally{busy=false;toggle.disabled=false}
 };
 ready.then(()=>{
  setInterval(()=>{if(!document.hidden)check()},20000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
  window.addEventListener('pageshow',e=>{if(e.persisted)check()});
  window.addEventListener('storage',e=>{if(e.key===keyName)check()});
 });
})();