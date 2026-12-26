const fs = require('node:fs');
const cp = require('node:child_process');
cp.execFileSync(process.execPath, ['--check', 'app.js'], {stdio:'inherit'});
const landing=fs.readFileSync('index.html','utf8');
const html=fs.readFileSync('inventario.html','utf8');
const access=fs.readFileSync('acceso.html','utf8');
for(const file of ['assets/auth-client.js','assets/access.js'])cp.execFileSync(process.execPath,['--check',file],{stdio:'inherit'});
const ids=['myStatus','myHousesBody','myReserved','mySold','usersList','inviteForm','inviteName','inviteEmail','inviteSubmit','inviteMessage','reloadUsers','passwordModal','passwordForm','newPassword','passwordSubmit','passwordError','agentColumnHead'];
for(const id of ids)if(!html.includes('id="'+id+'"'))throw new Error('Falta elemento '+id);
const houses=JSON.parse(fs.readFileSync('assets/lots.json','utf8'));
if(houses.length!==125||new Set(houses.map(x=>x.id)).size!==125)throw new Error('Inventario inválido');
console.log('Validación correcta: JavaScript y 125 viviendas');

const js=fs.readFileSync('app.js','utf8');
const reservationFields=['reservasView','reserveFilterHouse','reserveFilterSeller','reserveFilterStatus','reserveActive','reserveHouses','reserveFull','reservationsBody','reservationAdvisorSelect'];
for(const id of reservationFields)if(!html.includes('id="'+id+'"'))throw new Error('Falta el elemento de reservas '+id);
for(const fn of ['allegranza_create_reservation','allegranza_release_reservation','allegranza_reassign_reservation','allegranza_sell_reservation']){
 if(!js.includes(fn))throw new Error('Falta la operación de reservas '+fn);
}
if(!html.includes('data-view="reservas"')||!js.includes('function renderReservations()'))throw new Error('Falta el módulo de reservas');
console.log('Módulo de reservas: controles y operaciones presentes');

const geometry=JSON.parse(fs.readFileSync('assets/implantacion-lots.json','utf8'));
const idsMapped=new Set(geometry.map(h=>h.id));
if(geometry.length!==125||idsMapped.size!==125||!houses.every(h=>idsMapped.has(h.id)))throw Error('La implantación visual no coincide con el inventario');
const j=houses.filter(h=>h.block==='J');
if(j.length!==5||j.filter(h=>h.area_m2===104.5).length!==3||j.filter(h=>h.area_m2===108).length!==2||
 !j.every(h=>h.area_m2===geometry.find(g=>g.id===h.id)?.area_m2)||
 j.find(h=>h.id==='J04')?.area_m2!==104.5||j.find(h=>h.id==='J05')?.area_m2!==108||j.find(h=>h.id==='J05')?.enabled!==false||
 geometry.find(h=>h.id==='J05')?.visual_only)throw Error('Distribución comercial J inválida');
if(geometry.some(h=>!Number.isFinite(h.x)||!Number.isFinite(h.y)||h.x<0||h.x>2048||h.y<0||h.y>875))throw Error('Coordenadas fuera de la nueva implantación');
if(!html.includes('./assets/allegranza-implantacion.webp')||!fs.existsSync('assets/allegranza-implantacion.webp'))throw Error('La imagen nueva no está activa');
console.log('Implantación: 125 posiciones visuales y 125 registros comerciales');

cp.execFileSync(process.execPath,['--check','assets/partners.js'],{stdio:'inherit'});
for(const id of ['sociosView','partnerContent','partnerFilter','partnerAdminPanel','partnerCSV','partnerPrint'])if(!html.includes('id="'+id+'"'))throw Error('Missing partner element '+id);
console.log('Portal de socios: sintaxis y controles verificados');

for(const id of ['authName','authNameLabel','authEmail','authPassword','authWhatsapp','authReferral','authForm','authSubmit','authSwitch'])if(!access.includes('id="'+id+'"')||html.includes('id="'+id+'"'))throw Error('Access page control misplaced: '+id);
for(const id of ['holdCommentModal','holdCommentForm','holdCommentInput','holdCommentCancel'])if(!html.includes('id="'+id+'"'))throw Error('Missing control '+id);
if((html.match(/href="\.\/acceso\.html"/g)||[]).length!==2||!landing.includes('href="./acceso.html"')||html.includes('id="authModal"')||access.includes('id="app"'))throw Error('Access route must be separate from project and inventory');
if(landing.includes('id="app"')||landing.includes('id="mapWrap"')||landing.includes('./app.js')||landing.includes('./assets/lots.json')||html.includes('id="projectHome"')||html.includes('assets/project.js')||!landing.includes('href="./inventario.html"')||!html.includes('class="project-back-link" href="./"'))throw Error('The commercial project and interactive inventory must be separate documents');
console.log('Registration and separation comment controls present');

const logoPath='assets/project/logo-allegranza-vector.svg';
if(!fs.existsSync(logoPath)||![landing,html,access].every(page=>page.includes('src="./'+logoPath+'"')&&page.includes('class="allegranza-logo"')))throw Error('El logo de Allegranza debe estar presente en las tres páginas');
const logo=fs.readFileSync(logoPath,'utf8');
if(!logo.includes('<svg')||!logo.includes('viewBox=')||!logo.includes('<path')||/<(?:image|text)\b/.test(logo))throw Error('El logo debe ser SVG vectorial sin imágenes ni fuentes externas');
console.log('Logo vectorial: SVG con trazados presente en proyecto, acceso e inventario');

if(!html.includes('id="sessionLoader"')||!html.includes('html.session-opening #app{visibility:hidden;opacity:0;pointer-events:none}')||!html.includes('Preparando tu sesión'))throw Error('Falta transición segura de sesión');
cp.execFileSync(process.execPath,['scripts/check-startup.cjs'],{stdio:'inherit'});

for(const id of ['profileNameDialog','profileNameForm','profileNameInput','profileNameSave','profileNameCancel'])if(!html.includes('id="'+id+'"'))throw Error('Falta editor de nombres: '+id);
if(!js.includes('allegranza_set_profile_name')||!js.includes("3:'4,5 – 5,5 años'"))throw Error('Falta edición de nombres o nueva entrega etapa 3');
if(j.some(h=>h.stage!==1)||geometry.filter(h=>h.block==='J').some(h=>h.stage!==1))throw Error('Toda la manzana J debe pertenecer a la etapa 1');
if(houses.some(h=>h.stage!==geometry.find(g=>g.id===h.id)?.stage))throw Error('Las etapas visuales y comerciales no coinciden');
console.log('Edición de nombres y etapas verificadas');
const stageTotals=[1,2,3,4].map(stage=>houses.filter(h=>h.stage===stage).length);
if(stageTotals.join(',')!=='38,28,29,30')throw Error('Se alteró la distribución de etapas');
