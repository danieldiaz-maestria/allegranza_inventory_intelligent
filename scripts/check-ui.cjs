const fs = require('node:fs');
const cp = require('node:child_process');
cp.execFileSync(process.execPath, ['--check', 'app.js'], {stdio:'inherit'});
const html=fs.readFileSync('index.html','utf8');
const ids=['myStatus','myHousesBody','myReserved','mySold','usersList','inviteForm','inviteName','inviteEmail','inviteSubmit','inviteMessage','reloadUsers','passwordModal','passwordForm','newPassword','passwordSubmit','passwordError','authName','authNameLabel','agentColumnHead'];
for(const id of ids)if(!html.includes('id="'+id+'"'))throw new Error('Falta elemento '+id);
const houses=JSON.parse(fs.readFileSync('assets/lots.json','utf8'));
if(houses.length!==120||new Set(houses.map(x=>x.id)).size!==120)throw new Error('Inventario inválido');
console.log('Validación correcta: JavaScript y 120 viviendas');
