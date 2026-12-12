'use strict';
function partnerRPC(name,args={}){return remoteRequest('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(args)});}
function partnerTable(headers,rows){return '<div class="table-scroller"><table class="inventory-table"><thead><tr>'+headers.map(x=>'<th>'+escaped(x)+'</th>').join('')+'</tr></thead><tbody>'+ (rows.length?rows.map(row=>'<tr>'+row.map(x=>'<td>'+escaped(x)+'</td>').join('')+'</tr>').join(''):'<tr><td colspan="'+headers.length+'">Sin registros</td></tr>')+'</tbody></table></div>';}
function partnerPanel(title,content){return '<section class="panel partner-panel"><h3>'+escaped(title)+'</h3>'+content+'</section>';}
function partnerMetric(label,value,detail){return '<div class="panel partner-metric"><small>'+escaped(label)+'</small><strong>'+escaped(value)+'</strong><span>'+escaped(detail||'')+'</span></div>';}
function renderPartnerPortal(){
 if(!partner())return;
 const d=state.partnerData,root=ui('partnerContent');if(!d){root.textContent='Consultando estadísticas…';return;}
 ui('partnerWelcome').textContent='Bienvenido, '+(state.profile.display_name||'Socio');
 const team=d.team||[],comparison=d.comparison||[],sales=d.sales||[],monthly=d.monthly||[],mine=comparison.find(x=>x.mine)||{},total=comparison.reduce((n,x)=>n+Number(x.sold||0),0),sold=Number(mine.sold||0);
 const held=team.reduce((n,x)=>n+Number(x.held||0),0),reserved=team.reduce((n,x)=>n+Number(x.reserved||0),0),reversed=sales.filter(x=>x.reversed_at).length;
 const remaining=visibleInventory().filter(h=>!h.delivered&&h.status!=='vendida');
 const projection=remaining.reduce((n,h)=>n+Number(getPrice(d.tier,h.area_m2)||0),0);
 const count=team.filter(x=>x.active).length;
 const ranking=[...comparison].sort((a,b)=>b.sold-a.sold).map(x=>'<div class="partner-rank"><div><strong>'+escaped(x.name||'Socio')+(x.mine?' · Mi equipo':'')+'</strong><span>'+Number(x.sold||0)+' ventas · '+escaped(shortCOP(x.value||0))+'</span></div><div class="partner-track"><i style="width:'+(total?100*Number(x.sold||0)/total:0)+'%"></i></div></div>').join('');
 const max=Math.max(1,...monthly.map(x=>Number(x.total||0)));
 const trend=monthly.map(x=>'<div class="partner-month"><div class="partner-bars"><i title="Proyecto: '+Number(x.total||0)+'" style="height:'+(100*Number(x.total||0)/max)+'%"></i><i title="Mi equipo: '+Number(x.mine||0)+'" style="height:'+(100*Number(x.mine||0)/max)+'%"></i></div><small>'+escaped(x.period_key)+'</small></div>').join('');
 const goals=(d.goals||[]).map(g=>{const achieved=sales.filter(x=>!x.reversed_at&&String(x.sold_at).slice(0,7)===String(g.month).slice(0,7)).length;return [String(g.month).slice(0,7),g.target,achieved,g.target?Math.round(100*achieved/g.target)+'%':'—'];});
 root.innerHTML='<div class="partner-metrics">'+partnerMetric('Ventas de mi equipo',sold,'Sin entregas iniciales')+partnerMetric('Valor comercial vendido',shortCOP(mine.value||0),'COP · ventas vigentes')+partnerMetric('Vendedores activos',count,team.length+' asignados')+partnerMetric('Participación comercial',total?(100*sold/total).toFixed(1)+'%':'0%','Sobre ventas del proyecto')+'</div>'+
 '<div class="partner-columns">'+partnerPanel('Evolución mensual','<p class="partner-muted">Gris: proyecto · Verde: mi equipo</p><div class="partner-trend">'+(trend||'<p>Sin ventas en el periodo.</p>')+'</div>')+partnerPanel('Comparación de socios',ranking||'<p>Sin socios registrados.</p>')+'</div>'+
 partnerPanel('Mi equipo comercial',partnerTable(['Vendedor','Estado','Separadas vigentes','Reservadas vigentes','Ventas','Devoluciones','Valor vendido'],team.map(x=>[x.name,x.active?'Activo':'Inactivo',x.held,x.reserved,x.sold,x.reversed,shortCOP(x.value)])))+
 '<div class="partner-columns">'+partnerPanel('Actividad comercial','<div class="partner-metrics mini">'+partnerMetric('Separaciones vigentes',held)+partnerMetric('Reservas vigentes',reserved)+partnerMetric('Ventas devueltas',reversed)+'</div><p class="partner-muted">Actividad histórica del equipo actual: '+Number(d.historical_separations||0)+' separaciones y '+Number(d.historical_reservations||0)+' reservas. No equivale a una tasa de conversión por oportunidad.</p>')+partnerPanel('Proyección del inventario',partnerMetric('Valor potencial',shortCOP(projection),remaining.length+' viviendas comerciales restantes')+'<p class="partner-muted">Escenario al precio de lista vigente, sin incrementos futuros ni descuentos; no representa ingresos garantizados.</p>')+'</div>'+
 partnerPanel('Metas mensuales',partnerTable(['Mes','Meta','Ventas en periodo','Cumplimiento'],goals))+
 partnerPanel('Listas comerciales · '+(d.tier<0?'Agotadas':'Vigente '+d.tier),partnerTable(['Lista','Área','Precio'],(d.prices||[]).map(x=>[x.list_no,x.area_m2+' m²',valCOP(x.price_cop)])))+
 partnerPanel('Historial de ventas del socio',partnerTable(['Vivienda','Vendedor','Precio','Fecha de venta','Estado'],sales.map(x=>[x.house,x.vendor,valCOP(x.price),showDate(x.sold_at),x.reversed_at?'Devuelta '+showDate(x.reversed_at):'Confirmada'])));
}
async function filterPartnerPortal(reset=false){
 if(!partner())return;
 if(reset){ui('partnerFrom').value='';ui('partnerTo').value='';}
 const from=ui('partnerFrom').value||null,to=ui('partnerTo').value||null;
 if(from&&to&&from>to)return notify('Periodo inválido',true);
 try{await verifyToken();const data=await partnerRPC('allegranza_partner_dashboard',{p_from:from,p_to:to});if(!partner())return;state.partnerData=data;renderPartnerPortal();}catch(e){notify(e.message,true);}
}
function renderPartnerAdmin(){
 const root=ui('partnerAdminPanel');if(!root)return;root.replaceChildren();if(!admin())return;
 const data=state.partnerAdmin;if(!data){root.textContent='No se pudo consultar la gestión de socios.';return;}
 const partners=state.users.filter(x=>x.role==='socio'),vendors=state.users.filter(x=>x.role==='asesor');
 root.innerHTML='<h3>Gestión de socios</h3><p>Invita o registra un usuario, verifica su correo y selecciona el rol Socio. Asigna aquí los vendedores y metas.</p>';
 const options=partners.filter(x=>x.active&&x.email_verified);
 for(const v of vendors){
 const row=document.createElement('div');row.className='partner-admin-row';const label=document.createElement('strong');label.textContent=v.display_name||v.email;const select=document.createElement('select');select.setAttribute('aria-label','Socio de '+label.textContent);select.add(new Option('Sin socio asignado',''));for(const p of options)select.add(new Option(p.display_name||p.email,p.user_id));select.value=(data.assignments||[]).find(x=>x.vendor_id===v.user_id)?.partner_id||'';
 const button=document.createElement('button');button.className='btn btn-outline';button.textContent='Guardar equipo';button.onclick=async()=>{try{await verifyToken();await partnerRPC('allegranza_partner_assign',{p_vendor:v.user_id,p_partner:select.value||null});await loadRemote();notify('Equipo actualizado');}catch(e){notify(e.message,true);}};row.append(label,select,button);root.append(row);
 }
 const form=document.createElement('form');form.className='partner-admin-row';const sel=document.createElement('select');sel.required=true;sel.add(new Option('Seleccionar socio',''));for(const p of options)sel.add(new Option(p.display_name||p.email,p.user_id));const month=document.createElement('input');month.type='month';month.required=true;const target=document.createElement('input');target.type='number';target.min='0';target.step='1';target.required=true;target.placeholder='Meta de ventas';const btn=document.createElement('button');btn.className='btn btn-primary';btn.textContent='Guardar meta';form.append(sel,month,target,btn);form.onsubmit=async e=>{e.preventDefault();try{await verifyToken();await partnerRPC('allegranza_partner_goal',{p_partner:sel.value,p_month:month.value+'-01',p_target:Number(target.value)});await loadRemote();notify('Meta guardada');}catch(e){notify(e.message,true);}};root.append(form);
}
function exportPartnerCSV(){
 if(!partner()||!state.partnerData)return;
 const csv=x=>'"'+String(x??'').replace(/^[=+@\-]/,"'$&").replace(/"/g,'""')+'"';
 const rows=[['Vivienda','Vendedor','Precio COP','Fecha venta','Fecha devolución'],...(state.partnerData.sales||[]).map(x=>[x.house,x.vendor,x.price,x.sold_at,x.reversed_at])];
 const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(csv).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='allegranza-ventas-socio.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
window.addEventListener('DOMContentLoaded',()=>{ui('partnerFilter').onclick=()=>filterPartnerPortal();ui('partnerReset').onclick=()=>filterPartnerPortal(true);ui('partnerPrint').onclick=()=>{if(partner())window.print()};ui('partnerCSV').onclick=exportPartnerCSV;});
