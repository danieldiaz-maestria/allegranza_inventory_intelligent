// Conceptual cutaways. Local coordinates face the driveway (+Z).
import * as T from './three-174.js';

const ivory=0xf6f1e6, plaster=0xe2dace, oak=0xb07b50, walnut=0x754932,
      frame=0x333637, glass=0x52717a, linen=0xfffbf1, sage=0x778776, brass=0xeab36a;

function pieces(corner,level){
  const parts=[];
  const box=(x,y,z,w,h,d,color,round=false)=>parts.push({x:corner?-x:x,y,z,w,h,d,color,round});
  const plant=(x,z,y=0,r=.29)=>{
    box(x,y+.18,z,.38,.36,.38,0x916247);
    for(let i=0;i<5;i++)box(x+Math.sin(i*1.26)*r*.52,y+.43+r*.4,z+Math.cos(i*1.26)*r*.52,r*.65,r*(i%2?1.3:.93),r*.65,i%2?0x577449:0x879651,true);
  };
  const partition=(x,z,w,d)=>box(x,.59,z,w,1.18,d,ivory);
  function windowPane(x,z,w,y,h){
    box(x,y,z,w,h,.09,frame);
    for(let i of [-1,1]){
      box(x+i*w*.244,y,z+.055,w*.46,h-.12,.035,glass);
      box(x+i*w*.244,y,z-.055,w*.46,h-.12,.035,glass);
    }
  }
  const shell=level===0;
  const front=level===2?3.35:1.35;
  const back=level===2?-5.85:-5.95;
  const width=corner?6.35:6;
  if(level!==2){
    box(0,-.18,0,width,.35,12,0xb6ad98);
    for(let i=0;i<6;i++)box(-2.5+i,.01,3.65,.985,.035,4.65,i===1?0x74894b:0xd8cfbd);
    for(let i=0;i<8;i++)plant(-1.32+i*.34,1.83,0,.22);
    if(corner)for(let i=0;i<6;i++)plant(3,2.15+i*.65,0,.22);
  }
  if(shell){
    box(0,1.51,-2.2,width,3,7.1,plaster);
    box(0,4.45,-1.15,width,2.92,9,ivory);
    box(0,3,2.36,width,.23,2.15,frame);
    box(0,5.99,-1.15,width+.08,.12,9.12,frame);
    for(let i=0;i<12;i++)box((i-5.5)*(width-.28)/12,6.07,-1.15,(width-.28)/12-.015,.08,8.79,0xbdb9b0);
    for(const sign of [-1,1])box(sign*(width/2-.05),6.12,-1.15,.12,.18,9.04,ivory);
    for(const x of [-2.94,2.94])box(x,1.53,2.3,.14,3.06,2.18,plaster);
    for(let i=0;i<44;i++)box(-2.91+i*.134,1.45,1.4,.125,2.84,.13,i%3?oak:walnut);
    box(-2.22,1.28,1.5,1.04,2.56,.08,walnut);
    box(-1.85,1.21,1.58,.035,.68,.055,brass);
    windowPane(-.05,1.54,2.53,1.49,2.42);
    for(let i=0;i<16;i++)box(-2.96+i*.083,4.5,3.42,.073,2.98,.15,i%3?oak:walnut);
    windowPane(-1,3.39,.64,4.55,2.27);
    windowPane(1.27,3.4,2.55,4.55,2.27);
    for(const x of [-.9,1.35]){
      box(x,3.22,3.63,x<0?1.3:2.85,.12,.62,plaster);
      box(x,3.98,3.9,x<0?1.3:2.85,.04,.04,frame);
      for(const sign of [-1,1])box(x+sign*(x<0?.6:1.37),3.62,3.9,.035,.73,.035,frame);
    }
    for(const y of [1.5,4.5])for(const x of [-1.45,1.45])windowPane(x,-5.68,2.22,y,2.05);
    if(corner){
      for(const z of [-4,-.5,2]){
        box(width/2,4.57,z,.07,1.98,1.65,frame);
        for(const offset of [-.38,.38])box(width/2+.04,4.57,z+offset,.035,1.87,.72,glass);
      }
      for(let i=0;i<8;i++)box(width/2,1.52,-5+i*.16,.07,2.91,.14,oak);
    }
    for(const x of [-2.8,2.8])box(x,5.2,3.56,.09,.35,.08,brass);
    return parts;
  }
  // Oak floorboards, low cut walls and the open stairwell.
  for(let i=0;i<24;i++){
    const x=(i-11.5)*width/24;
    const end=level===2&&x>1.92?-2.65:front;
    box(x,-.07,(end+back)/2,width/24-.006,.14,end-back,[0xcda981,0xd4b68e,0xdcbf99][i%3]);
    if(end!==front)box(x,-.07,2.25,width/24-.006,.14,2.2,oak);
  }
  for(const sign of [-1,1])partition(sign*(width/2-.06),(front+back)/2,.12,front-back);
  partition(0,back,width,.12);
  partition(.62,front,width-1.27,.12);
  windowPane(.58,front,2.35,.65,.95);
  for(let i=0;i<14;i++)box(2.4,(level===1?.079:.069)*(i+1),.92-i*.25,.98,.1,.254,i%2?oak:walnut);
  partition(1.82,-1.25,.1,2.75);
  if(level===1){
    partition(0,-4.5,.12,2.92);
    partition(-1.5,-3.02,2.95,.11);
    box(-1.52,.04,-4.5,2.82,.08,2.72,0x9a8979);
    for(let i=0;i<6;i++)plant(-2.65+i*.45,-5.48,.09,.28);
    windowPane(-1.46,-3.01,2.83,.6,1.1);
    for(let i=0;i<4;i++)box(.51+i*.65,.43,-5.46,.635,.86,.72,i%2?walnut:oak);
    box(2.54,.43,-4.18,.7,.86,2.1,oak);
    box(1.52,.91,-5.47,2.74,.1,.82,linen);
    box(2.54,.91,-4.13,.8,.1,2.1,linen);
    box(.96,.98,-5.43,.89,.035,.54,frame);
    box(2.54,.97,-4.16,.47,.05,.7,glass);
    box(-1.43,.035,-.91,2.6,.055,3.08,0xdbceaf);
    box(-2.44,.32,-1,.86,.5,2.7,sage);
    box(-2.78,.6,-1,.21,.77,2.74,sage);
    for(let i=-1;i<=1;i++){
      box(-2.36,.58,-1+i*.87,.69,.16,.84,0xa8b4a3);
      box(-2.6,.77,-1+i*.87,.22,.52,.66,linen);
    }
    box(-1.23,.25,-1,.83,.41,1.22,walnut);
    box(-1.23,.49,-1,.91,.08,1.3,ivory);
    plant(-1.23,-1,.53,.12);
    box(.75,.75,-1,1,.11,2.12,oak);
    for(const side of [-1,1])for(const z of [-1.65,-1,-.35]){
      const x=.75+side*.68;
      box(x,.29,z,.42,.55,.47,plaster);
      box(x+side*.2,.63,z,.075,.53,.47,walnut);
    }
    plant(-2.5,.82);
  }else{
    function bed(x,z,w){
      box(x,.2,z,w,.36,2.04,walnut);
      box(x,.47,z,w,.28,2.03,linen);
      box(x,.63,z+.32,w+.05,.11,1.4,sage);
      box(x,.7,z+.75,w+.08,.07,.36,0xd4ae84);
      box(x,.62,z-1.06,w+.12,1.19,.12,oak);
      for(const i of [-1,1])box(x+w*.23*i,.67,z-.67,w*.43,.15,.43,linen);
    }
    partition(-1.48,-1.92,3,.12);partition(.03,-4.33,.12,2.98);
    partition(-1.46,.76,3,.12);partition(.02,-1.24,.12,1.36);
    partition(2.17,1.14,1.62,.12);partition(-1.49,1.96,.12,2.4);
    bed(-1.65,-4.31,1.47);bed(-1.96,-.62,1.17);bed(.34,2.08,1.56);
    for(const x of [-.84,1.52])box(x,.38,1.36,.49,.75,.58,oak);
    box(1.52,.06,-4.43,2.79,.12,2.68,0x919e8b);
    for(let i=0;i<5;i++)plant(.53+i*.48,-5.35,.1,.25);
    windowPane(1.5,-3.04,2.91,.6,1.1);
    box(-2.23,.04,2.02,1.33,.08,2.44,0xb7baba);
    box(-2.24,.31,2.65,.64,.52,.84,linen);
    box(-2.22,.81,1.23,1.29,.16,.52,linen);
    box(-2.22,.91,1.23,.65,.08,.36,glass);
    box(2.45,.71,2.28,.78,1.42,1.89,oak);
  }
  return parts;
}

