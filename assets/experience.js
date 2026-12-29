'use strict';
(async () => {
if(!await window.AllegranzaSite.ready)return;
const $ = id => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const asset = (name, ext='webp') => './assets/experience/'+name+'.'+ext;
const pressed = (el, value) => el.setAttribute('aria-pressed',String(value));
const flight = $('flightVideo');
let target=0,scheduled=false,started=false,backup=false,watchdog,grid,objectURL;
const frame=document.createElement('canvas');
frame.id='flightFrame';
frame.setAttribute('aria-hidden','true');
frame.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none';
flight.after(frame);
const ctx=frame.getContext('2d');
const stage=$('descubrir');
const manualOnly=reduce.matches||navigator.connection?.saveData;
if(manualOnly)stage.classList.add('still');
function still(){
  stage.classList.add('still');
  frame.hidden=true;
}
function paint(source,x,y,w,h){
  if(frame.width!==w||frame.height!==h){frame.width=w;frame.height=h}
  ctx.drawImage(source,x,y,w,h,0,0,w,h);
  frame.classList.add('visible');
  frame.dataset.position=String(target);
}
function paintGrid(){
  if(!grid?.naturalWidth)return;
  const i=Math.round(target*19),w=grid.naturalWidth/5,h=grid.naturalHeight/4;
  paint(grid,(i%5)*w,Math.floor(i/5)*h,w,h);
}
function fallback(){
  if(backup)return;
  backup=true;
  clearTimeout(watchdog);
  flight.onerror=null;
  flight.removeAttribute('src');
  flight.load();
  if(objectURL)URL.revokeObjectURL(objectURL);
  grid=new Image();
  grid.onload=paintGrid;
  grid.onerror=still;
  grid.src=asset('flight-grid');
}
function seek(){
  if(backup){paintGrid();return}
  if(!Number.isFinite(flight.duration)||flight.seeking)return;
  const time=target*Math.max(0,flight.duration-.06);
  // Show intermediate decoded frames even when the gesture outruns decoding.
  if(flight.readyState>=2 && frame.dataset.time!==String(flight.currentTime)){
    paint(flight,0,0,flight.videoWidth,flight.videoHeight);
    frame.dataset.time=String(flight.currentTime);
    frame.dataset.position=String(flight.currentTime/(flight.duration-.06));
    clearTimeout(watchdog);watchdog=null;
  }
  if(Math.abs(time-flight.currentTime)>.016){
    if(!watchdog)watchdog=setTimeout(fallback,4000);
    flight.currentTime=time;
    return;
  }
  if(flight.readyState<2)return;
  clearTimeout(watchdog);watchdog=null;
  frame.dataset.position=String(target);
}
async function startFlight(){
  started=true;

  if(!flight.canPlayType('video/mp4'))return fallback();
  watchdog=setTimeout(fallback,20000);
  try{
    // Local blob allows backward seeking even when the host ignores byte ranges.
    const response=await fetch(asset(matchMedia('(max-aspect-ratio: 3/4)').matches?'flight-portrait':'flight-wide','mp4'));
    if(!response.ok)throw Error();
    const data=await response.blob();
    if(backup)return;
    objectURL=URL.createObjectURL(data);
    flight.preload='auto';
    clearTimeout(watchdog);
    watchdog=setTimeout(fallback,8000);
    flight.src=objectURL;
    flight.load();
  }catch{fallback()}
}
flight.addEventListener('loadeddata',seek);
flight.addEventListener('seeked',seek);
flight.onerror=fallback;
const distance=()=>Math.max(0,stage.offsetHeight-document.querySelector('.flight-stage').offsetHeight);
function scrollFrame(){
  scheduled=false;
  $('nav').classList.toggle('solid',scrollY>45);
  const span=distance();
  if(manualOnly || !span)return;
  target=Math.max(0,Math.min(1,scrollY/span));
  stage.classList.toggle('travelling',target>.22);
  if(!started && target<1)startFlight();
  if(started && scrollY<=stage.offsetHeight)seek();
}
function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(scrollFrame)}}
window.addEventListener('scroll',schedule,{passive:true});
window.addEventListener('resize',schedule);

scrollFrame();

