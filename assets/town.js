// Conceptual volumes, in plan pixels. No commercial state is loaded here.
import * as T from './three-174.js';
export function createTown(canvas,lots,choose,reduce,onLoss){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  canvas.addEventListener('webglcontextlost',onLoss);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,1,6000);
  scene.add(new T.HemisphereLight(0xfff9ef,0xc6d5ca,1.65));
  const sun=new T.DirectionalLight(0xffebc7,2.1);
  sun.position.set(-400,600,400);scene.add(sun);
  const box=new T.BoxGeometry(),leaf=new T.IcosahedronGeometry(1,0);
  const objects=[],parts=[],centers=new Map();
  function add(x,y,z,w,h,d,color,lot,geometry=box){
    parts.push({x,y,z,w,h,d,color,lot,geometry});
  }
  add(1060,-9,445,1530,16,304,0x425f47);
  add(1060,0,445,1516,3,288,0x89a374);
  add(1115,2,395,1350,1,27,0x777a76);
  add(1100,2,354,1310,2,60,0xd9d2bd);
  for(const h of lots){
    const {x,y:z,block}=h;
    const row=block==='A',side=row?1:h.unit_no<=5?1:-1;
    const group=centers.get(block)||[];
    group.push(h);centers.set(block,group);
    // Local facade coordinates allow mirrored rows on opposite sides of a street.
    const piece=(u,v,f,a,b,c,color)=>add(x+(row?u:f*side),v,z+(row?f:u),row?a:c,b,row?c:a,color,h);
    piece(0,2,0,29,2,58,0xd8d2bd);
    piece(0,12,0,25,18,38,0xf6ead5);
    piece(-6,12,19,9,16,2,0xaa754d);
    piece(5,14,19,10,10,2,0x29454b);
    piece(0,21,1,26,2,42,0xfff8ef);
    piece(0,30,1,25,16,39,0xe7d6bd);
    piece(0,31,21,21,10,1,0x345051);
    piece(-4,31,22,2,14,2,0xae794c);
    piece(0,39,1,26,2,41,0xfff7e9);
    piece(0,40.2,1,23,1,38,0x998b7a);
    piece(-6,41,-8,8,2,9,0xbfb9a7);
  }
  for(const [key,list] of centers){
    if(key==='A')continue;
    const x=Math.max(...list.map(a=>a.x))+44;
    add(x,2,488,24,1,176,0x777a76);
    for(let i=0;i<5;i++)add(x,3,425+i*30,1,1,10,0xffefc4);
  }
  add(404,2,444,150,3,263,0xded3b8);
  add(404,5,360,93,4,53,0x43b5c3);
  add(402,18,442,85,30,65,0xe3d4bc);
  add(402,34,442,93,3,72,0xfaf0dc);
  add(405,5,525,109,4,60,0x437e96);
  for(let i=0;i<93;i++){
    const x=320+i*16;
    for(const z of [311,579]){
      const size=7+4*Math.sin(i*4+z);
      add(x,12,z,size,14,size,i%3?0x51764c:0x75934b,null,leaf);
    }
  }
  const dummy=new T.Object3D();
  for(const geometry of [box,leaf]){
    const batch=parts.filter(p=>p.geometry===geometry);
    const mesh=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({roughness:.93}),batch.length);
    batch.forEach((p,i)=>{
      dummy.position.set(p.x,p.y,p.z);dummy.scale.set(p.w,p.h,p.d);dummy.updateMatrix();
      mesh.setMatrixAt(i,dummy.matrix);mesh.setColorAt(i,new T.Color(p.color));
    });
    mesh.userData.parts=batch;objects.push(mesh);scene.add(mesh);
  }
  const tags=document.getElementById('tags');
  const labels=[];
  for(const [key,list] of centers){
    const button=document.createElement('button');
    button.textContent=key;button.setAttribute('aria-label','Manzana '+key);
    button.onclick=()=>{
      const select=document.getElementById('blockSelect');
      select.value=key;select.dispatchEvent(new Event('change'));
    };
    tags.append(button);
    labels.push({button,key,point:new T.Vector3(list.reduce((t,h)=>t+h.x,0)/list.length,48,Math.min(...list.map(h=>h.y)))});
  }
  let state={x:1060,z:445,angle:0,width:1630},goal={...state},raf=0,active='',last=0;
  function draw(now){
    const blend=1-Math.exp(-Math.min(80,now-last)/125);
    last=now;
    raf=0;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    let moving=false;
    for(const key in state){
      const diff=goal[key]-state[key];
      if(reduce.matches||Math.abs(diff)<(key==="angle" ? .0003 : .15))state[key]=goal[key];
      else{state[key]+=diff*blend;moving=true}
    }
    const {x,z,angle,width}=state;
    const span=width/2,vertical=span*h/w;
    Object.assign(camera,{left:-span,right:span,top:vertical,bottom:-vertical});
    camera.position.set(x+Math.sin(angle)*1800,1950,z+Math.cos(angle)*1800);
    camera.lookAt(x,12,z);camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    const occupied=[];
    for(const {button,key,point} of labels){
      const anchor=point.clone();
      if(!active && w/h<1.2 && Math.abs(Math.cos(angle))<.1){
        anchor.z=key==='A'?268:624;
        anchor.y=16;
      }
      const pos=anchor.project(camera),u=(pos.x+1)*w/2,v=(1-pos.y)*h/2;
      button.hidden=u<15||u>w-15||v<32||v>h||occupied.some(([a,b])=>Math.abs(u-a)<33&&Math.abs(v-b)<32);
      if(!button.hidden){
        button.style.left=u+'px';button.style.top=v+'px';occupied.push([u,v]);
      }
      button.setAttribute('aria-pressed',String(key===active));
    }
    if(moving)schedule();
  }
  function schedule(){if(!raf)raf=requestAnimationFrame(draw)}
  function resize(){
    if(!canvas.clientWidth)return;
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);schedule();
  }
  new ResizeObserver(resize).observe(canvas);
  let drag;
  canvas.onpointerdown=e=>{
    canvas.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,angle:goal.angle};
  };
  canvas.onpointercancel=()=>drag=null;
  canvas.onpointermove=e=>{
    if(!drag)return;
    const delta=e.clientX-drag.x;
    if(Math.abs(delta)>4){goal.angle=drag.angle-delta*.008;schedule()}
  };
  canvas.onpointerup=e=>{
    if(!drag)return;
    const click=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6;
    drag=null;
    if(!click)return;
    const r=canvas.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera);
    const hit=ray.intersectObjects(objects,false)[0];
    if(hit)choose(hit.object.userData.parts[hit.instanceId].lot);
  };
  return {
    focus(h,key){
      active=key;
      const list=centers.get(key);
      const ratio=canvas.clientWidth/canvas.clientHeight;
      goal.x=h?.x??(list?list.reduce((t,l)=>t+l.x,0)/list.length:1060);
      goal.z=h?.y??(list?list.reduce((t,l)=>t+l.y,0)/list.length:445);
      goal.width=h?Math.max(150,115*ratio):!key?Math.max(1630,320*ratio):key==='A'?1330:Math.max(210,208*ratio);
      goal.angle=h?(key==='A'?0:h.unit_no<=5?1.32:-1.32):.12;
      if(!key || key==='A'){
        if(ratio<1.2){
          goal.angle=Math.PI/2;
          goal.width=Math.max(420,(key?1000:1230)*ratio);
        }else{
          goal.angle=Math.min(.14,.42/ratio);
          goal.width=Math.max(goal.width,420*ratio);
        }
      }
      for(const mesh of objects){
        mesh.userData.parts.forEach((p,i)=>{
          if(p.lot)mesh.setColorAt(i,new T.Color(h===p.lot && p.color!==0x345051 && p.color!==0x29454b ?0xf1ab52:p.color));
        });
        mesh.instanceColor.needsUpdate=true;
      }
      resize();
    },
    zoom(factor){goal.width=Math.min(1950,Math.max(100,goal.width/factor));schedule()},
    turn(sign){goal.angle+=sign*Math.PI/4;schedule()}
  };
}
