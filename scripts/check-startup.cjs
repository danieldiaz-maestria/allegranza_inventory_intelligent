const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('app.js','utf8');
const section=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b));
const startup=section('let mapGeometryPromise=null;','function populateFilters()');
const session=section('function storeSession(s)','function setSessionUI()');
async function check(role,{rejectUser=false}={}){
 const calls=[],messages=[],classes=new Set(role?['session-opening']:[]),elements=new Map();
 const sessionData=role?JSON.stringify({access_token:'test',refresh_token:'refresh',expires_at:Date.now()/1000+3600}):null;
 let saved=sessionData,geometryRequests=0;
 const state={lots:[],prices:[],profile:null,session:null,mapMode:'2d'};
 const node=id=>{if(!elements.has(id))elements.set(id,{value:'',inert:false,setAttribute(){},removeAttribute(){},classList:{remove(){}}});return elements.get(id)};
 const roleIs=r=>state.profile?.active&&state.profile.role===r;
 const ctx={
  state,keyName:'test-key',URLSearchParams,Date,Map,Promise,console,
  document:{documentElement:{classList:{contains:c=>classes.has(c),remove:c=>classes.delete(c)}}},
  window:{AllegranzaSite:{ready:Promise.resolve(true)},location:{hash:'',pathname:'/inventario.html',search:''},history:{replaceState(){}}},
  localStorage:{getItem:()=>saved,setItem:(k,v)=>{saved=v},removeItem:()=>{saved=null}},
  fetch:async()=>{geometryRequests++;return {ok:true,json:async()=>[{id:'J05',x:20,y:30}]}},
  AllegranzaAuth:{request:async(path,options,token)=>{
   calls.push({path,token});
   if(path==='/auth/v1/user'){if(rejectUser)throw Error('Sesión inválida');return {id:'u1',email_confirmed_at:'yes'}}
   if(path.includes('allegranza_profiles?')&&path.includes('user_id=eq.'))return [{user_id:'u1',role:role==='inactive'?'asesor':role,active:role!=='inactive'}];
   if(path.includes('allegranza_public_snapshot'))return [{id:'J05',status:'disponible'}];
   if(path.includes('allegranza_houses?')||path.includes('allegranza_advisor_snapshot'))return [{id:'J05',status:'disponible',enabled:true}];
   if(path.includes('allegranza_partner_dashboard'))return {houses:[{id:'J05',status:'disponible',enabled:true}],prices:[]};
   if(path.includes('allegranza_hold_comments'))return {};
   return [];
  }},
  ui:node,notify:m=>messages.push(m),
  populateFilters(){},bind(){},initializeNavigation(){},setMapMode(){},refresh(){},
  setSessionUI(){},setView(){},renderAudit(){},initRealtime(){},setInterval(){return 1},
  publicViewer:()=>!['admin','asesor','socio'].some(roleIs),
  admin:()=>roleIs('admin'),advisor:()=>roleIs('asesor'),partner:()=>roleIs('socio'),
  publicIsometric:()=>false,fixLot:l=>l,derivedStatus:l=>l.status
 };
 vm.createContext(ctx);
 vm.runInContext(startup+'\n'+session,ctx);
 await ctx.init();
 assert.equal(geometryRequests,1,'fetch único del plano');
 await ctx.ensureMapGeometry();assert.equal(geometryRequests,1,'reutiliza coordenadas');
 assert.equal(classes.has('session-opening'),false,'cierra pantalla de carga');
 assert.equal(node('app').inert,false,'habilita interfaz');
 const count=q=>calls.filter(c=>c.path.includes(q)).length;
 assert.equal(count('/auth/v1/user'),role?1:0,'verificación de usuario única');
 assert.equal(count('allegranza_public_snapshot'),!role||role==='inactive'||rejectUser?1:0,'evita consulta pública en sesiones activas');
 assert.equal(count('allegranza_pending_sales'),role==='admin'&&!rejectUser?1:0,'preserva permisos administrativos');
 assert.equal(count('allegranza_advisor_snapshot'),role==='asesor'&&!rejectUser?1:0);
 assert.equal(count('allegranza_partner_dashboard'),role==='socio'&&!rejectUser?1:0);
 assert.equal(state.lots.length,1);
 if(rejectUser){assert.equal(state.session,null);assert.equal(state.profile,null);assert.ok(messages.some(m=>m.includes('Sesión inválida')))}
}
(async()=>{
 for(const role of [null,'admin','asesor','socio','inactive'])await check(role);
 await check('admin',{rejectUser:true});
 console.log('Inicio: roles, recuperación segura, consulta única y pantalla de carga verificados');
})().catch(e=>{console.error(e);process.exitCode=1});