export function createHouse(canvas,pins,reduce,visit,onLoss){
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
  canvas.addEventListener('webglcontextlost',onLoss);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,100);
  const sky=new T.HemisphereLight(0xfffcf0,0xc2b299,1.85);
  const sun=new T.DirectionalLight(0xffedd5,2.1);
  sun.position.set(-6,12,7);
  scene.add(sky,sun);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.autoUpdate=false;
  sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,far:40});
  sun.shadow.normalBias=.025;
  const batches=[new T.BoxGeometry(),new T.IcosahedronGeometry(1,1)].map(geometry=>{
    const mesh=new T.InstancedMesh(geometry,new T.MeshStandardMaterial({roughness:.88}),320);
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.frustumCulled=false;
    scene.add(mesh);
    return mesh;
  });
  const obj=new T.Object3D();
  let level=0,corner=false,angle=0,tilt=.3,zoom=1,raf=0,drag,spots=[];
  let goal={angle:0,tilt:.3,zoom:1};
  function schedule(){if(!raf)raf=requestAnimationFrame(draw)}
  function draw(){
    raf=0;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const t=reduce.matches?1:.23;
    angle+=(goal.angle-angle)*t;tilt+=(goal.tilt-tilt)*t;zoom+=(goal.zoom-zoom)*t;
    const aspect=w/h;
    const radius=level===2?5.8:6.9;
    const half=Math.max(radius,(Math.abs(Math.sin(angle))*(level===2?4.6:6)+Math.abs(Math.cos(angle))*3.25+.7)/aspect)/zoom;
    Object.assign(camera,{left:-half*aspect,right:half*aspect,top:half,bottom:-half});
    const y=level ? .5:2.85,z=level===2?-1.25:0;
    camera.position.set(Math.sin(angle)*Math.cos(tilt)*24,y+Math.sin(tilt)*24,z+Math.cos(angle)*Math.cos(tilt)*24);
    camera.lookAt(0,y,z);camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    for(const {button,point} of spots){
      const p=point.clone().project(camera);
      button.style.left=(1+p.x)*50+'%';button.style.top=(1-p.y)*50+'%';
      button.hidden=Math.abs(p.x)>.9||Math.abs(p.y)>.9;
    }
    if(Math.abs(goal.angle-angle)+Math.abs(goal.tilt-tilt)+Math.abs(goal.zoom-zoom)>.001)schedule();
  }
  function resize(){
    if(!canvas.clientWidth)return;
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);schedule();
  }
  new ResizeObserver(resize).observe(canvas);
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,a:goal.angle}};
  canvas.onpointermove=e=>{if(!drag)return;goal.angle=drag.a+(drag.x-e.clientX)*.011;schedule()};
  canvas.onpointerup=canvas.onpointercancel=()=>drag=null;
  function reset(){
    goal={angle:(corner?-1:1)*(level ? .23:.49),tilt:level?1.09:.34,zoom:1};
    schedule();
  }
  function show(kind,next,names){
    level=next;corner=kind==='esq';
    const all=pieces(corner,level);
    batches.forEach((mesh,i)=>{
      const parts=all.filter(p=>Number(p.round)===i);
      mesh.count=parts.length;
      parts.forEach((p,j)=>{
        obj.position.set(p.x,p.y,p.z);obj.scale.set(p.w,p.h,p.d);obj.updateMatrix();
        mesh.setMatrixAt(j,obj.matrix);mesh.setColorAt(j,new T.Color(p.color));
      });
      mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;
    });
    renderer.shadowMap.needsUpdate=true;
    const anchors=[[[0,4,3.6,0]],[[-1.4,1,-1,1],[1.54,1,-4.25,2],[-1.5,1,-4.3,3],[2.4,1,-.8,4]],[[.3,1,2.1,5],[-2.19,1,2.05,6],[2.42,1,-.92,4]]];
    pins.replaceChildren();
    spots=anchors[level].map(([x,y,z,index])=>{
      const button=document.createElement('button');
      button.type='button';button.textContent='+';
      button.title='Ver '+names[index][0];button.setAttribute('aria-label',button.title);
      button.onclick=()=>visit(index);
      pins.append(button);
      return {button,point:new T.Vector3(corner?-x:x,y,z)};
    });
    reset();resize();
  }
  return {show,reset,turn(n){goal.angle+=n*Math.PI/4;schedule()},
    zoom(f){goal.zoom=Math.min(1.8,Math.max(.8,goal.zoom*f));schedule()},
    tilt(){goal.tilt=goal.tilt>1.25?(level?1.09:.34):1.53;schedule()}};
}
