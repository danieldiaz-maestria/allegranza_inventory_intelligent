const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const commercial=JSON.parse(fs.readFileSync('assets/lots.json','utf8'));
const geometry=JSON.parse(fs.readFileSync('assets/implantacion-lots.json','utf8'));
const houses=geometry.filter(h=>!h.visual_only);
assert.equal(commercial.length,124);assert.equal(geometry.length,125);
class SVGNode{
 constructor(tag){this.tag=tag;this.attributes={};this.children=[];this.listeners={};this.textContent='';}
 setAttribute(key,value){this.attributes[key]=String(value)}
 append(...elements){this.children.push(...elements)}
 addEventListener(event,callback){this.listeners[event]=callback}
}
const sandboxWindow={};
const sandbox={
 window:sandboxWindow,
 document:{createElementNS:(ns,tag)=>new SVGNode(tag)}
};
vm.runInNewContext(fs.readFileSync('assets/isometric.js','utf8'),sandbox,
 {filename:'assets/isometric.js'});
const renderer=sandboxWindow.AllegranzaIsometric;
assert.equal(typeof renderer?.render,'function','isometric renderer missing');
const root=new SVGNode('svg');
let selected=null;
const input=houses.map(h=>({...h,status:'no_habilitada',enabled:false,price_cop:123456789}));
renderer.render(root,{
 lots:input,selected:'A01',matches:()=>true,
 status:()=> 'no_habilitada',statusText:()=> 'No habilitada',
 onSelect:id=>selected=id,onHover:()=>{},onLeave:()=>{}
});
function visit(node,acc=[]){
 acc.push(node);
 for(const child of node.children)visit(child,acc);
 return acc;
}
const elements=visit(root);
const markers=elements.filter(el=>el.tag==='g'&&String(el.attributes.class||'').split(' ').includes('iso-house'));
assert.equal(markers.length,124,'The isometric map must show 124 houses');
assert.equal(new Set(markers.map(el=>el.attributes['data-house'])).size,124,'Duplicate isometric house IDs');
assert.equal(markers.filter(el=>String(el.attributes.class).includes('selected')).length,1,'Selected house must be visible');
assert.equal(markers.find(el=>el.attributes['data-house']==='A01')?.attributes['aria-label'],'Casa A01, No habilitada');
markers.find(el=>el.attributes['data-house']==='A01').listeners.click();
assert.equal(selected,'A01','Clicking on a model house must select it');
const allText=elements.map(el=>[el.textContent,...Object.values(el.attributes)].join(' ')).join(' ');
assert.ok(!allText.includes('123456789'),'Confidential prices must not appear in the 2.5D SVG');
assert.ok(root.attributes.viewBox,'isometric viewport missing');
const a40=markers.find(el=>el.attributes['data-house']==='A40');
const a01=markers.find(el=>el.attributes['data-house']==='A01');
const extract=el=>el.attributes.transform.match(/translate\(([-\d.]+) ([-\d.]+)\)/).slice(1).map(Number);
const [x40,y40]=extract(a40),[x01,y01]=extract(a01);
assert.ok(Math.abs(y40-y01)<0.75,'Row A should be horizontal rather than diagonal');
assert.ok(x01-x40>800,'Row A must run left-to-right as a long horizontal strip');
const [bx,by,bw,bh]=root.attributes.viewBox.split(' ').map(Number);
assert.ok(bw/bh>2.5,'The masterplan should be landscape, not diagonal/portrait');
assert.equal(houses.filter(h=>h.block==='J').length,4,'Block J must have four houses');
assert.equal(houses.filter(h=>h.block==='G').length,10,'Block G must have ten houses');
assert.ok(houses.every(h=>Number.isFinite(h.x)&&Number.isFinite(h.y)),'Invalid coordinates');
assert.equal(markers.filter(el=>/^J\d\d$/.test(el.attributes['data-house'])).length,4,'J must have four clickable markers');

const publicRoot=new SVGNode('svg');
renderer.render(publicRoot,{lots:geometry,geometry,neutral:true,matches:()=>true,status:()=>{throw Error('Public status read');},statusText:()=>{throw Error('Public status text read');},onSelect:id=>selected=id,onHover:()=>{},onLeave:()=>{}});
const publicElements=visit(publicRoot);
const publicHouses=publicElements.filter(el=>el.tag==='g'&&el.attributes['data-house']);
assert.equal(publicHouses.length,125,'All physical houses shown publicly');
assert.equal(publicHouses.find(h=>h.attributes['data-house']==='J05').attributes['aria-label'],'Casa J05');
assert.equal(new Set(publicHouses.map(h=>h.children.find(c=>c.tag==='polygon').attributes.fill)).size,1,'Uniform neutral colors');
assert.equal(publicElements.filter(el=>el.attributes['data-block-label']).length,10,'Every block labeled');
assert.ok(publicHouses.every(h=>h.attributes['aria-label']==='Casa '+h.attributes['data-house']),'No status in public house accessibility names');
assert.equal(geometry.filter(h=>h.block==='J').length,5);
const html=fs.readFileSync('inventario.html','utf8');
for(const id of ['modeIso','modePlan','mapInner','planOverlay','mapTooltip','mapModeLabel']){
 assert.ok(html.includes('id="'+id+'"'),'Missing isometric control: '+id);
}
assert.ok(html.indexOf('assets/isometric.js')<html.indexOf('./app.js'),'Load renderer before app.js');
const app=fs.readFileSync('app.js','utf8');
assert.ok(app.includes('AllegranzaIsometric.render(svg'),'app missing renderer integration');
assert.ok(app.includes("setMapMode('2d')"),'Cannot switch back to the original plan');
console.log('OK: 124 commercial houses, 125 neutral public models, 10 block labels, J05 visual-only and 2D switch.');
