import * as T from 'three';
import {GLTFLoader} from './lib/GLTFLoader.js';
import {OrbitControls} from './lib/OrbitControls.js';

// El modelo 3D de cada casa se cambia en casas.json: "tipo" 1 es el de la medianera y 2 el de la esquinera.
// El nombre de la tipología sale del área del inventario, igual que en la página actual.
const tipologia=c=>c.area===108?'Esquinera':'Medianera';
const $=id=>document.getElementById(id);
const quieto=matchMedia('(prefers-reduced-motion: reduce)');
const movil=matchMedia('(pointer: coarse)').matches;
self.createImageBitmap=undefined; // las texturas se cargan como <img>

const lienzo=$('lienzo');
const R=new T.WebGLRenderer({canvas:lienzo,antialias:true,powerPreference:'high-performance'});
R.setPixelRatio(Math.min(devicePixelRatio,movil?1.5:2));
R.toneMapping=T.ACESFilmicToneMapping;
R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.shadowMap.autoUpdate=false;
const S=new T.Scene(),cam=new T.PerspectiveCamera(45,1,.05,1600);
S.fog=new T.Fog(0xffffff,260,760);
const cielo=new T.HemisphereLight(),sol=new T.DirectionalLight(),lampara=new T.PointLight(0xffd9a0,0,14,1.4);
sol.castShadow=true;sol.shadow.mapSize.setScalar(movil?1024:2048);sol.shadow.normalBias=.04;
S.add(cielo,sol,sol.target,lampara);
const orb=new OrbitControls(cam,lienzo);
orb.enableDamping=true;orb.dampingFactor=.07;orb.maxPolarAngle=1.45;orb.screenSpacePanning=false;

let casas=[],porId=new Map(),elegida=null,modo='conjunto',tardeOn=false,detalle=null,vuelo=null,pedir=true;
const lotes=[],cajaTotal=new T.Box3(),lod={},listos={};
const v=(...a)=>new T.Vector3(...a);
const mundo=(c,x,y,z)=>v(x,y,z).applyMatrix4(c.M);

// ---------- carga ----------
const pesos={'./assets/recorrido/m/conjunto.glb':14301548,'./assets/recorrido/m/lod1.glb':280436,'./assets/recorrido/m/lod2.glb':332096},bajado={};
function avance(url,n){
  bajado[url]=n;let t=0,b=0;for(const k in pesos){t+=pesos[k];b+=Math.min(bajado[k]||0,pesos[k])}
  $('avance').style.width=100*b/t+'%';$('cargaTexto').textContent=`Cargando el conjunto: ${(b/1e6).toFixed(1)} de ${(t/1e6).toFixed(1)} MB`;
}
async function bytes(url,cb){
  const r=await fetch(url);if(!r.ok)throw Error(url+' '+r.status);
  if(!r.body)return r.arrayBuffer();
  const lector=r.body.getReader(),p=[];let n=0;
  for(;;){const{done,value}=await lector.read();if(done)break;p.push(value);n+=value.length;cb?.(n)}
  const u=new Uint8Array(n);let o=0;for(const x of p){u.set(x,o);o+=x.length}return u.buffer;
}
async function modelo(url,cb){
  const g=await new GLTFLoader().parseAsync(await bytes(url,cb),'./');
  g.scene.traverse(o=>{if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;const m=o.material;
    if(m.map)m.map.anisotropy=4;
    if(m.transparent){m.depthWrite=false;o.castShadow=false}
    if(m.alphaMap||m.alphaTest)m.alphaTest=.4;
  });
  return g.scene;
}
const prado=new T.MeshStandardMaterial({roughness:1});
const barrio=new T.Group();S.add(barrio);
function sembrar(){
  // Casas repetidas. Las que están en espejo van en un grupo aparte para que la luz sea correcta.
  const espejo=new T.Matrix4().makeScale(-1,1,1);
  for(const tipo of [1,2])for(const esp of [false,true]){
    const lista=casas.filter(c=>c.tipo===tipo&&(c.M.determinant()<0)===esp);if(!lista.length)continue;
    const g=new T.Group();if(esp)g.scale.x=-1;barrio.add(g);
    lod[tipo].updateMatrixWorld(true);
    lod[tipo].traverse(o=>{if(!o.isMesh)return;
      const im=new T.InstancedMesh(o.geometry,o.material,lista.length);
      lista.forEach((c,i)=>{const m=new T.Matrix4().multiplyMatrices(c.M,o.matrixWorld);if(esp)m.premultiply(espejo);im.setMatrixAt(i,m);(c.copias||=[]).push([im,i,m])});
      im.castShadow=!o.material.transparent;im.receiveShadow=true;im.frustumCulled=false;g.add(im);
    });
  }
  // Volumen invisible para tocar cada casa.
  const caja=new T.BoxGeometry(6,6.4,10),mat=new T.MeshBasicMaterial({visible:false});
  for(const c of casas){
    const m=new T.Mesh(caja,mat);m.matrixAutoUpdate=false;m.matrix.multiplyMatrices(c.M,new T.Matrix4().makeTranslation(3,3.2,-8));
    m.matrixWorld.copy(m.matrix);m.matrixWorldAutoUpdate=false;m.userData.casa=c;S.add(m);lotes.push(m);cajaTotal.expandByPoint(m.position.setFromMatrixPosition(m.matrix));
  }
}
const marco=new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(6.1,6.3,10)),new T.LineBasicMaterial({color:0xf0c878}));
marco.matrixAutoUpdate=false;marco.visible=false;S.add(marco);

