/* Allegranza · vista isométrica conceptual.
   Ubicaciones basadas en la implantación actualizada de 125 viviendas físicas. J05 es exclusivamente visual.
   Los volúmenes son esquemáticos; no representan fachadas, alturas ni calles construidas. */
(function(){
 'use strict';
 const NS='http://www.w3.org/2000/svg';
 // Keep the supplied horizontal layout; rotation is presentation-only. Never mutate inventory geometry.
 function horizontalLayout(lots){
   const first=lots.find(h=>h.id==='A40'),last=lots.find(h=>h.id==='A01');
   const radians=first&&last?Math.atan2(last.y-first.y,last.x-first.x):0;
   const centerX=lots.reduce((sum,h)=>sum+h.x,0)/Math.max(1,lots.length);
   const centerY=lots.reduce((sum,h)=>sum+h.y,0)/Math.max(1,lots.length);
   const cos=Math.cos(radians),sin=Math.sin(radians);
   const projected=lots.map(h=>{
     const dx=h.x-centerX,dy=h.y-centerY;
     return {...h,x:centerX+dx*cos+dy*sin,y:centerY-dx*sin+dy*cos};
   });
   const xs=projected.map(h=>h.x),ys=projected.map(h=>h.y);
   const minX=Math.min(...xs),minY=Math.min(...ys);
   const maxX=Math.max(...xs),maxY=Math.max(...ys);
   const bounds={
     x:minX-55,y:minY-64,
     width:(maxX-minX)+110,
     height:(maxY-minY)+128
   };
   return {lots:projected,bounds};
 }
 const COLOR={
   neutral:{roof:'#a8b3af',roofLight:'#dce3de',left:'#f5f5ed',right:'#cbd2cb',accent:'#53665e'},
   separada:{roof:'#3b82f6',roofLight:'#93c5fd',left:'#e8f3ff',right:'#b9d7f5',accent:'#2259a4'},
   disponible:{roof:'#159980',roofLight:'#54d9b7',left:'#e9f7f0',right:'#bad9cc',accent:'#06735f'},
   reservada:{roof:'#d6a036',roofLight:'#ffce67',left:'#fff1d3',right:'#efd59a',accent:'#9b6a14'},
   vendida:{roof:'#c64d61',roofLight:'#f38c9b',left:'#fae8e5',right:'#ddbbbb',accent:'#ab304b'},
   bloqueada:{roof:'#82637e',roofLight:'#b794af',left:'#eadfe6',right:'#cbbbc9',accent:'#633a61'},
   no_habilitada:{roof:'#8b9fa9',roofLight:'#c6d5d9',left:'#f4f5f1',right:'#d4deda',accent:'#526b77'}
 };
 function el(name,attrs={},text){
   const n=document.createElementNS(NS,name);
   for(const [k,v] of Object.entries(attrs))if(v!==undefined&&v!==null)n.setAttribute(k,String(v));
   if(text!==undefined)n.textContent=String(text);
   return n;
 }
 function p(points){return points.map(x=>x.x.toFixed(1)+','+x.y.toFixed(1)).join(' ')}
 function hull(points){
   if(points.length<3)return points;
   const sorted=[...points].sort((a,b)=>a.x-b.x||a.y-b.y);
   const cross=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);
   const low=[],high=[];
   for(const pt of sorted){while(low.length>=2&&cross(low[low.length-2],low[low.length-1],pt)<=0)low.pop();low.push(pt)}
   for(const pt of [...sorted].reverse()){while(high.length>=2&&cross(high[high.length-2],high[high.length-1],pt)<=0)high.pop();high.push(pt)}
   low.pop();high.pop();return low.concat(high);
 }
 function inflate(points,margin){
   const x=points.reduce((sum,v)=>sum+v.x,0)/points.length;
   const y=points.reduce((sum,v)=>sum+v.y,0)/points.length;
   return points.map(pt=>{
     const d=Math.max(1,Math.hypot(pt.x-x,pt.y-y));
     return{x:pt.x+(pt.x-x)/d*margin,y:pt.y+(pt.y-y)/d*margin};
   });
 }
 function initDefs(svg){
   const defs=el('defs');
   const background=el('linearGradient',{id:'isoGround',x1:'0%',y1:'0%',x2:'80%',y2:'100%'});
   background.append(el('stop',{offset:'0%','stop-color':'#ecf4ed'}),el('stop',{offset:'53%','stop-color':'#e5efe9'}),el('stop',{offset:'100%','stop-color':'#dceae3'}));
   defs.append(background);
   const pad=el('linearGradient',{id:'isoParcel',x1:'0%',y1:'0%',x2:'0%',y2:'100%'});
   pad.append(el('stop',{offset:'0%','stop-color':'#fffefa'}),el('stop',{offset:'100%','stop-color':'#f1f3ea'}));
   defs.append(pad);
   const road=el('pattern',{id:'isoGrid',width:32,height:32,patternUnits:'userSpaceOnUse'});
   road.append(el('path',{d:'M 32 0 L 0 0 0 32',fill:'none',stroke:'#b6cbbb','stroke-width':'0.65','stroke-opacity':'.20'}));
   defs.append(road);
   svg.append(defs);
 }
 function addGround(svg,lots,bounds){
   initDefs(svg);
   svg.append(el('rect',{x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height,fill:'url(#isoGround)'}));
   svg.append(el('rect',{x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height,fill:'url(#isoGrid)'}));
   const backdrop=el('g',{'aria-hidden':'true'});
   // The supplied horizontal plan contains one long row (A), pairs of rows B–I and one vertical row J.
   for(const block of 'ABCDEFGHIJ'){
     const coords=lots.filter(h=>h.id.startsWith(block)&&Number.isFinite(h.x)&&Number.isFinite(h.y));
     if(!coords.length)continue;
     const xs=coords.map(h=>h.x),ys=coords.map(h=>h.y);
     const x=Math.min(...xs)-17,y=Math.min(...ys)-16,w=Math.max(...xs)-x+17,h=Math.max(...ys)-y+17;
     backdrop.append(el('rect',{x,y:y+6,width:w,height:h,rx:8,fill:'#aabfb6',opacity:'.28'}));
     backdrop.append(el('rect',{x,y,width:w,height:h,rx:8,fill:'url(#isoParcel)',stroke:'#d4dfd8','stroke-width':1.5}));
   }
   svg.append(backdrop);
 }
 function addLabels(svg,lots){
   const labels=el('g',{class:'iso-manazanas','pointer-events':'none'});
   for(const block of 'ABCDEFGHIJ'){
     const homes=lots.filter(h=>h.id.startsWith(block));
     if(!homes.length)continue;
     const x=(Math.min(...homes.map(h=>h.x))+Math.max(...homes.map(h=>h.x)))/2;
     const y=Math.min(...homes.map(h=>h.y))-29;
     const tag=el('g',{class:'iso-block-label','data-block-label':block,'aria-label':'Manzana '+block,transform:'translate('+x+' '+y+')'});
     tag.append(el('rect',{x:-49,y:-11,width:98,height:22,rx:6,fill:'#f9fcfa',stroke:'#8ba99b','stroke-width':1.15}));
     tag.append(el('text',{'text-anchor':'middle','dominant-baseline':'central','font-size':12,'font-weight':800,fill:'#34554a'},'MANZANA '+block));
     labels.append(tag);
   }
   svg.append(labels);
 }
 function building(svg,house,options){
   const type=options.neutral?'neutral':options.status(house);
   const style=COLOR[type]||COLOR.no_habilitada;
   const selected=!options.decorative&&house.id===options.selected;
   const fading=!options.decorative&&!options.matches(house);
   const g=el('g',{
     class:'iso-house'+(selected?' selected':'')+(fading?' filtered':''),
     transform:'translate('+house.x+' '+house.y+')',
     role:options.decorative?'img':'button',tabindex:options.decorative?undefined:'0',
     'aria-label':'Casa '+house.id+(options.neutral?'':', '+options.statusText(house)),
     'data-house':house.id
   });
   g.append(el('title',{},'Casa '+house.id+(options.neutral?'':' · '+options.statusText(house))));
   if(selected){
     g.append(el('ellipse',{cx:0,cy:12,rx:18,ry:9,fill:'#049c8e',opacity:'.21'}));
     g.append(el('polygon',{points:'-16,1 0,-10 16,1 0,12',fill:'none',
       stroke:'#0c7266','stroke-width':2.7,'stroke-linejoin':'round'}));
   }
   g.append(el('ellipse',{cx:0,cy:13,rx:13,ry:4.5,fill:'#45605d',opacity:'.15'}));
   // Facade and roof surfaces: compact 2.5D volumes centered on original lot coordinates.
   g.append(el('polygon',{points:'-11,-4 0,2 0,12 -11,6',
     fill:style.left,stroke:'#8ca7a2','stroke-width':'.6','stroke-linejoin':'round'}));
   g.append(el('polygon',{points:'0,2 11,-4 11,6 0,12',
     fill:style.right,stroke:'#8ca7a2','stroke-width':'.6','stroke-linejoin':'round'}));
   g.append(el('polygon',{points:'-11,-4 0,-12 0,2',
     fill:style.roofLight,stroke:style.accent,'stroke-width':'.75','stroke-linejoin':'round'}));
   g.append(el('polygon',{points:'0,-12 11,-4 0,2',
     fill:style.roof,stroke:style.accent,'stroke-width':'.75','stroke-linejoin':'round'}));
   // Small roof number, with a readable full identifier on hover and selection.
   g.append(el('text',{x:0,y:-4,'text-anchor':'middle','dominant-baseline':'central',
      fill:style.accent,'font-size':'8.4','font-weight':900,'letter-spacing':'-.4px'},
      house.id.slice(1)));
   if(selected){
     const tag=el('g',{class:'iso-selected-tag','aria-hidden':'true'});
     tag.append(el('rect',{x:-22,y:-36,width:44,height:17,rx:8.5,fill:'#103d45'}));
     tag.append(el('text',{x:0,y:-27,'text-anchor':'middle','dominant-baseline':'central',
       'font-size':10.4,'font-weight':800,fill:'#fff'},house.id));
     g.append(tag);
   }
   if(options.decorative){svg.append(g);return;}
   const choose=()=>options.onSelect(house.id);
   g.addEventListener('click',choose);
   g.addEventListener('keydown',e=>{
     if(e.key==='Enter'||e.key===' '){e.preventDefault();choose();}
   });
   g.addEventListener('pointerenter',e=>options.onHover(house,e));
   g.addEventListener('pointermove',e=>options.onHover(house,e));
   g.addEventListener('pointerleave',options.onLeave);
   g.addEventListener('blur',options.onLeave);
   svg.append(g);
 }
 function render(svg,options){
   if(!svg||!Array.isArray(options.lots))return;
   const geometry=options.geometry?.length?options.geometry:options.lots;if(!geometry.length)return;
   const visible=new Map(options.lots.map(h=>[h.id,h]));
   const scene=horizontalLayout(geometry);
   const bounds=scene.bounds;
   svg.setAttribute('viewBox',bounds.x+' '+bounds.y+' '+bounds.width+' '+bounds.height);
   if(svg.parentElement?.style){
     svg.parentElement.style.aspectRatio=bounds.width+' / '+bounds.height;
   }
   addGround(svg,scene.lots,bounds);
   // Back-to-front order preserves correct roof overlap in horizontal layout.
   for(const h of [...scene.lots].sort((a,b)=>(a.y-b.y)||(a.x-b.x))){
     if(!Number.isFinite(h.x)||!Number.isFinite(h.y))continue;
     const data=visible.get(h.id);if(data)building(svg,{...data,x:h.x,y:h.y},options);
     else if(h.visual_only&&options.showVisualOnly)building(svg,h,{...options,neutral:true,decorative:true});
   }
   addLabels(svg,scene.lots);
 }
 window.AllegranzaIsometric={render};
})();