const rooms=[
 ['Fachada','facade-day','facade-evening',1,'Exterior','Conoce la arquitectura de las viviendas Allegranza.'],
 ['Sala y comedor','living-day','living-evening',1,'Primer piso','Un espacio abierto hacia el patio para reunirse en familia.','living'],
 ['Cocina','kitchen',null,1,'Primer piso','La cocina se integra al área social de la vivienda.'],
 ['Patio','patio-day','patio-evening',1,'Primer piso','Un rincón al aire libre en el corazón de la casa.'],
 ['Escaleras','stairs-day','stairs-evening',1,'Circulación','La conexión entre los dos pisos.'],
 ['Habitación','bedroom-day','bedroom-evening',2,'Segundo piso','Luz natural y un espacio para descansar.','bedroom'],
 ['Baño','bath',null,2,'Segundo piso','Una mirada a los acabados interiores.']
];
const spaces=[
 ['Piscina','pool','Bienestar','La terraza y el agua al caer la tarde.'],
 ['Vista aérea','water','Piscina','Explora la piscina desde arriba.'],
 ['Club social','clubhouse','Encuentros','Un punto de encuentro junto a las zonas verdes.'],
 ['Salón social','social','Encuentros','Observa cómo cambia la luz al atardecer.'],
 ['Gimnasio','gym','Actividad física','Entrena con vista a los jardines.'],
 ['Parque infantil','playground','Familia','Un espacio al aire libre para jugar.'],
 ['Cancha y pista','park','Deporte','Recorre la pista y la cancha junto a la zona verde.']
];
let type='med', floor=1, room=0, space=0, evening=true, selected=null;
const plans={
 med1:[[66,14,2],[28,22,3],[32,41,1],[86,49,4]],
 esq1:[[29,14,2],[69,22,3],[68,41,1],[14,49,4]],
 med2:[[69,68,5],[17,69,6],[80,43,4]],
 esq2:[[33,71,5],[72,70,6],[35,46,4]]
};
function selectThumb(id,index){
  const rail=$(id);
  [...rail.children].forEach((b,i)=>pressed(b,i===index));
  const b=rail.children[index];
  rail.scrollLeft+=b.getBoundingClientRect().left-rail.getBoundingClientRect().left-(rail.clientWidth-b.offsetWidth)/2;
}
function thumbnails(id,items,choose){
  items.forEach(([name,image],i)=>{
    const b=document.createElement('button'), img=new Image(), label=document.createElement('span');
    img.alt='';img.loading='lazy';img.src=asset(image);label.textContent=name;
    b.className='thumb';b.append(img,label);b.onclick=()=>choose(i);$(id).append(b);
  });
}
function motion(prefix){
  const video=$(prefix+'Video'), button=$(prefix+'Motion');
  function label(on){
    button.textContent=prefix==='room'?(on?'Ⅱ':'▶'):(on?'Ⅱ Pausar':'▶ Ver en movimiento');
    button.setAttribute('aria-label',on?'Pausar video':'Ver en movimiento');
    pressed(button,on);
  }
  video.onplaying=()=>{video.classList.add('ready');label(true)};
  video.onpause=()=>label(false);
  video.onerror=()=>{video.hidden=true;button.textContent='Video no disponible';button.disabled=true};
  button.onclick=async()=>{
    if(!video.paused){video.pause();return}
    if(!video.hasAttribute('src'))video.src=asset(button.dataset.clip,'mp4');
    video.hidden=false;
    try{await video.play()}catch(error){if(error.name!=='AbortError')video.hidden=true}
  };
  if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{if(!entry.isIntersecting)video.pause()}).observe(video.parentElement);
  return clip=>{
    video.pause();video.hidden=true;video.classList.remove('ready');
    if(video.hasAttribute('src')){video.removeAttribute('src');video.load()}
    button.hidden=!clip;button.disabled=false;button.dataset.clip=clip||'';label(false);
  };
}
const roomClip=motion('room'), spaceClip=motion('amenity');
function changeImage(id,name,description){
  const img=$(id), src=asset(name);
  img.alt=description;
  if(img.getAttribute('src')===src)return;
  img.onload=()=>{if(!reduce.matches)img.animate([{opacity:.5,transform:'scale(1.04)'},{opacity:1,transform:'scale(1)'}],{duration:650,easing:'ease-out'})};
  img.src=src;
}
function renderFloor(){
  const kind=type==='med'?'Medianera':'Esquinera';
  $('roomContext').textContent=(selected?'Casa '+selected.id+' · ':'')+kind;
  $('planHeading').textContent=selected?'Casa '+selected.id:'Planta de la vivienda';
  document.querySelectorAll('[data-type]').forEach(b=>pressed(b,b.dataset.type===type));
  document.querySelectorAll('[data-floor]').forEach(b=>pressed(b,+b.dataset.floor===floor));
  $('floorImage').src=asset(type+'-'+floor);
  $('floorImage').alt=kind+' · piso '+floor;
  $('floorPins').replaceChildren();
  for(const [x,y,index] of plans[type+floor]){
    const b=document.createElement('button');
    b.className='floor-pin'+(room===index?' active':'');b.textContent='+';
    b.title=rooms[index][0];b.setAttribute('aria-label','Ver '+b.title);
    b.style.setProperty('--x',x+'%');b.style.setProperty('--y',y+'%');
    b.onclick=()=>{showRoom(index,true);if(innerWidth<=680)$('roomShell').scrollIntoView({block:'center'})};
    $('floorPins').append(b);
  }
}
function showRoom(index,keepFloor=false){
  room=(index+rooms.length)%rooms.length;
  const [name,day,dusk,level,category,desc,clip]=rooms[room];
  if(!keepFloor)floor=level;
  roomClip(clip);
  changeImage('roomImage',evening&&dusk?dusk:day,name);
  $('roomTitle').textContent=name;$('roomDescription').textContent=desc;$('roomCategory').textContent=category;
  $('lightControls').hidden=!dusk;pressed($('day'),!evening);pressed($('dusk'),evening);
  selectThumb('rooms',room);renderFloor();
}
function showSpace(i){
  space=i;
  const [name,image,category,desc]=spaces[space];
  spaceClip(image);changeImage('amenityImage',image,name);
  $('amenityTitle').textContent=name;$('amenityCategory').textContent=category;$('amenityDescription').textContent=desc;
  selectThumb('amenities',space);
}
thumbnails('rooms',rooms,showRoom);thumbnails('amenities',spaces,showSpace);
$('roomNext').onclick=()=>showRoom(room+1);$('roomPrev').onclick=()=>showRoom(room-1);
$('day').onclick=()=>{evening=false;showRoom(room,true)};
$('dusk').onclick=()=>{evening=true;showRoom(room,true)};
document.querySelectorAll('[data-floor]').forEach(b=>b.onclick=()=>showRoom(+b.dataset.floor===2?5:1));
document.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>{
  if(type!==b.dataset.type){clearSelection();type=b.dataset.type;showRoom(room,true)}
});
showRoom(0);showSpace(0);