// ---------- luz ----------
function luz(){
  const t=tardeOn,c=new T.Color(t?0xe6c4a8:0xc6dcea);
  S.background=c;S.fog.color=c;
  cielo.color.set(t?0xf3dcd0:0xeaf4ff);cielo.groundColor.set(t?0x857468:0xa8a08c);cielo.intensity=t?1.45:1.9;
  sol.color.set(t?0xffbd85:0xfff1da);sol.intensity=t?2.6:3;
  R.toneMappingExposure=t?.95:.92;
  $('dia').setAttribute('aria-pressed',!t);$('tarde').setAttribute('aria-pressed',t);
  prado.color.set(t?0x6d7a5c:0x6f8258);
  sombras();
}
function sombras(){
  const cerca=modo!=='conjunto'&&elegida,c=cerca?mundo(elegida,3,2,-8):cajaTotal.getCenter(v()),r=cerca?14:175;
  const d=tardeOn?v(-.75,.42,.5):v(.35,.85,.55);
  sol.target.position.copy(c);sol.position.copy(c).addScaledVector(d.normalize(),r*2.2);
  Object.assign(sol.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:1,far:r*5});sol.shadow.camera.updateProjectionMatrix();
  sol.shadow.bias=cerca?-.0004:-.0015;
  R.shadowMap.needsUpdate=true;pedir=true;
  lampara.intensity=cerca&&modo==='caminar'?(tardeOn?9:1.5):0;
}
$('dia').onclick=()=>{tardeOn=false;luz()};$('tarde').onclick=()=>{tardeOn=true;luz()};

// ---------- cámara ----------
function volar(pos,mira,seg=2.2,fin,arco=0){
  const a=cam.position.clone(),b=orb.target.clone();
  orb.enabled=false;
  if(quieto.matches)seg=.001;
  vuelo={t:0,seg,paso(k){
    cam.position.lerpVectors(a,pos,k);cam.position.y+=Math.sin(Math.PI*k)*arco;
    orb.target.lerpVectors(b,mira,k);cam.lookAt(orb.target);
  },fin(){orb.enabled=modo!=='caminar';fin?.()}};
}
const estrecho=()=>innerWidth<innerHeight;
function general(seg=2.6){
  const c=cajaTotal.getCenter(v()),e=estrecho();
  volar(c.clone().add(e?v(290,175,215):v(-104,112,166)),c.add(e?v(-10,-8,-8):v(-2,-6,2)),seg);
}
function acomodar(){ // deja libre la zona del panel
  const w=innerWidth,h=innerHeight,ph=$('panel').hidden?0:$('panel').offsetHeight;
  R.setSize(w,h,false);cam.aspect=w/h;cam.fov=modo==='caminar'?(w<h?78:62):w<h&&(modo==='casa'||modo==='fachada')?66:modo==='casa'||modo==='fachada'?56:45;
  if(w<=640)cam.setViewOffset(w,h,0,ph*.42,w,h);else if(modo==='caminar')cam.clearViewOffset();else if(modo==='conjunto'||modo==='casa')cam.setViewOffset(w,h,modo==='casa'?-150*Math.min(1,w/1400):0,0,w,h);else cam.setViewOffset(w,h,0,ph*.4,w,h);
  cam.updateProjectionMatrix();pedir=true;
}
function ver(id){for(const x of ['vConjunto','vCasa','vDentro'])$(x).hidden=x!==id;$('panel').hidden=false;$('panel').classList.toggle('ancho',id==='vDentro');acomodar()}

