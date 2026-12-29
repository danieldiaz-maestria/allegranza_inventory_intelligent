// Comprueba los datos y archivos del recorrido 3D.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const dir='assets/recorrido/';
const casas=JSON.parse(fs.readFileSync(dir+'casas.json','utf8'));
const lotes=new Map(JSON.parse(fs.readFileSync('assets/implantacion-lots.json','utf8')).map(h=>[h.id,h]));
assert.equal(casas.length,125);
assert.equal(new Set(casas.map(c=>c.id)).size,125);
for(const c of casas){
 const lote=lotes.get(c.id);
 assert.ok(lote,'Casa desconocida '+c.id);
 assert.equal(c.manzana,lote.block);assert.equal(c.etapa,lote.stage);
 assert.equal(c.tipo===2,c.area===108,'Modelo y área no coinciden en '+c.id);
 assert.ok(c.m.length===16&&c.m.every(Number.isFinite),'Posición inválida en '+c.id);
}
assert.equal(casas.filter(c=>c.tipo===2).length,40);
const js=fs.readFileSync(dir+'recorrido.js','utf8'),html=fs.readFileSync('recorrido.html','utf8');
for(const [,ruta,peso] of js.matchAll(/'\.\/(assets\/recorrido\/m\/\w+\.glb)':(\d+)/g))assert.equal(fs.statSync(ruta).size,Number(peso),'Peso desactualizado: '+ruta);
for(const n of ['conjunto','lod1','lod2','casa1','casa2'])assert.equal(fs.readFileSync(dir+'m/'+n+'.glb').toString('latin1',0,4),'glTF');
assert.ok(js.includes('AllegranzaSite.ready')&&html.includes('id="maintenanceScreen"')&&html.includes('site-control.js'),'El recorrido debe respetar el modo de mantenimiento');
assert.ok(!Object.keys(casas[0]).some(k=>/price|precio|status|estado/.test(k)),'El recorrido no debe incluir datos comerciales');
console.log('Recorrido 3D: 125 casas, 40 esquineras y modelos verificados');
