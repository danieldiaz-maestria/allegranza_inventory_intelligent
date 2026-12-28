/* Allegranza Smart Inventory · cliente sin dependencias externas */
'use strict';
const {API,PUBLIC_KEY,keyName}=window.AllegranzaAuth;
const stageColors={1:'#fee487',2:'#c4ee86',3:'#f0aa9c',4:'#a8a8f4'};
const ui = id => document.getElementById(id);
const state={lots:[],prices:[],additionalPrice:null,profile:null,session:null,selected:null,view:'plano',filters:{},zoom:1,quickDismissedId:null,mobileDetailsOpen:false,mapMode:'2d',inventoryPick:null,lastThreshold:null,real:false,pendingAction:null,remote:false,audit:[],users:[],reservations:[],socket:null,toastTimer:null,syncTimer:null,lastSync:null,channelId:0,publicTimer:null,publicLoaded:false};
const valCOP = number => number == null ? 'Por definir' : '$'+Math.round(Number(number)).toLocaleString('es-CO')+' COP';
const shortCOP = number => number == null ? 'Sin precio' : '$'+(Number(number)/1e6).toLocaleString('es-CO',{maximumFractionDigits:2})+' M';
const totalHouses = arr => arr.length;
const escaped = s => String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function notify(message,bad=false){const e=ui('toast');e.textContent=message;e.classList.remove('hidden');e.classList.toggle('bad',bad);clearTimeout(state.toastTimer);state.toastTimer=setTimeout(()=>e.classList.add('hidden'),4700)}
function getPrice(listNo,area){if(listNo===null||listNo===undefined)return state.additionalPrice;const x=state.prices.find(p=>p.list_no===listNo&&p.area_m2===area);return x?Number(x.price_cop):null}
function derivedStatus(h){if(h.status==='separada')return Date.parse(h.hold_until)>Date.now()?'separada':'disponible';if(h.status==='vendida')return'vendida';if(h.status==='reservada')return'reservada';if(h.status==='bloqueada')return'bloqueada';return h.enabled?'disponible':'no_habilitada'}
function statusText(h){return {disponible:'Disponible',separada:'Separada',reservada:'Reservada',vendida:'Vendida',bloqueada:'Bloqueada',no_habilitada:'No habilitada'}[derivedStatus(h)]}
function selectedHouse(){return (publicIsometric()?state.mapGeometry||[]:state.lots).find(x=>x.id===state.selected)}
function stateRole(){return state.profile?.role ?? 'consulta'}
function editable(){return Boolean(state.session&&state.profile?.active && ['admin','asesor'].includes(stateRole()))}
function admin(){return Boolean(state.session&&state.profile?.active && stateRole()==='admin')}
function partner(){return Boolean(state.session&&state.profile?.active&&stateRole()==='socio')}
function publicViewer(){return !admin()&&!advisor()&&!partner()}
function publicIsometric(){return publicViewer()&&state.mapMode==='iso'}
function excludedHouse(h){return h.status==='bloqueada'&&!h.delivered;}
function limitedInventory(){return publicViewer()||advisor()}
function visibleInventory(){return state.lots.filter(h=>!excludedHouse(h)&&(!limitedInventory()||derivedStatus(h)==='disponible'));}
function housePrice(h){
 if(publicViewer()||!h||excludedHouse(h))return null;
 if(advisor())return h.enabled&&h.price_cop!=null?Number(h.price_cop):null;
 if(partner()&&!h.enabled)return null;
 if(derivedStatus(h)==='separada'&&h.hold_price!=null)return Number(h.hold_price);
 if(h.status==='vendida'&&h.agreed_price_cop!=null)return Number(h.agreed_price_cop);
 if(h.delivered)return null;
 return getPrice(globalCommercial().tier,h.area_m2);
}
function globalCommercial(){return AllegranzaCommercial.commercialState(state.lots.filter(h=>h.status==='vendida'&&!h.delivered).length,state.lots.filter(h=>['reservada','separada'].includes(derivedStatus(h))&&!h.delivered).length)}
function houseListLabel(h){return !admin()&&!partner()?'':h.delivered?'Entregada':h.status==='vendida'?'Lista '+h.list_no:'Lista vigente '+globalCommercial().tier;}
function advisor(){return Boolean(state.session&&state.profile?.active&&stateRole()==='asesor')}
function myId(){return state.profile?.user_id||null}
function agentLabel(id){if(!id)return 'Sin asesor asignado';const p=state.users.find(x=>x.user_id===id);if(p)return p.display_name||p.email||'Asesor sin nombre';if(id===myId())return state.profile?.display_name||'Yo';return 'Otro usuario'}
function showDate(d){return d?new Date(d).toLocaleString('es-CO'):'—'}
function activeReservations(houseId){return state.reservations.filter(r=>r.house_id===houseId&&r.status==='activa')}
function reservationCount(h){
 if(!h||publicViewer())return 0;
 if(partner())return h.status==='reservada'?1:0;
 return admin()?activeReservations(h.id).length:Number(h.reservation_count||0);
}
function myActiveReservation(h){
 if(!h)return null;
 return state.reservations.find(r=>r.house_id===h.id&&r.status==='activa'&&r.advisor_id===myId())||null;
}
function sellerName(userId){return agentLabel(userId)}
function activeSellers(){return state.users.filter(x=>x.active&&x.role==='asesor'&&x.email_verified)}
function mayManage(h){return admin()||(advisor()&&(h.status!=='vendida'&&h.status!=='bloqueada'))}
function fixLot(h){return {...h,list_no:h.list_no==null?null:Number(h.list_no),area_m2:Number(h.area_m2),stage:Number(h.stage),enabled:Boolean(h.enabled),source_marked:Boolean(h.source_marked),plan_marked:Boolean(h.plan_marked),additional:Boolean(h.additional)}}

/* Responsive navigation: desktop sidebar, accessible off-canvas drawer on narrower screens. */
const navMedia=window.matchMedia('(max-width: 1099px)');
function syncNavigation(){
 const compact=navMedia.matches,open=compact&&document.body.classList.contains('nav-open');
 if(!compact)document.body.classList.remove('nav-open');
 const sidebar=ui('sidebar');
 sidebar.inert=compact&&!open;
 if(compact&&!open)sidebar.setAttribute('aria-hidden','true');
 else sidebar.removeAttribute('aria-hidden');
 ui('menuToggle').setAttribute('aria-expanded',String(open));
 ui('menuToggle').setAttribute('aria-label',open?'Cerrar menú':'Abrir menú');
}
function openNavigation(){
 if(!navMedia.matches)return;
 document.body.classList.add('nav-open');
 syncNavigation();
 ui('menuClose').focus();
}
function closeNavigation(returnFocus=true){
 const wasOpen=document.body.classList.contains('nav-open');
 document.body.classList.remove('nav-open');
 syncNavigation();
 if(wasOpen&&returnFocus&&navMedia.matches)ui('menuToggle').focus();
}
function navigateKeyDown(event){
 if(!navMedia.matches||!document.body.classList.contains('nav-open'))return;
 if(event.key==='Escape'){
  event.preventDefault();closeNavigation();
  return;
 }
 if(event.key!=='Tab')return;
 const focusables=Array.from(ui('sidebar').querySelectorAll(
  'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled])'
 )).filter(el=>!el.classList.contains('hidden')&&el.getClientRects().length>0);
 if(!focusables.length)return;
 const first=focusables[0],last=focusables[focusables.length-1];
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
}
function initializeNavigation(){
 ui('menuToggle').addEventListener('click',openNavigation);
 ui('menuClose').addEventListener('click',()=>closeNavigation());
 ui('navBackdrop').addEventListener('click',()=>closeNavigation());
 document.addEventListener('keydown',navigateKeyDown);
 navMedia.addEventListener('change',syncNavigation);
 syncNavigation();
}

// Coordinates are a static asset: reuse them for all public and commercial refreshes.
let mapGeometryPromise=null;
function ensureMapGeometry(){
 if(state.mapGeometry)return Promise.resolve(state.mapGeometry);
 if(!mapGeometryPromise)mapGeometryPromise=fetch('./assets/implantacion-lots.json?v=20261221-j05').then(async resp=>{
   if(!resp.ok)throw Error('No fue posible cargar coordenadas del plano v04');
   const geometry=await resp.json();
   if(!Array.isArray(geometry))throw Error('Coordenadas del plano inválidas');
   state.mapGeometry=geometry;return geometry;
 }).catch(error=>{mapGeometryPromise=null;throw error});
 return mapGeometryPromise;
}
async function init(){
 if(!await window.AllegranzaSite.ready)return;
 const app=ui('app'),opening=document.documentElement.classList.contains('session-opening');
 if(opening){app.inert=true;app.setAttribute('aria-busy','true')}
 try{
   try{await ensureMapGeometry();state.lots=[];state.prices=[];}
   catch(error){notify(error.message,true);return}
   populateFilters();bind();initializeNavigation();setMapMode(state.mapMode);
   // Restore the authenticated dashboard first. Only visitors and inactive accounts need the public snapshot.
   const restored=await recoverSession();
   if(!restored){
     try{await loadPublic()}catch(e){setSessionUI();refresh();notify('No fue posible consultar los estados públicos: '+e.message,true)}
   }
   state.publicTimer=setInterval(()=>{if(publicViewer())loadPublic().catch(()=>{})},30000);
 }finally{
   app.inert=false;app.removeAttribute('aria-busy');
   document.documentElement.classList.remove('session-opening');
 }
}
function populateFilters(){
 for(const block of 'ABCDEFGHIJ'){const e=document.createElement('option');e.value=block;e.textContent=`Manzana ${block}`;ui('filterBlock').appendChild(e)}
}
// The filter options themselves are provisioned only for the administrator.
function syncListFilter(){
 const select=ui('filterList'),adminView=admin();
 ui('listFilterField').classList.add('hidden');
 ui('catalogListHead').classList.toggle('hidden',!adminView);
 ui('myListHead').classList.toggle('hidden',!adminView);
 if(!adminView){
  select.replaceChildren(new Option('Todas',''));
  return;
 }
 if(select.options.length>1)return;
 select.replaceChildren(new Option('Todas',''));
 for(let n=0;n<7;n++)select.add(new Option('Lista '+n,String(n)));
 select.add(new Option('13 adicionales','adicional'));
}
// Preserve native horizontal pan and vertical scrolling inside the map.
 // At a vertical boundary, explicitly hand the gesture to the document.