const viewport=$('mapViewport'),canvas=$('mapCanvas'),block=$('blockSelect'),lot=$('lotSelect');

// Consume only the part of a vertical gesture that fits inside the plan.
// Forward the remainder immediately, including a swipe that crosses an edge.
function panVertical(delta){
  const before=viewport.scrollTop;
  const limit=Math.max(0,viewport.scrollHeight-viewport.clientHeight);
  const next=Math.min(limit,Math.max(0,before+delta));
  viewport.scrollTop=next;
  const rest=delta-(next-before);
  if(rest)window.scrollBy({top:rest,behavior:'instant'});
}
viewport.addEventListener('wheel',event=>{
  if(!event.cancelable || event.ctrlKey || event.shiftKey || Math.abs(event.deltaX)>=Math.abs(event.deltaY))return;
  const unit=event.deltaMode===1?16:event.deltaMode===2?viewport.clientHeight:1;
  event.preventDefault();
  panVertical(event.deltaY*unit);
},{passive:false});
let gesture=null;
viewport.addEventListener('touchstart',event=>{
  const point=event.touches[0];
  gesture=event.touches.length===1?{x:point.clientX,y:point.clientY,axis:null}:null;
},{passive:true});
viewport.addEventListener('touchmove',event=>{
  if(!gesture || event.touches.length!==1 || !event.cancelable)return;
  const point=event.touches[0];
  const dx=gesture.x-point.clientX,dy=gesture.y-point.clientY;
  if(!gesture.axis){
    if(Math.max(Math.abs(dx),Math.abs(dy))<4)return;
    gesture.axis=Math.abs(dy)>Math.abs(dx)?'y':'x';
  }
  if(gesture.axis==='x')return;
  event.preventDefault();
  gesture.y=point.clientY;
  panVertical(dy);
},{passive:false});
for(const name of ['touchend','touchcancel'])viewport.addEventListener(name,()=>{gesture=null},{passive:true});