// ---------- conjunto ----------
function marcar(c){marco.visible=!!c;if(c)marco.matrix.multiplyMatrices(c.M,new T.Matrix4().makeTranslation(3,3.35,-8.1));marco.matrixWorldNeedsUpdate=true}
const vistaFrente=(c,seg,arco)=>volar(estrecho()?mundo(c,3.4,9.6,7.6):mundo(c,4.6,4.9,4.2),mundo(c,3,3.1,-5),seg,null,arco);
function rotular(){
  const p=mundo(elegida,3,7.1,-5).project(cam),e=$('etiqueta');e.hidden=p.z>1;e.textContent='Casa '+elegida.id;
  e.style.transform=`translate(${(p.x+1)*innerWidth/2}px,${(1-p.y)*innerHeight/2}px) translate(-50%,-50%)`;
}
function elegir(c){
  quitarDetalle();elegida=c;modo='casa';marcar(null);
  $('cTitulo').textContent='Casa '+c.id;
  $('cDatos').textContent=`Manzana ${c.manzana}, etapa ${c.etapa}. ${tipologia(c)}, ${c.area.toLocaleString('es-CO')} m².`;
  $('manzana').value=c.manzana;opciones();$('casa').value=c.id;
  ver('vCasa');orb.minDistance=5;orb.maxDistance=60;sombras();
  vistaFrente(c,2.4,14);
}
function alConjunto(){
  modo='conjunto';elegida=null;$('etiqueta').hidden=true;marcar(null);quitarDetalle();ver('vConjunto');$('casa').value='';
  orb.minDistance=25;orb.maxDistance=430;sombras();general();
}
const LUGARES={conjunto:general,
  social(){const c=v(115,-4,-285);volar(c.clone().add(v(30,24,40)),c)},
  porteria(){const c=v(390,3,-90);volar(c.clone().add(v(22,12,28)),c.add(v(-20,-1,-3)))}};
document.querySelectorAll('[data-lugar]').forEach(b=>b.onclick=()=>LUGARES[b.dataset.lugar]());
document.querySelectorAll('.volver').forEach(b=>b.onclick=()=>modo==='casa'||modo==='conjunto'?alConjunto():elegir(elegida));
function opciones(){
  const m=$('manzana').value,s=$('casa');s.replaceChildren(new Option('Selecciona',''));
  for(const c of casas)if(!m||c.manzana===m)s.add(new Option(c.id,c.id));
}
$('manzana').onchange=opciones;$('casa').onchange=()=>{const c=porId.get($('casa').value);if(c)elegir(c)};

