const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const houses=JSON.parse(fs.readFileSync('assets/lots.json','utf8'));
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
assert.equal(markers.length,120,'The isometric map must show 120 houses');
assert.equal(new Set(markers.map(el=>el.attributes['data-house'])).size,120,'Duplicate isometric house IDs');
assert.equal(markers.filter(el=>String(el.attributes.class).includes('selected')).length,1,'Selected house must be visible');
assert.equal(markers.find(el=>el.attributes['data-house']==='A01')?.attributes['aria-label'],'Casa A01, No habilitada');
markers.find(el=>el.attributes['data-house']==='A01').listeners.click();
assert.equal(selected,'A01','Clicking on a model house must select it');
const allText=elements.map(el=>[el.textContent,...Object.values(el.attributes)].join(' ')).join(' ');
assert.ok(!allText.includes('123456789'),'Confidential prices must not appear in the 2.5D SVG');
assert.ok(root.attributes.viewBox,'isometric viewport missing');
const html=fs.readFileSync('index.html','utf8');
for(const id of ['modeIso','modePlan','mapInner','planOverlay','mapTooltip','mapModeLabel']){
 assert.ok(html.includes('id="'+id+'"'),'Missing isometric control: '+id);
}
assert.ok(html.indexOf('assets/isometric.js')<html.indexOf('./app.js'),'Load renderer before app.js');
const app=fs.readFileSync('app.js','utf8');
assert.ok(app.includes('AllegranzaIsometric.render(svg'),'app missing renderer integration');
assert.ok(app.includes("setMapMode('2d')"),'Cannot switch back to the original plan');
console.log('OK: 120 SVG 2.5D houses, unique IDs, selection, public privacy and 2D switch.');