let lots=[],zoom=1,model,loading,show3D=false;
const view=$('modelView');
function flat(message=''){
  show3D=false;
  view.hidden=true;
  viewport.hidden=false;
  pressed($('modelMode'),false);pressed($('flatMode'),true);
  $('modelStatus').textContent=message;
  $('mapHelp').textContent='Desplaza para explorar · toca una vivienda';
  scale(zoom,selected||{x:1024,y:437});
}
async function openModel(){
  show3D=true;
  $('modelStatus').textContent='Preparando maqueta…';
  if(!lots.length)return;
  try{
    loading ||= import('./town.js');
    const module=await loading;
    if(!show3D)return;
    view.hidden=false;
    model ||= module.createTown($('town'),lots,choose,reduce,()=>flat('Vista 3D interrumpida'));
    viewport.hidden=true;
    pressed($('modelMode'),true);pressed($('flatMode'),false);
    $('modelStatus').textContent='Representación conceptual';
    $('mapHelp').textContent='Arrastra para girar · toca una vivienda';
    model.focus(selected,block.value);
  }catch(error){
    loading=null;
    flat('3D no disponible en este dispositivo. Explora el plano.');
  }
}
$('modelMode').onclick=openModel;
$('flatMode').onclick=()=>flat();
document.querySelector('[data-model]').onclick=openModel;
document.querySelector('.scroll-next').onclick=()=>flat();
$('leftTurn').onclick=()=>model?.turn(-1);
$('rightTurn').onclick=()=>model?.turn(1);
const markers=new Map();
function center(x,y){
  viewport.scrollTo({left:x/2048*canvas.offsetWidth-viewport.clientWidth/2,top:y/875*canvas.offsetHeight-viewport.clientHeight/2,behavior:reduce.matches?'instant':'smooth'});
}
function scale(value,focus){
  const x=(viewport.scrollLeft+viewport.clientWidth/2)/canvas.offsetWidth*2048;
  const y=(viewport.scrollTop+viewport.clientHeight/2)/canvas.offsetHeight*875;
  zoom=Math.min(4,Math.max(1,value));canvas.style.width='';
  const width=canvas.offsetWidth;canvas.style.width=Math.round(width*zoom)+'px';
  center(focus?.x??x,focus?.y??y);
}
$('zoomIn').onclick=()=>show3D?model?.zoom(1.4):scale(zoom*1.4,selected);$('zoomOut').onclick=()=>show3D?model?.zoom(1/1.4):scale(zoom/1.4,selected);
function clearSelection(){
  if(selected)markers.get(selected.id)?.classList.remove('selected');
  selected=null;if(show3D)model?.focus(null,block.value);lot.value='';$('visitLot').disabled=true;$('lotTitle').textContent='Selecciona una casa';
  $('lotDesc').textContent='Explora cualquiera de las viviendas del conjunto.';
  $('lotKicker').textContent='Tu vivienda';
  const url=new URL(location.href);url.searchParams.delete('casa');history.replaceState(null,'',url);
  renderFloor();
}
function options(){
  const list=lots.filter(h=>!block.value||h.block===block.value);
  lot.replaceChildren(new Option('Selecciona',''));
  for(const h of list)lot.add(new Option(h.id,h.id));
  $('mapStatus').textContent=list.length+' viviendas';
  return list;
}
function choose(h,focus=true){
  if(!h)return;
  markers.get(selected?.id)?.classList.remove('selected');selected=h;
  markers.get(h.id).classList.add('selected');
  block.value=h.block;options();lot.value=h.id;
  type=Number(h.area_m2)===108?'esq':'med';
  $('lotKicker').textContent='Manzana '+h.block+' · Etapa '+h.stage;
  $('lotTitle').textContent='Casa '+h.id;
  $('lotDesc').textContent=(type==='esq'?'Esquinera':'Medianera')+' · '+Number(h.area_m2).toLocaleString('es-CO')+' m²';
  $('visitLot').disabled=false;
  if(show3D)model?.focus(h,h.block);
  else if(focus)scale(Math.max(zoom,1.65),h);
  const url=new URL(location.href);url.searchParams.set('casa',h.id);history.replaceState(null,'',url);
  showRoom(0);
}
block.onchange=()=>{
  clearSelection();const list=options();
  if(show3D)model?.focus(null,block.value);
  else if(block.value)scale(1.5,list[Math.floor(list.length/2)]);else scale(1,{x:1024,y:437});
};
lot.onchange=()=>lot.value?choose(lots.find(h=>h.id===lot.value)):clearSelection();
$('resetMap').onclick=()=>{block.value='';block.onchange()};
$('visitLot').onclick=()=>{showRoom(0);location.hash='habitar';$('habitar').scrollIntoView()};
window.addEventListener('resize',()=>{canvas.style.width='';if(zoom>1)canvas.style.width=canvas.offsetWidth*zoom+'px'});
fetch('./assets/implantacion-lots.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{
  lots=data;
  for(const name of new Set(lots.map(h=>h.block)))block.add(new Option(name,name));
  for(const h of lots){
    const button=document.createElement('button'),label=document.createElement('span');
    label.textContent=h.id;button.append(label);button.className='lot-marker';
    button.setAttribute('aria-label','Casa '+h.id);button.tabIndex=-1;
    button.style.setProperty('--x',h.x/2048*100+'%');button.style.setProperty('--y',h.y/875*100+'%');
    button.style.setProperty('--w',h.block==='A'?'1.32%':'2.6%');button.style.setProperty('--h','3.25%');
    button.onclick=()=>choose(h);markers.set(h.id,button);$('mapMarkers').append(button);
  }
  options();
  const requested=new URLSearchParams(location.search).get('casa');
  if(requested)choose(lots.find(h=>h.id===requested));
  else viewport.scrollLeft=Math.max(0,(canvas.offsetWidth-viewport.clientWidth)/2);
  if(show3D)openModel();
}).catch(()=>{flat();$('mapStatus').textContent='No se pudo cargar el plano. Recarga la página.'});
})();