// ---------- dentro de la casa ----------
const PUNTOS={
  // nombre, x, piso, z, hacia x, hacia z (metros, dentro de la casa)
  1:[['Entrada',5.3,.3,-6.8,3,-10],['Sala',3.1,.3,-7.1,5.6,-9.4],['Comedor',3.6,.3,-9.7,1.6,-8],['Cocina',2.4,.3,-10.3,.9,-12.8],['Alcoba principal',2.7,3.3,-3.7,.7,-5.6],['Alcoba 2',3.4,3.3,-8,5.6,-9.9],['Alcoba 3',2.4,3.3,-10.5,.7,-12.8],['Pasillo',2.3,3.3,-9.6,2.2,-6.5]],
  2:[['Entrada',5.3,.3,-6.8,3,-10],['Sala',3.1,.3,-7.1,5.6,-9.4],['Comedor',3.6,.3,-9.7,1.6,-8],['Cocina',2.4,.3,-10.3,.9,-12.8],['Alcoba principal',2.8,3.3,-3.6,.9,-5.8],['Alcoba 2',3.4,3.3,-8,5.6,-9.9],['Alcoba 3',2.4,3.3,-10.5,.7,-12.8],['Pasillo',2.3,3.3,-9.6,2.2,-6.5]]};
function mostrarLod(c,si){const cero=new T.Matrix4().makeScale(0,0,0);for(const[im,i,m]of c.copias){im.setMatrixAt(i,si?m:cero);im.instanceMatrix.needsUpdate=true}}
function quitarDetalle(){barrio.visible=true;if(!detalle)return;S.remove(detalle);mostrarLod(detalle.userData.casa,true);detalle=null}
async function entrar(){
  const c=elegida,b=$('entrar');b.disabled=true;
  try{
    listos[c.tipo]||=modelo(`./assets/recorrido/m/casa${c.tipo}.glb`,n=>{b.textContent=`Abriendo la casa, ${(n/1e6).toFixed(1)} MB`}).catch(e=>{listos[c.tipo]=null;throw e});
    const g=await listos[c.tipo];if(elegida!==c)return;
    detalle=new T.Group();detalle.add(g);detalle.matrixAutoUpdate=false;detalle.matrix.copy(c.M);detalle.userData.casa=c;S.add(detalle);detalle.updateMatrixWorld(true);
    mostrarLod(c,false);marcar(null);$('dTitulo').textContent='Casa '+c.id;vista('caminar');
  }catch(e){console.error(e);$('cDatos').textContent='No se pudo abrir la casa. Revisa tu conexión e inténtalo de nuevo.'}
  finally{b.disabled=false;b.textContent='Entrar a la casa'}
}
$('entrar').onclick=entrar;
const parte=n=>detalle?.getObjectByName(n);
function vista(n){
  const c=elegida;modo=n;$('etiqueta').hidden=true;
  barrio.visible=n!=='p1'&&n!=='p2';parte('cub').visible=n==='fachada'||n==='caminar';parte('p2').visible=n!=='p1';
  document.querySelectorAll('[data-vista]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.vista===n));
  $('lugares').hidden=n!=='caminar';
  $('ayuda').textContent=n==='caminar'?(movil?'Arrastra para mirar. Toca el piso para avanzar.':'Arrastra para mirar. Haz clic en el piso o usa las flechas para avanzar.'):'Arrastra para girar y acerca con '+(movil?'dos dedos.':'la rueda.');
  orb.minDistance=4;orb.maxDistance=45;
  ver('vDentro');sombras();
  if(n==='fachada')vistaFrente(c,1.8,0);
  else if(n==='caminar')irA(PUNTOS[c.tipo][0],true);
  else{const y=n==='p1'?.4:3.4;volar(mundo(c,4.2,y+(estrecho()?19:12.5),estrecho()?1:-1.5),mundo(c,3,y,-8.4),1.8)}
}
document.querySelectorAll('[data-vista]').forEach(b=>b.onclick=()=>vista(b.dataset.vista));
let guiño=0,cabeceo=0,suelo=.3;
const ALTO=1.6;
function mirar(){cam.rotation.set(cabeceo,guiño,0,'YXZ');pedir=true}
function irA(p,primera){
  const c=elegida,[,x,y0,z,mx,mz]=p;
  rayo.set(mundo(c,x,y0+1.5,z),v(0,-1,0));const h=rayo.intersectObject(detalle,true)[0]; // altura real del piso
  const y=h?h.point.applyMatrix4(c.inv).y:y0;
  const a=mundo(c,x,y+ALTO,z),m=mundo(c,mx,y+ALTO-.25,mz),d=m.clone().sub(a);
  suelo=y;lampara.position.copy(mundo(c,3,y+1.7,-9));
  const g=Math.atan2(-d.x,-d.z),cb=Math.atan2(d.y,Math.hypot(d.x,d.z)),desde=cam.position.clone(),q0=cam.quaternion.clone(),q1=new T.Quaternion().setFromEuler(new T.Euler(cb,g,0,'YXZ'));
  orb.enabled=false;const corte=!primera&&desde.distanceTo(a)>4.5;
  vuelo={t:0,seg:quieto.matches?.001:primera?2.4:corte?.9:1.3,paso(k){cam.position.lerpVectors(desde,a,k);cam.quaternion.slerpQuaternions(q0,q1,k)},fin(){guiño=g;cabeceo=cb;mirar()}};
  $('lugares').replaceChildren(...PUNTOS[c.tipo].map(q=>{const b=document.createElement('button');b.textContent=q[0];b.setAttribute('aria-pressed',q===p);b.onclick=()=>irA(q);return b}));
}

// ---------- entrada ----------
const rayo=new T.Raycaster(),pt=new T.Vector2();
const apuntar=e=>{pt.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2);cam.updateMatrixWorld();rayo.setFromCamera(pt,cam)};
let abajo=null;
lienzo.addEventListener('pointerdown',e=>{abajo={x:e.clientX,y:e.clientY,g:guiño,c:cabeceo,id:e.pointerId,mov:0};if(modo==='caminar')lienzo.setPointerCapture(e.pointerId)});
lienzo.addEventListener('pointermove',e=>{
  if(abajo&&abajo.id===e.pointerId){
    const dx=e.clientX-abajo.x,dy=e.clientY-abajo.y;abajo.mov=Math.max(abajo.mov,Math.hypot(dx,dy));
    if(modo==='caminar'&&!vuelo&&abajo.mov>4){const k=cam.fov/innerHeight*Math.PI/180*1.25;guiño=abajo.g+dx*k;cabeceo=Math.max(-1.3,Math.min(1.3,abajo.c+dy*k));mirar()}
    return;
  }
  if(e.pointerType==='mouse'&&modo==='conjunto'&&!vuelo){apuntar(e);const h=rayo.intersectObjects(lotes)[0]?.object.userData.casa;marcar(h);lienzo.style.cursor=h?'pointer':'';
    $('etiqueta').hidden=!h;if(h){$('etiqueta').textContent='Casa '+h.id;$('etiqueta').style.transform=`translate(${Math.min(e.clientX+14,innerWidth-110)}px,${e.clientY-38}px)`}pedir=true}
});
lienzo.addEventListener('pointerleave',()=>{$('etiqueta').hidden=true});
lienzo.addEventListener('pointercancel',()=>abajo=null);
lienzo.addEventListener('pointerup',e=>{
  const toque=abajo&&abajo.mov<7;abajo=null;if(!toque||vuelo)return;apuntar(e);
  if(modo==='conjunto'||modo==='casa'){const h=rayo.intersectObjects(lotes)[0];if(h&&h.object.userData.casa!==elegida){$('etiqueta').hidden=true;lienzo.style.cursor='';elegir(h.object.userData.casa)}}
  else if(modo==='caminar'){
    const h=rayo.intersectObject(detalle,true).find(h=>!h.object.material.transparent);if(!h)return;
    const n=h.face.normal.clone().transformDirection(h.object.matrixWorld),local=h.point.clone().applyMatrix4(elegida.inv);
    if(Math.abs(n.y)<.8||Math.abs(local.y-suelo)>.35)return;
    const a=cam.position.clone(),b=h.point.clone();b.y=mundo(elegida,0,suelo+ALTO,0).y;
    const d=b.clone().sub(a);let l=d.length();d.normalize();
    // se detiene antes de cualquier pared, puerta o vidrio
    rayo.set(a.clone().setY(a.y-.5),d);rayo.far=l+.5;const w=rayo.intersectObject(detalle,true)[0];rayo.far=Infinity;
    if(w)l=Math.min(l,w.distance-.5);if(l<.1)return;b.copy(a).addScaledVector(d,l);
    vuelo={t:0,seg:quieto.matches?.001:Math.min(1.6,.35+l*.22),paso(k){cam.position.lerpVectors(a,b,k)},fin(){}};
  }
});
const teclas=new Set();
addEventListener('keydown',e=>{if(modo==='caminar'&&/^(Arrow|Key[WASD])/.test(e.code)&&e.target.tagName!=='SELECT'){teclas.add(e.code);e.preventDefault()}});
addEventListener('keyup',e=>teclas.delete(e.code));addEventListener('blur',()=>teclas.clear());
function andar(dt){
  if(!teclas.size||modo!=='caminar'||vuelo)return;
  const t=(...k)=>k.some(x=>teclas.has(x))?1:0;
  guiño+=(t('ArrowLeft')-t('ArrowRight'))*dt*1.6;
  const f=t('ArrowUp','KeyW')-t('ArrowDown','KeyS'),l=t('KeyD')-t('KeyA');
  if(f||l){const d=v(l,0,-f).normalize().applyAxisAngle(v(0,1,0),guiño);
    rayo.set(cam.position.clone().setY(cam.position.y-.5),d);rayo.far=.45;const choca=rayo.intersectObject(detalle,true).length;rayo.far=Infinity;
    if(!choca)cam.position.addScaledVector(d,dt*2)}
  mirar();
}
orb.addEventListener('change',()=>pedir=true);addEventListener('resize',acomodar);