function bindMapScrollHandoff(){
 const wrap=ui('mapWrap');
 let gesture=null;
 wrap.addEventListener('touchstart',e=>{
  if(e.touches.length!==1){gesture=null;return;}
  const t=e.touches[0];gesture={x:t.clientX,y:t.clientY,lastY:t.clientY,axis:null,handoff:false};
 },{passive:true});
 wrap.addEventListener('touchmove',e=>{
  if(!gesture||e.touches.length!==1||!e.cancelable){gesture=null;return;}
  const t=e.touches[0],dx=t.clientX-gesture.x,dy=t.clientY-gesture.y,delta=gesture.lastY-t.clientY;
  gesture.lastY=t.clientY;
  if(!gesture.axis){
   if(Math.max(Math.abs(dx),Math.abs(dy))<5)return;
   gesture.axis=Math.abs(dy)>Math.abs(dx)*1.2?'vertical':'horizontal';
  }
  if(gesture.axis!=='vertical')return;
  const max=Math.max(0,wrap.scrollHeight-wrap.clientHeight);
  const outward=(delta>0&&wrap.scrollTop>=max-2)||(delta<0&&wrap.scrollTop<=2);
  if(!gesture.handoff&&!outward)return;
  gesture.handoff=true;e.preventDefault();
  window.scrollBy({top:delta,left:0,behavior:'instant'});
 },{passive:false});
 const reset=()=>{gesture=null};
 wrap.addEventListener('touchend',reset,{passive:true});
 wrap.addEventListener('touchcancel',reset,{passive:true});
}
function bind(){
 bindMapScrollHandoff();
 ui('inventoryPickConfirm').onclick=confirmInventoryPicker;ui('inventoryPickCancel').onclick=()=>{state.inventoryPick=null;renderInventoryPicker();refreshMap();};ui('commercialAlertOpen').onclick=()=>setView('listas');
 document.querySelectorAll('.nav-item').forEach(e=>e.addEventListener('click',()=>{closeNavigation(false);setView(e.dataset.view);ui('app').scrollIntoView({behavior:'instant',block:'start'});}));
 ['filterBlock','filterStage','filterList','filterArea','filterSearch'].forEach(id=>ui(id).addEventListener(id==='filterSearch'?'input':'change',refreshMap));
 ui('resetFilters').addEventListener('click',()=>{['filterBlock','filterStage','filterList','filterArea','filterSearch'].forEach(id=>ui(id).value='');refreshMap()});
 ui('zoomReset').onclick=()=>setZoom(1);
 ui('zoomFit').onclick=()=>setZoom(1);
 ui('zoomIn').onclick=()=>setZoom(state.zoom+.2);
 ui('zoomOut').onclick=()=>setZoom(state.zoom-.2);
 ui('mobileFiltersToggle').onclick=()=>{
   const open=ui('mapViewport').closest('.map-panel').classList.toggle('filters-open');
   ui('mobileFiltersToggle').setAttribute('aria-expanded',String(open));
 };
 ui('quickCardClose').onclick=()=>{state.quickDismissedId=state.selected;renderQuickHouse()};
 ui('quickDetailsButton').onclick=()=>{
   state.mobileDetailsOpen=true;
   ui('planoView').classList.add('details-expanded');
   const panel=ui('houseDetailPanel');
   panel.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
   panel.focus({preventScroll:true});
 };
 window.addEventListener('resize',()=>{
   if(state.resizePending)return;
   state.resizePending=true;
   window.requestAnimationFrame(()=>{state.resizePending=false;setZoom(state.zoom,false)});
 });
 ui('modeIso').onclick=()=>setMapMode('iso');
 ui('modePlan').onclick=()=>setMapMode('2d');
 ui('tableSearch').oninput=renderCatalog;ui('tableStatus').onchange=renderCatalog;
 ui('myStatus').onchange=renderMine;
 ui('inviteForm').onsubmit=inviteAdvisor;
 ui('reloadUsers').onclick=()=>loadRemote().catch(err=>notify(err.message,true));
 ui('reserveFilterHouse').oninput=renderReservations;
 ui('reserveFilterSeller').onchange=renderReservations;
 ui('reserveFilterStatus').onchange=renderReservations;
 ui('reserveReload').onclick=()=>loadRemote().catch(err=>notify(err.message,true));
 ui('passwordForm').onsubmit=saveInvitedPassword;
 ui('profileNameForm').onsubmit=saveProfileName;
 ui('profileNameCancel').onclick=()=>ui('profileNameDialog').close();
 ui('profileNameDialog').addEventListener('cancel',e=>{if(ui('profileNameSave').disabled)e.preventDefault()});
 document.querySelectorAll('.password-toggle').forEach(button=>{
  button.addEventListener('click',()=>{
   const input=ui(button.dataset.target);
   if(!input)return;
   const visible=input.type==='password';
   input.type=visible?'text':'password';
   button.setAttribute('aria-pressed',String(visible));
   button.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña');
   button.title=visible?'Ocultar contraseña':'Mostrar contraseña';
   button.querySelector('.eye-open').classList.toggle('hidden',visible);
   button.querySelector('.eye-closed').classList.toggle('hidden',!visible);
  });
 });
 ui('logoutButton').onclick=()=>{closeNavigation(false);logout()};
 ui('headerLogoutButton').onclick=logout;
 ui('actionClose').onclick=()=>ui('actionModal').classList.add('hidden');ui('actionModal').addEventListener('click',e=>{if(e.target===ui('actionModal'))ui('actionModal').classList.add('hidden')});ui('actionConfirm').onclick=performAction;
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){ui('actionModal').classList.add('hidden')}});
}
function setView(view){
 if(view==='mis'&&!admin())return notify('Acceso exclusivo de administración',true);
 if(view==='socios'&&!partner())return notify('Acceso exclusivo de socios',true);
 if(publicViewer()&&view!=='plano')return notify('Esta sección requiere activación como vendedor o administrador',true);
 if((view==='usuarios'||view==='actividad'||view==='listas'||view==='reservas')&&!admin())return notify('Solo administración puede abrir esta sección',true);
 if(view==='mis'&&!advisor()&&!admin())return notify('Esta sección requiere un vendedor activo',true);
 if(view!=='plano')state.inventoryPick=null;
 state.view=view;
 if(view==='plano')renderInventoryPicker();
 document.querySelectorAll('.nav-item').forEach(e=>e.classList.toggle('active',e.dataset.view===view));
 document.querySelectorAll('.view').forEach(e=>e.classList.toggle('visible',e.id===view+'View'));
 const meta={
  socios:['Portal de socios','Inteligencia comercial y seguimiento ejecutivo.'],
  plano:['Plano de Allegranza','Estado actualizado de las 125 viviendas del proyecto.'],
  listas:['Control comercial','Precios globales y ampliación administrativa del inventario.'],
  catalogo:['Catálogo de viviendas',admin()?'Consulta las viviendas por etapa, tipología, lista y estado.':'Consulta las viviendas por etapa, tipología y estado.'],
  mis:['Mis viviendas','Mis reservas y ventas, actualizadas con la actividad comercial.'],
  usuarios:['Vendedores y usuarios','Aprueba solicitudes de vendedor y administra sus permisos.'],
  reservas:['Gestión de reservas','Una reserva activa por vivienda, vendedor responsable y control de cupos.'],
  actividad:['Auditoría comercial','Registro de cambios en las ventas, reservas y habilitaciones.']
 };
 ui('viewTitle').textContent=meta[view][0];ui('viewSubtitle').textContent=meta[view][1];
 if(view==='listas')renderCohorts();
 if(view==='catalogo')renderCatalog();
 if(view==='mis')renderMine();
 if(view==='usuarios')renderUsers();
 if(view==='reservas')renderReservations();
 if(view==='actividad')renderAudit();
 if(view==='socios')renderPartnerPortal();
}
function setZoom(z,preserveFocus=true){
 const wrap=ui('mapWrap'),inner=ui('mapInner');
 const prevW=inner.clientWidth||wrap.clientWidth||1;
 const prevH=inner.clientHeight||1;
 const centerX=(wrap.scrollLeft+wrap.clientWidth/2)/prevW;
 const centerY=(wrap.scrollTop+wrap.clientHeight/2)/prevH;
 state.zoom=Math.min(2.6,Math.max(0.6,Math.round(Number(z)*10)/10));
 // The previous percentage width was defeated by CSS min-width on narrow screens.
 // A pixel width guarantees that every + / - click changes the real SVG and plan size.
 const base=window.innerWidth<=700?Math.max(830,wrap.clientWidth*1.45):wrap.clientWidth;
 inner.style.minWidth='0';
 inner.style.width=Math.round(base*state.zoom)+'px';
 ui('zoomLabel').textContent=Math.round(state.zoom*100)+' %';
 ui('zoomIn').disabled=state.zoom>=2.6;
 ui('zoomOut').disabled=state.zoom<=0.6;
 if(preserveFocus)window.requestAnimationFrame(()=>{
   wrap.scrollLeft=Math.max(0,centerX*inner.clientWidth-wrap.clientWidth/2);
   wrap.scrollTop=Math.max(0,centerY*inner.clientHeight-wrap.clientHeight/2);
 });
}
function hideMapTooltip(){
 ui('mapTooltip').classList.add('hidden');
}
function showMapTooltip(h,event){
 if(state.mapMode!=='iso')return;
 const box=ui('mapTooltip');
 if(publicIsometric()){box.innerHTML='<strong>Casa '+escaped(h.id)+'</strong>';}else{
 const price=housePrice(h);
 const showPrice=!publicViewer()&&h.enabled&&price!=null;
 box.innerHTML='<strong>Casa '+escaped(h.id)+'</strong>'+
  '<span class="tooltip-state '+derivedStatus(h)+'">'+escaped(statusText(h))+'</span>'+
  (showPrice?'<small>'+escaped(shortCOP(price))+'</small>':'');}
 const wrap=ui('mapWrap').getBoundingClientRect();
 const x=Math.max(12,Math.min(event.clientX-wrap.left+16,wrap.width-200));
 const y=Math.max(10,Math.min(event.clientY-wrap.top-58,wrap.height-88));
 box.style.left=x+'px';
 box.style.top=y+'px';
 box.classList.remove('hidden');
}
function setMapMode(mode){
 const chosen=state.inventoryPick===null&&mode==='iso'&&window.AllegranzaIsometric?'iso':'2d';
 state.mapMode=chosen;
 const isIso=chosen==='iso';
 ui('mapInner').classList.toggle('isometric-mode',isIso);
 if(!isIso)ui('mapInner').style.aspectRatio='';
 ui('modeIso').classList.toggle('is-active',isIso);
 ui('modePlan').classList.toggle('is-active',!isIso);
 ui('modeIso').setAttribute('aria-pressed',String(isIso));
 ui('modePlan').setAttribute('aria-pressed',String(!isIso));
 ui('mapHeading').textContent=isIso?'Allegranza · vista isométrica':'Plano urbanístico del proyecto';
 ui('mapSceneNote').classList.toggle('hidden',!isIso);
 if(!publicIsometric()&&!state.lots.some(h=>h.id===state.selected))state.selected=null;
 syncMapPresentation();
 hideMapTooltip();
 refreshMap();
 renderDetail();
 setZoom(state.zoom,false);
}
function syncMapPresentation(){
 const neutral=publicIsometric(),isIso=state.mapMode==='iso';
 document.body.classList.toggle('public-isometric',neutral);
 ui('mapModeLabel').textContent=neutral?'Vista isométrica del conjunto · todas las manzanas':limitedInventory()?'Plano del proyecto · viviendas disponibles':isIso?'Distribución esquemática de las viviendas':'Implantación actualizada del proyecto';
 ui('planOverlay').setAttribute('aria-label',neutral?'Vista isométrica de todas las viviendas':limitedInventory()?'Plano interactivo de viviendas disponibles':isIso?'Vista isométrica interactiva del proyecto':'Plano 2D interactivo del proyecto');
 if(publicViewer()){
  ui('demoBanner').innerHTML=neutral?'<strong>Vista pública de Allegranza.</strong> Explora la distribución completa del conjunto.':'<strong>Vista pública de Allegranza.</strong> Consulta únicamente las viviendas disponibles. Los precios requieren autorización como vendedor.';
 }
}
function passes(h){let f=id=>ui(id).value;return (!f('filterBlock')||(h.block||h.id?.charAt(0))===f('filterBlock'))&&(!f('filterStage')||h.stage===Number(f('filterStage')))&&(!f('filterArea')||h.area_m2===Number(f('filterArea')))&&(!f('filterSearch')||h.id.toLowerCase().includes(f('filterSearch').trim().toLowerCase()))}
function publicBlockHull(points){
 const sorted=points.slice().sort((a,b)=>a.x-b.x||a.y-b.y);
 const cross=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
 const lower=[],upper=[];
 for(const p of sorted){while(lower.length>=2&&cross(lower[lower.length-2],lower[lower.length-1],p)<=0)lower.pop();lower.push(p)}
 for(const p of sorted.slice().reverse()){while(upper.length>=2&&cross(upper[upper.length-2],upper[upper.length-1],p)<=0)upper.pop();upper.push(p)}
 lower.pop();upper.pop();
 return lower.concat(upper);
}
function renderPublicBlockBoundaries(svg,ns){
 for(const name of 'ABCDEFGHIJ'){
  const pts=state.lots.filter(h=>h.id.startsWith(name)&&Number.isFinite(h.x)&&Number.isFinite(h.y)).map(h=>({x:h.x,y:h.y}));
  if(pts.length<3)continue;
  const hull=publicBlockHull(pts);
  if(!hull.length)continue;
  const cx=pts.reduce((a,p)=>a+p.x,0)/pts.length,cy=pts.reduce((a,p)=>a+p.y,0)/pts.length;
  const polygon=document.createElementNS(ns,'polygon');
  polygon.setAttribute('class','public-block-outline');
  polygon.setAttribute('points',hull.map(p=>{
    const d=Math.max(10,Math.hypot(p.x-cx,p.y-cy));
    return (p.x+(p.x-cx)*18/d).toFixed(1)+','+(p.y+(p.y-cy)*18/d).toFixed(1);
  }).join(' '));
  polygon.setAttribute('aria-hidden','true');
  svg.appendChild(polygon);
  const label=document.createElementNS(ns,'text');
  label.setAttribute('class','public-block-label');
  label.setAttribute('x',cx);label.setAttribute('y',cy);
  label.setAttribute('aria-hidden','true');
  label.textContent=name;
  svg.appendChild(label);
 }
}
function eligibleForInventory(h){return h&&!h.delivered&&!h.enabled&&['pendiente','disponible'].includes(h.status);}
function renderInventoryPicker(){const bar=ui('inventoryPickBar');if(!bar)return;const active=admin()&&state.inventoryPick!==null;bar.classList.toggle('hidden',!active);if(!active)return;ui('inventoryPickCount').textContent=state.inventoryPick.size+' viviendas seleccionadas';ui('inventoryPickConfirm').disabled=!state.inventoryPick.size;}
function startInventoryPicker(ids){if(!admin())return;state.inventoryPick=new Set(ids);setView('plano');setMapMode('2d');renderInventoryPicker();notify('Selecciona o quita viviendas directamente en el plano');}
async function confirmInventoryPicker(){if(!admin()||!state.inventoryPick?.size)return;const ids=[...state.inventoryPick];if(!confirm('¿Habilitar '+ids.length+' viviendas?'))return;try{await verifyToken();await remoteRequest('/rest/v1/rpc/allegranza_enable_selection',{method:'POST',body:JSON.stringify({p_ids:ids})});state.inventoryPick=null;await loadRemote();renderInventoryPicker();notify('Inventario ampliado')}catch(e){notify(e.message,true)}}
function refreshMap(){
 const svg=ui('planOverlay');
 svg.replaceChildren();
 const ns='http://www.w3.org/2000/svg';
 if(state.inventoryPick===null&&state.mapMode==='iso'&&window.AllegranzaIsometric){
  window.AllegranzaIsometric.render(svg,{
   lots:publicIsometric()?(state.mapGeometry||[]):admin()?state.lots:visibleInventory(),
    neutral:publicIsometric(),
    showVisualOnly:admin()||partner(),
   geometry:state.mapGeometry||state.lots,
   selected:state.selected,
   matches:publicIsometric()?h=>(!ui('filterBlock').value||h.block===ui('filterBlock').value)&&(!ui('filterSearch').value||h.id.toLowerCase().includes(ui('filterSearch').value.trim().toLowerCase())):passes,
   status:derivedStatus,
   statusText,
   onSelect:choose,
   onHover:showMapTooltip,
   onLeave:hideMapTooltip
  });
  return;
 }
 svg.setAttribute('viewBox','0 0 2048 875');
 // The supplied implantation already contains the names and numbers of every block.
 for(const h of (admin()?state.lots:visibleInventory())){
  const g=document.createElementNS(ns,'g');
  const picking=state.inventoryPick!==null;const picked=picking?state.inventoryPick.has(h.id):h.id===state.selected;
  g.setAttribute('class','house-pin '+((picking?!eligibleForInventory(h):!passes(h))?'ignored':'')+(picked?' picked':'')+(picking&&picked?' inventory-picked':''));
  g.setAttribute('data-house',h.id);
  if(picking)g.setAttribute('aria-pressed',String(picked));
  g.setAttribute('transform',`translate(${h.x} ${h.y})`);
  g.setAttribute('tabindex','0');
  g.setAttribute('role','button');
  g.setAttribute('aria-label',`Casa ${h.id}, ${statusText(h)}`);
  // Invisible, lot-sized hit target. A is a long row; the lower blocks are horizontal pairs.
  const hit=document.createElementNS(ns,'rect');
  const rowA=h.block==='A'||h.id.startsWith('A');
  hit.setAttribute('class','house-hit-area');
  hit.setAttribute('x',rowA?-13.5:-28);
  hit.setAttribute('y',rowA?-30:-14);
  hit.setAttribute('width',rowA?27:56);
  hit.setAttribute('height',rowA?54:28);
  hit.setAttribute('fill','transparent');
  hit.setAttribute('pointer-events','all');
  const circle=document.createElementNS(ns,'circle');
  circle.setAttribute('class','house-marker');
  circle.setAttribute('r',h.id===state.selected?13:11.5);
  circle.setAttribute('fill',picking&&picked?'#2563eb':{
    disponible:'#12b68b',separada:'#3b82f6',reservada:'#e7af37',vendida:'#e8535b',
    bloqueada:'#805e70',no_habilitada:'#8a9bab'
  }[derivedStatus(h)]);
  const t=document.createElementNS(ns,'text');
  t.setAttribute('class','house-marker');
  t.textContent=h.id.substring(1);
  g.append(hit,circle,t);
  const hint=document.createElementNS(ns,'title');
  hint.textContent=publicViewer()?`${h.id} · ${statusText(h)}`:
  admin()?`${h.id} · ${h.area_m2} m² · ${houseListLabel(h)} · ${statusText(h)}`:
  `${h.id} · ${h.area_m2} m² · ${statusText(h)}`;
  g.append(hint);
  g.onclick=()=>choose(h.id);
  g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(h.id)}};
  svg.append(g);
 }
}
function choose(id){
 if(publicIsometric()){
  if(!(state.mapGeometry||[]).some(h=>h.id===id))return;
 }else if(limitedInventory()&&!visibleInventory().some(h=>h.id===id))return;
 if(!admin()&&excludedHouse(state.lots.find(h=>h.id===id)||{}))return;
 if(admin()&&state.inventoryPick!==null){const h=state.lots.find(x=>x.id===id);if(!eligibleForInventory(h))return notify('Esta vivienda no se puede habilitar',true);state.inventoryPick.has(id)?state.inventoryPick.delete(id):state.inventoryPick.add(id);renderInventoryPicker();refreshMap();return;}
 state.selected=id;
 state.quickDismissedId=null;
 state.mobileDetailsOpen=false;
 ui('planoView').classList.remove('details-expanded');
 hideMapTooltip();
 setView('plano');
 refreshMap();
 renderDetail();
}
function deliveryEstimate(h){return ({1:'3,5 años',2:'3,5 – 4,5 años',3:'4,5 – 5,5 años',4:'5,5 – 6 años'})[Number(h?.stage)]||'Por definir';}
function deliveryDetail(h){return '<div class="metric-box" style="margin:12px 0"><small>ENTREGA ESTIMADA · ETAPA '+escaped(h.stage)+'</small><b>'+escaped(deliveryEstimate(h))+'</b></div>';}
function renderQuickHouse(){
 const h=selectedHouse(),card=ui('quickHouseCard');
 if(publicIsometric()||!h||(!admin()&&excludedHouse(h))||state.quickDismissedId===h.id){
  card.classList.add('hidden');
  ui('quickPrice').textContent='';
  return;
 }
 const status=derivedStatus(h);
 ui('quickHouseId').textContent='Casa '+h.id;
 let delivery=ui('quickDelivery');
 if(!delivery){delivery=document.createElement('p');delivery.id='quickDelivery';delivery.style.cssText='margin:8px 0 0;font-size:12px;line-height:1.4;color:#40536a;font-weight:600';card.append(delivery);}
 delivery.textContent='Entrega estimada · Etapa '+h.stage+': '+deliveryEstimate(h);
 const statusEl=ui('quickHouseStatus');
 statusEl.textContent=statusText(h);
 statusEl.className='status-pill '+status;
 // Only authorized clients can see price. Do not leak disabled prices to advisors.
 let label='Precio comercial',value='Sin precio asignado';
 if(publicViewer()){
  label='Información comercial privada';
  value='Solo vendedores autorizados';
 }else if(advisor()&&!h.enabled){
  label='Vivienda no habilitada';
  value='Precio no disponible';
 }else{
  const price=housePrice(h);
  label=h.status==='vendida'?'Valor de venta registrado':'Precio comercial';
  if(price!=null)value=valCOP(price);
 }
 ui('quickPriceCaption').textContent=label;
 ui('quickPrice').textContent=value;
 card.classList.remove('hidden');
}
function holdButton(action,label){return '<button class="btn btn-outline" data-hold="'+action+'">'+label+'</button>';}
function holdDetail(h){return derivedStatus(h)==='separada'?'<div class="metric-box"><small>SEPARACIÓN VIGENTE HASTA</small><b>'+escaped(showDate(h.hold_until))+'</b><span data-hold-clock="'+escaped(h.hold_until)+'"></span></div>':'';}
function updateHoldClocks(){document.querySelectorAll('[data-hold-clock]').forEach(e=>{const n=Math.max(0,Math.ceil((Date.parse(e.dataset.holdClock)-Date.now())/1000));e.textContent=Math.floor(n/3600)+'h '+Math.floor(n%3600/60)+'m '+n%60+'s';});}
async function runHold(h,action,button){let comment=null;if(action==='separate'){comment=await askHoldComment(h);if(comment===null)return;}else if(!confirm('¿Confirmar '+button.textContent+' para '+h.id+'?'))return;button.disabled=true;try{await verifyToken();const names={separate:'separate',request:'request_sale',extend:'extend_hold',release:'resolve_hold',reserve:'resolve_hold',sell:'resolve_hold'};const args={p_house_id:h.id};if(action==='separate')args.p_comment=comment;if(['release','reserve','sell'].includes(action))args.p_action=action;await remoteRequest('/rest/v1/rpc/allegranza_'+names[action],{method:'POST',body:JSON.stringify(args)});await loadRemote();if(['separate','request'].includes(action)){try{const result=await remoteRequest('/functions/v1/allegranza-notifications',{method:'POST',body:'{}'});notify(result.failed?'Operación registrada; correo pendiente de reintento':'Operación registrada')}catch{notify('Operación registrada; correo pendiente de envío',true)}}else notify('Operación registrada');}catch(e){notify(e.message,true)}finally{button.disabled=false;}}
setInterval(updateHoldClocks,1000);
function renderDetail(){
 const el=ui('detailContent'),h=selectedHouse();
 renderQuickHouse();
 ui('detailNumber').textContent=h?.id??'—';
 ui('visitHouse').classList.toggle('hidden',!h);
 if(h)ui('visitHouse').href='./assets/experiencia.html?casa='+encodeURIComponent(h.id)+'#habitar';
 if(publicIsometric()){
   el.innerHTML=h?'<h2 class="detail-title">Casa '+escaped(h.id)+'</h2><div class="metric-box"><small>MANZANA</small><b>'+escaped(h.block)+'</b></div>':'<div class="empty-detail"><div class="empty-house">⌂</div><strong>Selecciona una vivienda</strong><p>Explora su ubicación en el conjunto.</p></div>';
   return;
 }
 if(!h){el.innerHTML='<div class="empty-detail"><div class="empty-house">⌂</div><strong>Selecciona una vivienda</strong><p>Haz clic en el plano para consultar la casa y su estado.</p></div>';return}
 const status=derivedStatus(h);
 if(!admin()&&excludedHouse(h)){el.innerHTML='<p>Vivienda fuera del inventario comercial.</p>';return;}
 if(publicViewer()){
  el.innerHTML=`<h2 class="detail-title">Casa ${escaped(h.id)}</h2>
   <span class="status-pill ${status}">${statusText(h)}</span>
   ${deliveryDetail(h)}${holdDetail(h)}
   <p class="public-only-notice">Vista pública: ubicación, estado y plazo estimado de entrega. Los precios y datos comerciales son privados.</p>`;
  return;
 }
 const price=housePrice(h), count=reservationCount(h),mine=myActiveReservation(h);
 const hiddenPrice=advisor()&&!h.enabled;
 let html=`<h2 class="detail-title">Casa ${escaped(h.id)}</h2>
 <span class="status-pill ${status}">${statusText(h)}</span>
 <div class="detail-stats">
   <div class="metric-box"><small>MANZANA</small><b>${escaped(h.block)}</b></div>
   <div class="metric-box"><small>ETAPA</small><b>Etapa ${h.stage}</b></div>
   <div class="metric-box"><small>TIPOLOGÍA</small><b>${h.area_m2} m²</b></div>
   ${admin()?`<div class="metric-box"><small>LISTA COMERCIAL</small><b>${escaped(houseListLabel(h))}</b></div>`:''}
 </div>
 ${deliveryDetail(h)}${holdDetail(h)}
 ${admin()&&status==='separada'?'<div class="metric-box hold-comment"><small>COMENTARIO DE SEPARACIÓN</small><p>'+escaped(state.holdComments?.[h.id]||'Sin comentario registrado')+'</p></div>':''}
 <div class="price-hero">
  <span>${hiddenPrice?'Precio restringido':'Precio comercial'}</span>
  <strong>${hiddenPrice?'No disponible':shortCOP(price)}</strong>
  <div class="price-note">${hiddenPrice?'La vivienda aún no está habilitada.':valCOP(price)}</div>
 </div>
 <div class="reserve-capacity">
   <span>Reservas activas</span><strong>${count} / 1</strong>
   <div class="reserve-capacity-track"><span style="width:${Math.min(100,count*100)}%"></span></div>
   <small>${count>=1?'La vivienda tiene una reserva activa.':'Sin reserva activa.'}</small>
 </div>`;
 if(admin()||partner()){
   html+='<div class="detail-section-title">Evolución comercial por listas</div><div class="price-grid">';
   for(let i=0;i<7;i++)html+=`<div class="price-list-item ${globalCommercial().tier===i?'active':''}"><small>Lista ${i}</small><strong>${shortCOP(getPrice(i,h.area_m2))}</strong></div>`;
   html+='</div>';
 }
 if(h.status==='vendida'&&!h.delivered){
   html+='<div class="detail-section-title">Responsable de venta</div><div class="agent-info"><strong>'+escaped(admin()?sellerName(h.agent_id):h.agent_id===myId()?'Tú':'Venta registrada')+'</strong></div>';
   if(admin()&&activeSellers().length){
     html+='<div class="agent-assign"><label for="agentAssignment">Reasignar responsable de venta</label><select id="agentAssignment"><option value="">Seleccionar asesor</option>';
     for(const p of activeSellers())html+='<option value="'+escaped(p.user_id)+'"'+(p.user_id===h.agent_id?' selected':'')+'>'+escaped(p.display_name||p.email||p.user_id)+'</option>';
     html+='</select><button type="button" class="btn btn-outline" id="assignAgentButton">Guardar asesor</button></div>';
   }
 }
 if(count>0){
  html+='<div class="detail-section-title">Reservas individuales</div>';
  if(admin()){
   for(const r of activeReservations(h.id)){
     html+=`<div class="reserve-detail-item">
      <div><strong>Reserva #${r.id} · ${escaped(sellerName(r.advisor_id))}</strong>
      <small>${escaped(showDate(r.created_at))}</small></div>
      <div class="reserve-detail-actions">
       <button class="btn btn-outline" data-res-action="release-reservation" data-res-id="${r.id}">Liberar</button>
       <button class="btn btn-outline" data-res-action="reassign-reservation" data-res-id="${r.id}">Reasignar</button>
       <button class="btn btn-primary" data-res-action="sell-reservation" data-res-id="${r.id}">Vender</button>
      </div></div>`;
   }
  }else if(mine){
   html+=`<div class="reserve-detail-item">
     <div><strong>Tu reserva #${mine.id}</strong><small>Creada el ${escaped(showDate(mine.created_at))}</small></div>
     <div class="reserve-detail-actions">
       <span>La reserva es gestionada por administración.</span>
     </div>
   </div>`;
  }else{
   html+='<p class="mini-caution">La vivienda tiene reservas de otros asesores. Solo administración puede gestionar reservas.</p>';
  }
 }
 if(editable()){
  html+='<div class="detail-section-title">Acciones autorizadas</div><div class="detail-actions">';
  if(admin()&&!h.delivered&&!['vendida','reservada','separada','bloqueada'].includes(status))html+=`<button class="btn ${h.enabled?'btn-warning':'btn-outline'}" data-act="toggle" data-house="${h.id}">${h.enabled?'Deshabilitar':'Habilitar'}</button>`;
  if(admin()&&!h.delivered&&!['vendida','reservada','separada'].includes(status))html+=`<button class="btn btn-outline" id="editTypology">Cambiar a ${h.area_m2===108?'medianera':'esquinera'}</button>`;
  if(h.enabled&&!h.delivered&&status==='disponible'){
   if(advisor()||globalCommercial().available>0)html+=holdButton('separate','Separar vivienda (48 h)');
   if(advisor()&&!h.sale_requested)html+=holdButton('request','Solicitar venta');
  }
  if(status==='separada'){
   if(admin()){html+=holdButton('extend','Extender otras 48 horas')+holdButton('release','Liberar separación')+holdButton('reserve','Confirmar reserva')+holdButton('sell','Confirmar venta');}
   if(advisor()&&h.my_hold&&!h.sale_requested)html+=holdButton('request','Solicitar venta');
  }
  if(advisor()&&mine&&!h.sale_requested)html+=holdButton('request','Solicitar venta');
  if(advisor()&&h.sale_requested)html+='<p>Solicitud de venta pendiente de aprobación.</p>';
  if(admin()&&h.enabled&&!h.delivered&&status==='disponible'){
   if(count===0 && globalCommercial().available>0)html+=`<button class="btn btn-outline" data-act="reservada" data-house="${h.id}">Confirmar reserva</button>`;
   if(count===0&&globalCommercial().available>0)html+=`<button class="btn btn-primary" data-act="vendida" data-house="${h.id}">Confirmar venta directa</button>`;
  }
  if(admin()&&!h.delivered&&status==='vendida')html+=`<button class="btn btn-danger" data-act="reverse-sale" data-house="${h.id}">Devolver venta</button>`;
  if(admin()&&!h.delivered&&status==='bloqueada')html+=`<button class="btn btn-primary" data-act="unblock-house" data-house="${h.id}">Desbloquear vivienda</button>`;
  if(admin()&&!h.delivered&&status!=='bloqueada'&&status!=='separada'&&count===0&&status!=='vendida')html+=`<button class="btn btn-warning" data-act="bloqueada" data-house="${h.id}">Bloquear</button>`;
  html+='</div>';
 }
 el.innerHTML=html;
 el.querySelectorAll('[data-hold]').forEach(b=>b.onclick=()=>runHold(h,b.dataset.hold,b));
 el.querySelectorAll('[data-act]').forEach(btn=>btn.onclick=()=>openAction(btn.dataset.house,btn.dataset.act));
 el.querySelectorAll('[data-res-action]').forEach(btn=>btn.onclick=()=>openAction('res:'+btn.dataset.resId,btn.dataset.resAction));
 const typeBtn=ui('editTypology');
 if(typeBtn)typeBtn.onclick=async()=>{const area=h.area_m2===108?104.5:108;if(!confirm('¿Cambiar '+h.id+' a '+area+' m²?'))return;try{await verifyToken();await remoteRequest('/rest/v1/rpc/allegranza_set_typology',{method:'POST',body:JSON.stringify({p_house_id:h.id,p_area_m2:area})});await loadRemote();notify('Tipología actualizada')}catch(e){notify(e.message,true)}};
 const assign=ui('assignAgentButton');
 if(assign)assign.onclick=()=>assignAdvisorToHouse(h.id,ui('agentAssignment').value);
}
function setMetricRing(id,count,total){
 const value=ui(id);if(!value)return;
 const n=Math.max(0,Number(count)||0),base=Math.max(0,Number(total)||0),pct=base?Math.min(100,n/base*100):0;
 value.textContent=n;
 const card=value.closest('.metric-ring');if(!card)return;
 const arc=card.querySelector('.ring-arc'),percent=card.querySelector('.ring-percent'),unit=card.querySelector('.ring-unit');
 if(arc){arc.setAttribute('stroke-dasharray',pct+' 100');arc.style.opacity=pct>0?'1':'0';}
 if(percent)percent.textContent=pct.toLocaleString('es-CO',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
 if(unit)unit.textContent=n===1?' vivienda':' viviendas';
 card.setAttribute('aria-label',card.dataset.metricLabel+': '+n+' de '+base+' viviendas ('+pct.toFixed(1)+'%)');
}
function hideCommercialSummary(){
 const summary=ui('commercialSummary');
 if(!summary)return;
 summary.hidden=true;
 summary.classList.add('hidden');
 ui('kpiTotal').textContent='—';
 ui('kpiSoldFoot').textContent='';
 for(const id of ['kpiAvailable','kpiSeparated','kpiReserved','kpiSold','kpiPending']){
  const value=ui(id);if(!value)continue;
  setMetricRing(id,0,0);
  value.textContent='—';
  const card=value.closest('.metric-ring');
  card?.removeAttribute('aria-label');
  const percent=card?.querySelector('.ring-percent');if(percent)percent.textContent='—';
 }
}
function renderKPIs(){
 if(limitedInventory()){hideCommercialSummary();ui('dynamicHousingTotal').textContent='Proyecto residencial · 4 etapas';ui('dynamicMapCaption').textContent='Explora las viviendas disponibles.';ui('dynamicCatalogTitle').textContent='Viviendas disponibles';if(state.view==='plano')ui('viewSubtitle').textContent='Consulta las viviendas disponibles del proyecto.';return;}
 const all=visibleInventory(),total=all.length,nums={disponible:0,separada:0,reservada:0,vendida:0,no_habilitada:0};
 for(const h of all){const status=derivedStatus(h);if(status in nums)nums[status]++;}
 const side=ui('dynamicHousingTotal');if(side)side.textContent=total+' viviendas · 4 etapas';
 const heading=ui('dynamicCatalogTitle');if(heading)heading.textContent='Inventario de las '+total+' casas';
 const caption=ui('dynamicMapCaption');if(caption)caption.textContent='Explora las '+total+' casas y consulta su estado comercial.';
 if(state.view==='plano')ui('viewSubtitle').textContent='Estado actualizado de las '+total+' viviendas del proyecto.';
 ui('kpiTotal').textContent=total;
 setMetricRing('kpiAvailable',nums.disponible,total);
 setMetricRing('kpiSeparated',nums.separada,total);
 setMetricRing('kpiReserved',nums.reservada,total);
 setMetricRing('kpiSold',nums.vendida,total);
 setMetricRing('kpiPending',nums.no_habilitada,total);
 ui('kpiSoldFoot').textContent=all.filter(h=>h.delivered).length+' entregadas · '+all.filter(h=>!h.delivered&&h.status==='vendida').length+' ventas comerciales';
 // Only a verified administrator or partner can reveal populated indicators.
 const summary=ui('commercialSummary');
 if(summary&&(admin()||partner())&&state.remote){summary.classList.remove('hidden');summary.hidden=false;}
}
function renderCohorts(){
 const grid=ui('cohortGrid');grid.replaceChildren();if(!admin())return;
 const c=globalCommercial(), eligible=state.lots.filter(eligibleForInventory);
 const section=document.createElement('div');section.className='panel cohort-panel';
 section.innerHTML=`<h3>Control comercial global</h3><p>Ventas confirmadas: ${c.sold} · Cupos libres: ${c.available} · Lista vigente: ${c.tier<0?'Agotada':c.tier}</p><p>Viviendas habilitadas: ${state.lots.filter(h=>h.enabled&&!h.delivered).length} · Pendientes: ${eligible.length}</p><p>La apertura de inventario requiere confirmación administrativa.</p>`;
 const suggestion=document.createElement('div');suggestion.innerHTML='<label>Cantidad recomendada <input id="recommendQty" type="number" min="1" max="112" value="'+Math.min(c.recommendation||15,eligible.length)+'"></label> <button class="btn btn-outline" id="suggestHouses">Seleccionar recomendación</button><p id="selectionCount"></p><div id="inventoryChoices" class="cohort-track"></div><button class="btn btn-outline" id="pickOnMap">Editar selección en el plano</button> <button class="btn btn-primary" id="confirmInventory">Habilitar selección</button>';
 section.append(suggestion);grid.append(section);
 const selected=new Set(AllegranzaCommercial.recommend(eligible,Math.min(c.recommendation||15,eligible.length)));
 const draw=()=>{const root=ui('inventoryChoices');root.replaceChildren();for(const h of AllegranzaCommercial.ordered(eligible)){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=selected.has(h.id);input.onchange=()=>{input.checked?selected.add(h.id):selected.delete(h.id);ui('selectionCount').textContent=selected.size+' viviendas seleccionadas';ui('confirmInventory').disabled=!selected.size};label.className='cohort-cell';label.append(input,document.createTextNode(h.id+' · '+h.area_m2+' m²'));root.append(label)}ui('selectionCount').textContent=selected.size+' viviendas seleccionadas';ui('confirmInventory').disabled=!selected.size};
 ui('suggestHouses').onclick=()=>{selected.clear();for(const id of AllegranzaCommercial.recommend(eligible,Math.max(0,Math.min(112,Math.floor(Number(ui('recommendQty').value)||0)))))selected.add(id);draw()};
 ui('pickOnMap').onclick=()=>startInventoryPicker([...selected]);
 ui('confirmInventory').onclick=async()=>{if(!selected.size||!confirm('¿Habilitar '+selected.size+' viviendas?'))return;try{await verifyToken();await remoteRequest('/rest/v1/rpc/allegranza_enable_selection',{method:'POST',body:JSON.stringify({p_ids:[...selected]})});await loadRemote();notify('Inventario ampliado')}catch(e){notify(e.message,true)}};draw();
}
function renderCatalog(){
 const body=ui('inventoryBody');body.replaceChildren();
 if(publicViewer()){body.innerHTML='<tr><td colspan="5">El inventario comercial requiere activación como vendedor.</td></tr>';return;}
 const search=ui('tableSearch').value.trim().toUpperCase(),status=ui('tableStatus').value;
 ui('agentColumnHead').classList.toggle('hidden',!admin());
 for(const h of visibleInventory().filter(h=>(!search||h.id.includes(search))&&(!status||derivedStatus(h)===status))){
  const row=document.createElement('tr');
  const displayPrice=housePrice(h);
  const priceLabel=advisor()&&!h.enabled?'Restringido':shortCOP(displayPrice);
  row.innerHTML=`<td>${escaped(h.id)}</td><td>Etapa ${h.stage}</td><td>${h.area_m2} m²</td>${admin()?'<td>'+escaped(houseListLabel(h))+'</td>':''}<td>${priceLabel}</td><td><span class="status-pill ${derivedStatus(h)}">${statusText(h)}</span></td>${admin()?'<td>'+escaped(agentLabel(h.agent_id))+'</td>':''}`;
  row.onclick=()=>choose(h.id);body.appendChild(row);
 }
 if(!body.children.length)body.innerHTML='<tr><td colspan="'+(admin()?7:5)+'">Sin viviendas que coincidan con el filtro.</td></tr>';
}
function renderMine(){
 const root=ui('myHousesBody');root.replaceChildren();
 const id=myId();
 const ownReserved=state.reservations.filter(r=>r.status==='activa'&&r.advisor_id===id);
 const soldHouses=state.lots.filter(h=>h.status==='vendida'&&h.agent_id===id);
 const ownSeparated=state.lots.filter(h=>derivedStatus(h)==='separada'&&(h.my_hold||h.hold_owner===id));
 const portfolioTotal=ownSeparated.length+ownReserved.length+soldHouses.length;
 setMetricRing('mySeparated',ownSeparated.length,portfolioTotal);
 setMetricRing('myReserved',ownReserved.length,portfolioTotal);
 setMetricRing('mySold',soldHouses.length,portfolioTotal);
 const entries=[
  ...state.lots.filter(h=>derivedStatus(h)==='separada'&&(h.my_hold||h.hold_owner===id)).map(h=>({house:h,status:'separada',date:h.hold_until})),
  ...ownReserved.map(r=>({house:state.lots.find(h=>h.id===r.house_id),status:'reservada',date:r.created_at,reservation:r})),
  ...soldHouses.map(h=>({house:h,status:'vendida',date:h.sold_at||h.status_changed_at}))
 ].filter(x=>x.house).sort((a,b)=>new Date(b.date||0)-new Date(a.date||0));
 for(const e of entries){
  if(ui('myStatus').value&&ui('myStatus').value!==e.status)continue;
  const h=e.house,row=document.createElement('tr'),price=housePrice(h);
  row.innerHTML=`<td><strong>${escaped(h.id)}</strong></td><td>Manzana ${escaped(h.block)}</td><td>${h.area_m2} m²</td>${admin()?'<td>'+escaped(houseListLabel(h))+'</td>':''}<td>${advisor()&&!h.enabled?'Restringido':shortCOP(price)}</td><td><span class="status-pill ${e.status}">${e.status==='separada'?'Separada':e.status==='reservada'?'Reservada':'Vendida'}</span></td><td>${escaped(showDate(e.date))}</td>`;
  row.onclick=()=>{setView('plano');choose(h.id)};
  root.appendChild(row);
 }
 if(!root.children.length)root.innerHTML='<tr><td colspan="'+(admin()?7:6)+'">No tienes viviendas asignadas con ese estado.</td></tr>';
}
function renderReservations(){
 const body=ui('reservationsBody');if(!body)return;
 body.replaceChildren();
 if(!admin()){body.innerHTML='<tr><td colspan="6">Solo administración puede consultar esta sección.</td></tr>';return;}
 let pending=ui('pendingSalePanel');if(!pending){pending=document.createElement('div');pending.id='pendingSalePanel';pending.className='panel';ui('reservasView').querySelector('.section-header').after(pending);}pending.replaceChildren();const heading=document.createElement('h3');heading.textContent='Solicitudes de venta pendientes';pending.append(heading);for(const req of state.pendingSales||[]){const line=document.createElement('div');line.textContent=req.house_id+' · '+sellerName(req.actor)+' ';for(const approve of [true,false]){const b=document.createElement('button');b.className='btn btn-outline';b.textContent=approve?'Confirmar venta':'Rechazar';b.onclick=async()=>{if(!confirm(b.textContent+' '+req.house_id+'?'))return;try{await verifyToken();await remoteRequest('/rest/v1/rpc/allegranza_review_sale',{method:'POST',body:JSON.stringify({p_request_id:req.id,p_approve:approve})});await loadRemote();notify('Solicitud revisada')}catch(e){notify(e.message,true)}};line.append(b);}pending.append(line);}if(!(state.pendingSales||[]).length)pending.append('No hay solicitudes pendientes.');
 const active=state.reservations.filter(r=>r.status==='activa');
 const countByHouse=new Map();
 for(const r of active)countByHouse.set(r.house_id,(countByHouse.get(r.house_id)||0)+1);
 const commercialTotal=visibleInventory().filter(h=>!h.delivered).length;
 setMetricRing('reserveActive',active.length,commercialTotal);
 setMetricRing('reserveHouses',visibleInventory().filter(h=>derivedStatus(h)==='separada').length,commercialTotal);
 setMetricRing('reserveFull',(state.pendingSales||[]).length,commercialTotal);
 const sellers=ui('reserveFilterSeller'),prior=sellers.value;
 sellers.replaceChildren();
 const first=document.createElement('option');first.value='';first.textContent='Todos los vendedores';sellers.appendChild(first);
 for(const p of state.users.filter(p=>p.role==='asesor').sort((a,b)=>(a.display_name||a.email||'').localeCompare(b.display_name||b.email||''))){
  const opt=document.createElement('option');opt.value=p.user_id;opt.textContent=p.display_name||p.email||p.user_id;sellers.appendChild(opt);
 }
 sellers.value=prior;
 const house=ui('reserveFilterHouse').value.trim().toUpperCase(),advisorId=sellers.value;
 const filter=ui('reserveFilterStatus').value;
 const items=state.reservations.filter(r=>(!house||r.house_id.toUpperCase().includes(house))&&
  (!advisorId||r.advisor_id===advisorId)&&
  (filter==='todas'||r.status===filter));
 for(const r of items){
  const tr=document.createElement('tr'),count=countByHouse.get(r.house_id)||0;
  const color=r.status==='activa'?'reservada':r.status==='convertida'?'vendida':'no_habilitada';
  const statusNames={activa:'Activa',liberada:'Liberada',convertida:'Convertida en venta',cancelada_venta:'Cerrada por venta'};
  const actions=r.status==='activa'?
    `<button type="button" class="btn btn-outline" data-res-action="release-reservation">Liberar</button>
       <button type="button" class="btn btn-outline" data-res-action="reassign-reservation">Reasignar</button>
       <button type="button" class="btn btn-primary" data-res-action="sell-reservation">Confirmar venta</button>`:'';
  tr.innerHTML=`<td><strong>${escaped(r.house_id)}</strong><small class="reserve-small">${count}/1 activa</small></td>
   <td>${escaped(sellerName(r.advisor_id))}</td>
   <td><span class="status-pill ${color}">${escaped(statusNames[r.status]||r.status)}</span></td>
   <td>#${r.id}</td><td>${escaped(showDate(r.created_at))}</td>
   <td><div class="reservation-row-actions"><button type="button" class="btn btn-outline" data-res-action="view">Ver casa</button>${actions}</div></td>`;
  tr.querySelectorAll('button[data-res-action]').forEach(button=>button.onclick=()=>{
   const act=button.dataset.resAction;
   if(act==='view'){setView('plano');choose(r.house_id)}else openAction('res:'+r.id,act);
  });
  body.appendChild(tr);
 }
 if(!body.children.length)body.innerHTML='<tr><td colspan="6">No hay reservas que coincidan con el filtro.</td></tr>';
}
function renderUsers(){
 const root=ui('usersList');root.replaceChildren();
 if(!admin()){root.textContent='Acceso exclusivo de administración.';return;}
 if(!state.users.length){root.textContent='No hay cuentas registradas.';return;}
 for(const p of state.users){
  const item=document.createElement('div');item.className='user-item';
  const nReserv=state.reservations.filter(r=>r.advisor_id===p.user_id&&r.status==='activa').length;
  const nVend=state.lots.filter(h=>h.status==='vendida'&&h.agent_id===p.user_id).length;
  const self=p.user_id===myId();
  const verified=p.email_verified===true;
  const pending=verified&&p.role==='consulta'&&!self;
  const stateName=verified?(p.active?'Activo':'Pendiente de aprobación'):'Correo sin verificar';
  item.innerHTML=`<div class="user-identity"><strong>${escaped(p.display_name||p.email||'Usuario')}</strong>
    <small>${escaped(p.email||'')} · ${nReserv} reservas · ${nVend} ventas</small>
    <small>WhatsApp: ${escaped(p.whatsapp||'Sin registrar')} · Referido: ${escaped(p.referral_name||'Sin registrar')}</small>
    <span class="user-verification">${escaped(stateName)}</span></div>
    <div class="user-controls">
    <button type="button" class="btn btn-outline user-edit-name">Editar nombre</button>
    ${pending?'<button type="button" class="btn btn-primary user-approve">Activar como vendedor</button>':''}
    <select class="user-role" aria-label="Rol de ${escaped(p.display_name||p.email)}">
      <option value="consulta" ${p.role==='consulta'?'selected':''}>Público</option>
      <option value="asesor" ${p.role==='asesor'?'selected':''}>Vendedor</option>
      <option value="socio" ${p.role==='socio'?'selected':''}>Socio</option>
      <option value="admin" ${p.role==='admin'?'selected':''}>Administrador</option></select>
    <label class="user-active"><input type="checkbox" class="user-enabled" ${p.active?'checked':''}/> Activo</label>
    <button type="button" class="btn btn-outline user-save">Guardar permisos</button></div>`;
  if(self){for(const css of ['.user-role','.user-enabled','.user-save'])item.querySelector(css).disabled=true;}
  if(!verified){item.querySelector('.user-role').disabled=true;item.querySelector('.user-enabled').disabled=true;item.querySelector('.user-save').disabled=true;}
  const approve=item.querySelector('.user-approve');
  if(approve)approve.onclick=()=>activateSeller(p.user_id,approve);
  item.querySelector('.user-save').onclick=()=>saveUserRole(p.user_id,item);
  item.querySelector('.user-edit-name').onclick=()=>openProfileName(p);
  root.append(item);
 }
 renderPartnerAdmin();
}
let profileNameTarget=null;
function openProfileName(profile){
 if(!admin())return notify('Solo administración puede editar usuarios',true);
 profileNameTarget=profile.user_id;
 const dialog=ui('profileNameDialog'),input=ui('profileNameInput');
 ui('profileNameEmail').textContent=profile.email||'';
 input.value=profile.display_name||'';
 ui('profileNameError').classList.add('hidden');
 ui('profileNameSave').disabled=false;ui('profileNameCancel').disabled=false;
 dialog.showModal();input.focus();input.select();
}
async function saveProfileName(event){
 event.preventDefault();
 if(!admin()||!profileNameTarget)return notify('No tienes permisos para editar usuarios',true);
 const target=profileNameTarget,name=ui('profileNameInput').value.trim().replace(/\s+/g,' ');
 const error=ui('profileNameError'),save=ui('profileNameSave'),cancel=ui('profileNameCancel');
 error.classList.add('hidden');
 if(name.length<2||name.length>100){error.textContent='Ingresa nombres y apellidos entre 2 y 100 caracteres.';error.classList.remove('hidden');return}
 save.disabled=true;cancel.disabled=true;
 try{
   await verifyToken();
   await remoteRequest('/rest/v1/rpc/allegranza_set_profile_name',{
     method:'POST',body:JSON.stringify({p_user_id:target,p_display_name:name})
   });
   const user=state.users.find(p=>p.user_id===target);
   if(user)user.display_name=name;
   if(state.profile?.user_id===target)state.profile.display_name=name;
   ui('profileNameDialog').close();
   refresh();
   notify('Nombres y apellidos actualizados');
 }catch(err){error.textContent=err.message;error.classList.remove('hidden')}
 finally{save.disabled=false;cancel.disabled=false}
}
async function activateSeller(userId,button){
 if(!admin())return notify('Solo administración puede activar vendedores',true);
 button.disabled=true;
 try{
   await verifyToken();
   await remoteRequest('/rest/v1/rpc/allegranza_set_profile_role',{
     method:'POST',body:JSON.stringify({p_user_id:userId,p_role:'asesor',p_active:true})
   });
   notify('Vendedor activado correctamente');
   await loadRemote();
 }catch(err){notify(err.message,true);button.disabled=false;}
}
function renderAudit(){const root=ui('auditContent');root.replaceChildren();if(!admin()){root.innerHTML='<div class="empty-detail">Solo los perfiles administradores pueden consultar el historial de operaciones.</div>';return}if(!state.audit.length){root.innerHTML='<div class="empty-detail">No hay movimientos registrados todavía.</div>';return}for(const e of state.audit){const div=document.createElement('div');div.className='audit-event';const b=document.createElement('div');b.className='audit-bullet';const c=document.createElement('div');const strong=document.createElement('strong');strong.textContent=`${e.house_id||'Lista comercial'} · ${e.event}`;const p=document.createElement('p');p.textContent=`${new Date(e.created_at).toLocaleString('es-CO')} · ${e.old_status??'—'} → ${e.new_status??'—'} · ${e.note??''}`;c.append(strong,p);div.append(b,c);root.append(div)}}
function renderCommercialAlert(){const el=ui('commercialAlert');if(!el)return;const sold=state.lots.filter(h=>!h.delivered&&h.status==='vendida').length;const threshold=[17,33,48,63,78,94].filter(n=>n<=sold).pop();const eligible=state.lots.filter(eligibleForInventory).length;const target=63+([17,33,48].filter(n=>n<=sold).reduce((sum,n)=>sum+({17:15,33:16,48:18}[n]),0));const enabled=state.lots.filter(h=>!h.delivered&&h.enabled).length;const visible=admin()&&!!threshold&&eligible>0&&enabled<Math.min(112,target);el.classList.toggle('hidden',!visible);if(visible)ui('commercialAlertText').textContent='Cupo comercial completado ('+threshold+' ventas). Precios actualizados; revisa la recomendación de ampliación.';}
function refresh(){renderInventoryPicker();renderCommercialAlert();renderKPIs();refreshMap();renderDetail();if(state.view==='listas')renderCohorts();if(state.view==='catalogo')renderCatalog();if(state.view==='mis')renderMine();if(state.view==='usuarios')renderUsers();if(state.view==='reservas')renderReservations();if(state.view==='actividad')renderAudit();if(state.view==='socios')renderPartnerPortal();}

function storeSession(s){state.session=s;if(s)localStorage.setItem(keyName,JSON.stringify(s));else localStorage.removeItem(keyName)}
function remoteRequest(path, options={}){return AllegranzaAuth.request(path,options,state.session?.access_token)}
async function recoverSession(){
 const fragment=new URLSearchParams(window.location.hash.replace(/^#/,''));
 if(fragment.has('error')){
   const reason=fragment.get('error_description')||fragment.get('error')||'No se pudo confirmar la cuenta.';
   window.history.replaceState(null,'',window.location.pathname+window.location.search);
   notify(reason,true);
   return false;
 }
 const fromInvite=fragment.get('type')==='invite';
 if(fragment.has('access_token')&&fragment.has('refresh_token')){
   storeSession({
     access_token:fragment.get('access_token'), refresh_token:fragment.get('refresh_token'),
     token_type:fragment.get('token_type')||'bearer',
     expires_in:Number(fragment.get('expires_in')||3600),
     expires_at:Math.floor(Date.now()/1000)+Number(fragment.get('expires_in')||3600)
   });
   window.history.replaceState(null,'',window.location.pathname+window.location.search);
 }
 let old=null;try{old=JSON.parse(localStorage.getItem(keyName)||'null')}catch{}
 if(!old?.access_token)return false;
 storeSession(old);
 try{
   // loadRemote verifies/renews the token and resolves the profile exactly once.
   await loadRemote();
   if(fromInvite){ui('passwordModal').classList.remove('hidden');notify('Invitación aceptada. Crea tu contraseña para acceder en adelante.');}
   return true;
 }catch(e){
   storeSession(null);
   Object.assign(state,{profile:null,lots:[],prices:[],additionalPrice:null,users:[],reservations:[],audit:[],pendingSales:[],holdComments:{},partnerData:null,partnerAdmin:null,remote:false,publicLoaded:false,real:false,selected:null});
   if(state.socket){try{state.socket.close()}catch{}state.socket=null;}
   notify('No fue posible iniciar la sesión: '+e.message,true);
   setSessionUI();
   return false;
 }
}
async function refreshToken(){if(!state.session?.refresh_token)throw Error('No hay credencial de renovación');const x=await remoteRequest('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:state.session.refresh_token})});storeSession({...state.session,...x,expires_at:Math.floor(Date.now()/1000)+x.expires_in})}
async function verifyToken(){if(state.session?.expires_at && Date.now()/1000>state.session.expires_at-90)await refreshToken();}
async function loadPublic(){
 const publicRows=await remoteRequest('/rest/v1/rpc/allegranza_public_snapshot',{
   method:'POST',body:'{}'
 });
 if(!Array.isArray(publicRows))throw Error('El servicio público no devolvió una lista de viviendas');
 const map=new Map(publicRows.map(x=>[x.id,x]));
 const initial=await ensureMapGeometry();
 state.lots=initial.filter(x=>map.get(x.id)?.status==='disponible').map(x=>fixLot({...x,...map.get(x.id),status:'disponible',enabled:true,delivered:false}));if(!(publicIsometric()?initial:state.lots).some(h=>h.id===state.selected))state.selected=null;
 state.prices=[];state.additionalPrice=null;state.users=[];state.reservations=[];
 if(state.socket){try{state.socket.close()}catch{}state.socket=null;}
 state.publicLoaded=true;state.remote=false;state.real=false;
 state.lastSync=new Date();
 setSessionUI();refresh();
}
async function loadRemote(){
 if(!state.session){await loadPublic();return;}
 await verifyToken();
 const user=await remoteRequest('/auth/v1/user');
 const profiles=await remoteRequest('/rest/v1/allegranza_profiles?select=user_id,role,active,display_name,email,email_verified&user_id=eq.'+encodeURIComponent(user.id));
 state.profile=profiles?.[0]||{user_id:user.id,role:'consulta',active:false,email_verified:!!user.email_confirmed_at};
 if(!state.profile.active||!['admin','asesor','socio'].includes(state.profile.role)){
   state.audit=[];await loadPublic();return;
 }
 let houses, prices=[],settings=[],users=[],reservations=[],pendingSales=[],holdComments={},partnerAdmin=null,audit=[];
 const reservePath='/rest/v1/allegranza_reservations?select=id,house_id,advisor_id,status,locked_price_cop,note,close_note,created_at,closed_at,created_by,closed_by&order=created_at.desc&limit=2000';
 if(admin()){
   [houses,prices,settings,users,reservations,pendingSales,holdComments,partnerAdmin,audit]=await Promise.all([
     remoteRequest('/rest/v1/allegranza_houses?select=id,block,unit_no,stage,area_m2,list_no,additional,delivered,plan_marked,enabled,status,agent_id,status_set_by,status_changed_at,agreed_price_cop,reserved_at,sold_at,updated_at,hold_until,hold_owner,hold_price&order=id.asc'),
     remoteRequest('/rest/v1/allegranza_prices?select=list_no,area_m2,price_cop&order=list_no.asc'),
     remoteRequest('/rest/v1/allegranza_settings?select=key,value_numeric'),
     remoteRequest('/rest/v1/allegranza_profiles?select=user_id,role,active,email,display_name,email_verified,created_at,whatsapp,referral_name&order=created_at.asc'),
     remoteRequest(reservePath),
     remoteRequest('/rest/v1/rpc/allegranza_pending_sales',{method:'POST',body:'{}'}),
     remoteRequest('/rest/v1/rpc/allegranza_hold_comments',{method:'POST',body:'{}'}).catch(()=>({})),
     remoteRequest('/rest/v1/rpc/allegranza_partner_admin',{method:'POST',body:'{}'}).catch(()=>null),
     remoteRequest('/rest/v1/allegranza_audit?select=id,house_id,actor,event,old_status,new_status,note,created_at&order=id.desc&limit=100').catch(()=>[])
   ]);
 }else if(partner()){
   state.partnerData=await remoteRequest('/rest/v1/rpc/allegranza_partner_dashboard',{method:'POST',body:JSON.stringify({p_from:ui('partnerFrom').value||null,p_to:ui('partnerTo').value||null})});
   houses=state.partnerData.houses;prices=state.partnerData.prices||[];users=[state.profile];
 }else{
   [houses,reservations]=await Promise.all([
     remoteRequest('/rest/v1/rpc/allegranza_advisor_snapshot',{method:'POST',body:'{}'}),
     Promise.resolve([])
   ]);
   users=[state.profile];
 }
 if(!Array.isArray(houses)||!Array.isArray(reservations))throw Error('Datos comerciales inválidos');
 const geometry=await ensureMapGeometry();const positions=new Map(geometry.map(l=>[l.id,l]));
 state.lots=houses.map(h=>fixLot({...positions.get(h.id),...h,x:positions.get(h.id)?.x,y:positions.get(h.id)?.y}));if(advisor())state.lots=state.lots.filter(h=>derivedStatus(h)==='disponible');if(!state.lots.some(h=>h.id===state.selected))state.selected=null;
 if(state.lots.some(h=>!Number.isFinite(h.x)||!Number.isFinite(h.y)))throw Error('El inventario contiene viviendas sin coordenadas');
 state.reservations=reservations;
 state.pendingSales=pendingSales;state.prices=prices;state.users=users;
 state.holdComments=holdComments;state.partnerAdmin=partnerAdmin;state.audit=audit;
 state.additionalPrice=admin()?Number(settings.find(x=>x.key==='additional_price_cop')?.value_numeric??0)||null:null;
 state.remote=true;state.publicLoaded=false;state.lastSync=new Date();
 setSessionUI();if(partner()&&!state.partnerOpened){state.partnerOpened=true;setView('socios');}refresh();
 if(state.view==='actividad')renderAudit();
 initRealtime();
}
function setSessionUI(){
 const logged=Boolean(state.session),publicMode=publicViewer();
 document.body.classList.toggle('public-mode',publicMode);
 document.body.classList.toggle('available-only',limitedInventory());
 if(limitedInventory())hideCommercialSummary();
 syncMapPresentation();
 if(limitedInventory()){ui('tableStatus').value='';if(state.view==='mis')setView('plano');}
 // The inventory route retains the existing role and session behavior.
 const wasSignedIn=document.body.classList.contains('session-active');
 document.body.classList.toggle('session-active',logged);
 if(logged!==wasSignedIn)window.scrollTo({top:0,behavior:'instant'});
 syncListFilter();
 // Avoid retaining list-based filters when changing from admin to seller/public.
 if(!admin())ui('filterList').value='';
 ui('authButton').classList.toggle('hidden',logged);
 ui('logoutButton').classList.toggle('hidden',!logged);
 ui('headerAuthButton').classList.toggle('hidden',logged);
 ui('headerLogoutButton').classList.toggle('hidden',!logged);
 ui('rolePill').textContent=publicMode?(logged?'Cuenta pública · pendiente de aprobación':'Acceso público'):'Rol: '+(admin()?(window.AllegranzaSite.superadmin?'Superadministrador':'Administrador'):partner()?'Socio':'Vendedor');
 ui('connectionLabel').textContent=publicMode?(state.publicLoaded?'Estados públicos actualizados':'Consultando estados públicos'):(state.remote?'Datos comerciales sincronizados':'Conectando');
 ui('demoBanner').classList.toggle('hidden',!publicMode);
 syncMapPresentation();
 const live=ui('livePill');live.classList.toggle('is-live',state.real||state.publicLoaded);
 live.querySelector('span:last-child').textContent=publicMode?(state.publicLoaded?'Estados actualizados':'Estado no disponible'):(state.real?'Actualización en vivo':'Conectado · sincronización');
 ui('syncText').textContent=state.lastSync?'Última actualización '+state.lastSync.toLocaleTimeString('es-CO'):'Consultando datos';
 document.querySelector('[data-view="catalogo"]').classList.toggle('hidden',publicMode);
 document.querySelector('[data-view="socios"]').classList.toggle('hidden',!partner());
 if(!partner()&&state.view==='socios')setView('plano');
 document.querySelector('[data-view="listas"]').classList.toggle('hidden',!admin());
 document.querySelector('[data-view="mis"]').classList.toggle('hidden',!admin());
 document.querySelector('[data-view="usuarios"]').classList.toggle('hidden',!admin());
 document.querySelector('[data-view="reservas"]').classList.toggle('hidden',!admin());
 document.querySelector('[data-view="actividad"]').classList.toggle('hidden',!admin());
 if(publicMode && state.view!=='plano')setView('plano');
 else if((state.view==='usuarios'||state.view==='actividad'||state.view==='listas'||state.view==='reservas')&&!admin())setView('plano');
}
function logout(){hideCommercialSummary();state.partnerData=null;state.partnerAdmin=null;state.partnerOpened=false;ui('partnerFrom').value='';ui('partnerTo').value='';const pr=ui('partnerContent');if(pr)pr.replaceChildren();state.mobileDetailsOpen=false;ui('planoView').classList.remove('details-expanded');state.quickDismissedId=null;ui('quickHouseCard').classList.add('hidden');ui('quickPrice').textContent='';if(state.socket){state.socket.close();state.socket=null}storeSession(null);state.profile=null;state.remote=false;state.real=false;state.publicLoaded=false;state.audit=[];state.users=[];state.reservations=[];state.prices=[];state.additionalPrice=null;state.lots=[];state.selected=null;clearInterval(state.publicTimer);clearInterval(state.syncTimer);document.documentElement.classList.add('session-opening');location.replace('./');}
function openAction(target,act){
 if(!editable())return notify('Necesitas permiso para esta operación',true);
 if(target.startsWith('segment:')&&!admin())return;
 const isReservation=target.startsWith('res:');
 const res=isReservation?state.reservations.find(r=>String(r.id)===target.slice(4)):null;
 if(isReservation&&(!res||res.status!=='activa'))return notify('Reserva no encontrada o cerrada',true);
 const houseId=isReservation?res.house_id:target;
 const house=state.lots.find(h=>h.id===houseId);
 if(!house&&!houseId.startsWith('segment:'))return notify('Casa no encontrada',true);
 if(act==='reservada'&&house&&(reservationCount(house)>=1||myActiveReservation(house)))return notify('No puedes añadir otra reserva a esta casa',true);
 state.pendingAction={houseId,act,reservationId:res?.id??null};
 ui('actionError').classList.add('hidden');
 ui('actionNote').value='';
 const isSale=act==='vendida'||act==='sell-reservation';
 ui('salePriceLabel').classList.toggle('hidden',!isSale);
 if(isSale&&house)ui('salePriceInput').value=Math.round(res?.locked_price_cop??housePrice(house)??0);
 ui('salePriceInput').readOnly=true;
 const assign=admin()&&(act==='reservada'||act==='reassign-reservation');
 ui('reservationAdvisorLabel').classList.toggle('hidden',!assign);
 if(assign){
  const select=ui('reservationAdvisorSelect');
  select.replaceChildren();
  const empty=document.createElement('option');empty.value='';empty.textContent='Seleccionar vendedor activo';select.appendChild(empty);
  for(const p of activeSellers()){
   const option=document.createElement('option');
   option.value=p.user_id;option.textContent=p.display_name||p.email||p.user_id;
   select.appendChild(option);
  }
  if(act==='reassign-reservation'&&res)select.value=res.advisor_id;
 }
 const heading=houseId.startsWith('segment:')?'grupo de viviendas':'casa '+houseId;
 ui('actionTitle').textContent=({
  vendida:'Confirmar venta directa',
  reservada:'Añadir reserva',
  'release-reservation':'Liberar reserva #'+res?.id,
  'reassign-reservation':'Reasignar reserva #'+res?.id,
  'sell-reservation':'Confirmar venta con reserva #'+res?.id,
  'reverse-sale':'Devolver venta',
  bloqueada:'Bloquear vivienda',
  'unblock-house':'Desbloquear vivienda',
  toggle:house?.enabled?'Deshabilitar vivienda':'Habilitar vivienda',
  'open-cohort':'Habilitar siguiente grupo','close-cohort':'Cerrar grupo'
 })[act]||'Modificar estado';
 ui('actionDescription').textContent=heading+' · '+(
  act==='reverse-sale'?'La casa volverá a estar disponible al precio comercial vigente. Escribe el motivo de la devolución; se conservará el historial de la venta.':
  act==='reservada'?'La reserva ocupa un cupo comercial y asigna un único vendedor responsable.':
  act==='sell-reservation'?'La reserva seleccionada se convierte en venta y las demás reservas de esta casa se cierran.':
  'Confirma la operación. Quedará registrada en el historial.'
 );
 ui('actionModal').classList.remove('hidden');
}
async function performAction(){
 if(!state.pendingAction||!state.session)return;
 ui('actionConfirm').disabled=true;ui('actionError').classList.add('hidden');
 const {act,houseId,reservationId}=state.pendingAction;
 const note=ui('actionNote').value.trim();
 try{
  await verifyToken();
  let body={},rpc='';
  if(act==='reservada'){
   rpc='allegranza_create_reservation';
   const id=admin()?ui('reservationAdvisorSelect').value:null;
   if(admin()&&!id)throw Error('Selecciona un vendedor responsable');
   body={p_house_id:houseId,p_advisor_id:id||null,p_note:note};
  }else if(act==='release-reservation'){
   rpc='allegranza_release_reservation';
   body={p_reservation_id:Number(reservationId),p_note:note};
  }else if(act==='reassign-reservation'){
   if(!admin())throw Error('Solo administración puede reasignar reservas');
   const agent=ui('reservationAdvisorSelect').value;
   if(!agent)throw Error('Selecciona el nuevo vendedor');
   rpc='allegranza_reassign_reservation';
   body={p_reservation_id:Number(reservationId),p_advisor_id:agent,p_note:note};
  }else if(act==='sell-reservation'){
   rpc='allegranza_sell_reservation';
   const price=Number(ui('salePriceInput').value);
   if(!(price>0))throw Error('Escribe un precio de venta válido');
   body={p_reservation_id:Number(reservationId),p_sale_price:price,p_note:note};
  }else if(act==='unblock-house'){
   if(!admin())throw Error('Solo administración');
   rpc='allegranza_unblock_house';body={p_house_id:houseId,p_note:note};
  }else if(act==='reverse-sale'){
   if(!admin())throw Error('Solo administración puede devolver ventas');
   if(!note)throw Error('Escribe el motivo de la devolución');
   rpc='allegranza_reverse_sale';body={p_house_id:houseId,p_note:note};
  }else if(act==='toggle'){
   const h=state.lots.find(x=>x.id===houseId);
   rpc='allegranza_set_enabled';body={p_house_id:houseId,p_enabled:!h.enabled,p_note:note};
  }else if(act==='open-cohort'||act==='close-cohort'){
   const [_,area,list]=houseId.split(':');
   rpc='allegranza_set_cohort_enabled';
   body={p_area_m2:Number(area),p_list_no:Number(list),p_enabled:act==='open-cohort',p_note:note};
  }else{
   rpc='allegranza_change_status';
   body={p_house_id:houseId,p_new_status:act,
     p_sale_price:act==='vendida'?Number(ui('salePriceInput').value):null,p_note:note};
   if(act==='vendida'&&!(body.p_sale_price>0))throw Error('El precio debe ser mayor que cero');
  }
  await remoteRequest('/rest/v1/rpc/'+rpc,{method:'POST',body:JSON.stringify(body)});
  ui('actionModal').classList.add('hidden');
  notify('Operación registrada correctamente');
  state.pendingAction=null;
  await loadRemote();
 }catch(err){
  ui('actionError').textContent=err.message;
  ui('actionError').classList.remove('hidden');
  notify('La operación no fue guardada',true);
 }finally{ui('actionConfirm').disabled=false}
}

async function inviteAdvisor(e){
 e.preventDefault();
 if(!admin())return notify('Acción exclusiva de administración',true);
 const name=ui('inviteName').value.trim(),email=ui('inviteEmail').value.trim().toLowerCase();
 const submit=ui('inviteSubmit'),message=ui('inviteMessage');
 message.classList.add('hidden');submit.disabled=true;submit.textContent='Enviando invitación...';
 try {
   await verifyToken();
   const resp=await fetch(API+'/functions/v1/allegranza-invite-asesor',{
     method:'POST',headers:{'Content-Type':'application/json',apikey:PUBLIC_KEY,Authorization:'Bearer '+state.session.access_token},
     body:JSON.stringify({email,display_name:name})
   });
   const payload=await resp.json().catch(()=>({}));
   if(!resp.ok)throw Error(payload.error||payload.message||'No fue posible enviar la invitación');
   ui('inviteForm').reset();
   notify('Invitación enviada al correo '+email);
   message.textContent='Invitación enviada. Tras verificar el correo, selecciona Vendedor o Socio y guarda los permisos de la cuenta.';
   message.classList.remove('hidden');message.classList.add('success');
   await loadRemote();
 }catch(err){
   message.textContent=err.message;
   message.classList.remove('hidden');message.classList.remove('success');
 }finally{submit.disabled=false;submit.textContent='Enviar invitación'}
}
async function saveUserRole(id,item){
 if(!admin())return notify('No tienes permisos',true);
 const role=item.querySelector('.user-role').value;
 const active=item.querySelector('.user-enabled').checked;
 const save=item.querySelector('.user-save');save.disabled=true;
 try{
   await verifyToken();
   await remoteRequest('/rest/v1/rpc/allegranza_set_profile_role',{
     method:'POST',body:JSON.stringify({p_user_id:id,p_role:role,p_active:active})
   });
   notify('Permisos actualizados');
   await loadRemote();
 }catch(err){notify(err.message,true);save.disabled=false}
}
async function assignAdvisorToHouse(id,agentId){
 if(!admin())return notify('No tienes permisos',true);
 if(!agentId)return notify('Selecciona un asesor activo',true);
 try{
   await verifyToken();
   await remoteRequest('/rest/v1/rpc/allegranza_assign_agent',{
     method:'POST',body:JSON.stringify({p_house_id:id,p_agent_id:agentId,p_note:'Asignación desde ficha comercial'})
   });
   notify('Asesor responsable actualizado');
   await loadRemote();
 }catch(err){notify(err.message,true)}
}
async function saveInvitedPassword(e){
 e.preventDefault();
 const pw=ui('newPassword').value;
 if(pw.length<8){ui('passwordError').textContent='Usa al menos 8 caracteres';ui('passwordError').classList.remove('hidden');return}
 const btn=ui('passwordSubmit');btn.disabled=true;
 try{
   await verifyToken();
   await remoteRequest('/auth/v1/user',{method:'PUT',body:JSON.stringify({password:pw})});
   ui('passwordModal').classList.add('hidden');
   ui('passwordForm').reset();
   ui('passwordError').classList.add('hidden');
   notify('Contraseña configurada. Tu perfil de asesor está listo.');
 }catch(err){ui('passwordError').textContent=err.message;ui('passwordError').classList.remove('hidden')}
 finally{btn.disabled=false}
}

let pendingRefresh=null;
function initRealtime(){
 if(!state.remote||!state.session)return;
 if(state.socket){try{state.socket.close()}catch{}state.socket=null;}
 // The seller reads a masked RPC rather than base tables. Polling keeps that mask intact;
 // an unrestricted base-table realtime subscription would bypass the UI's field selection.
 if(!admin()){
   state.real=false;setSessionUI();
   if(!state.syncTimer)state.syncTimer=setInterval(async()=>{
     if(state.remote&&state.session)try{await loadRemote()}catch(e){console.warn('Sincronización:',e.message)}
   },15000);
   return;
 }const url=API.replace(/^https:/,'wss:')+'/realtime/v1/websocket?apikey='+encodeURIComponent(PUBLIC_KEY)+'&vsn=1.0.0';let socket;try{socket=new WebSocket(url)}catch{state.real=false;setSessionUI();return}state.socket=socket;const ref=String(++state.channelId);const topic='realtime:public:allegranza_houses';let heartbeat;
 socket.onopen=()=>{socket.send(JSON.stringify({topic,event:'phx_join',payload:{config:{broadcast:{self:false},postgres_changes:[{event:'*',schema:'public',table:'allegranza_houses'}]},access_token:state.session.access_token},ref,join_ref:ref}));heartbeat=setInterval(()=>{if(socket.readyState===1)socket.send(JSON.stringify({topic:'phoenix',event:'heartbeat',payload:{},ref:String(++state.channelId)}))},25000)};
 socket.onmessage=(event)=>{try{const msg=JSON.parse(event.data);if(msg.event==='phx_reply'&&msg.topic===topic&&msg.payload?.status==='ok'){state.real=true;setSessionUI()}if(msg.event==='postgres_changes'){clearTimeout(pendingRefresh);pendingRefresh=setTimeout(()=>loadRemote().catch(e=>notify(e.message,true)),500)}}catch{}};
 socket.onerror=()=>{state.real=false;setSessionUI()};socket.onclose=()=>{clearInterval(heartbeat);state.real=false;setSessionUI()};
 if(!state.syncTimer)state.syncTimer=setInterval(async()=>{if(state.remote&&state.session){try{await loadRemote()}catch(e){console.warn('Sincronización:',e.message)}}},30000);
}
window.addEventListener('online',()=>{if(state.session)loadRemote().catch(()=>{})});
// A restored back/forward-cache page must not resurrect a signed-out dashboard.
window.addEventListener('pageshow',event=>{
 if(!event.persisted||!state.session)return;
 let current=null;try{current=JSON.parse(localStorage.getItem(keyName)||'null')}catch{}
 if(!current?.access_token){hideCommercialSummary();document.documentElement.classList.add('session-opening');location.replace('./inventario.html');}
});
window.addEventListener('storage',event=>{if(event.key===keyName&&!event.newValue&&state.session)logout()});
window.addEventListener('DOMContentLoaded',init);
function askHoldComment(h){return new Promise(resolve=>{const dialog=ui('holdCommentModal'),form=ui('holdCommentForm'),input=ui('holdCommentInput'),cancel=ui('holdCommentCancel');ui('holdCommentTitle').textContent='Separar casa '+h.id;input.value='';input.required=advisor();dialog.classList.remove('hidden');input.focus();const finish=value=>{dialog.classList.add('hidden');form.onsubmit=null;cancel.onclick=null;dialog.onclick=null;document.removeEventListener('keydown',key);resolve(value);};const key=e=>{if(e.key==='Escape'){e.preventDefault();finish(null);}};document.addEventListener('keydown',key);cancel.onclick=()=>finish(null);dialog.onclick=e=>{if(e.target===dialog)finish(null);};form.onsubmit=e=>{e.preventDefault();const v=input.value.trim();if(advisor()&&!v){input.setCustomValidity('Escribe un comentario');input.reportValidity();return;}finish(v);};input.oninput=()=>input.setCustomValidity('');input.setCustomValidity('');});}