// ---------- ciclo ----------
let antes=0;
function cuadro(ahora){
  requestAnimationFrame(cuadro);const dt=Math.min(.05,(ahora-antes)/1000);antes=ahora;
  if(vuelo){const f=vuelo;f.t=Math.min(1,f.t+dt/f.seg);const k=f.t<.5?4*f.t**3:1-((-2*f.t+2)**3)/2;f.paso(k);pedir=true;if(f.t===1&&vuelo===f){vuelo=null;f.fin()}}
  else if(modo!=='caminar')orb.update();
  andar(dt);
  if(pedir){pedir=false;R.render(S,cam);if(modo==='casa')rotular()}
}
lienzo.addEventListener('webglcontextlost',e=>{e.preventDefault();$('carga').classList.remove('fuera');$('cargaTexto').textContent='La vista 3D se interrumpió. Recarga la página para continuar.'});
if(await window.AllegranzaSite.ready)try{
  const [datos,conj,l1,l2]=await Promise.all([fetch('./assets/recorrido/casas.json').then(r=>r.json()),...Object.keys(pesos).map(u=>modelo(u,n=>avance(u,n)))]);
  casas=datos;for(const c of casas){c.M=new T.Matrix4().fromArray(c.m);c.inv=c.M.clone().invert();porId.set(c.id,c)}
  lod[1]=l1;lod[2]=l2;S.add(conj);sembrar();
  const piso=new T.Mesh(new T.CircleGeometry(1500,48).rotateX(-Math.PI/2),prado);
  piso.position.copy(cajaTotal.getCenter(v())).setY(-10.6);S.add(piso);
  $('manzana').add(new Option('Todas',''));for(const m of new Set(casas.map(c=>c.manzana)))$('manzana').add(new Option(m,m));
  opciones();const c=cajaTotal.getCenter(v());cam.position.copy(c).add(v(-260,330,380));orb.target.copy(c);
  orb.minDistance=25;orb.maxDistance=430;ver('vConjunto');luz();requestAnimationFrame(cuadro);
  general(4);$('carga').classList.add('fuera');setTimeout(()=>$('carga').hidden=true,900);
  self.recorrido={S,cam,orb,R,casas,porId,elegir,entrar,vista,irA,PUNTOS,get modo(){return modo},get suelo(){return suelo},get quieto(){return !vuelo},get detalle(){return detalle}};
}catch(e){console.error(e);$('cargaTexto').textContent='No se pudo cargar el recorrido. Recarga la página o prueba en otro navegador.'}
