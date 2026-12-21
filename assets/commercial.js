// Motor comercial puro: no sustituye las comprobaciones transaccionales de Supabase.
(function(root){
"use strict";
const quotas=Object.freeze([17,16,15,15,15,16,18]);
const limits=Object.freeze(quotas.map((_,i)=>quotas.slice(0,i+1).reduce((a,b)=>a+b,0)));
const excluded=new Set(["I07","I08","I09","I10","F01","F02","F03","F04","D02","D03","D04","D08","D09"]);
function commercialState(sold,reserved=0){
 if(!Number.isInteger(sold)||!Number.isInteger(reserved)||sold<0||sold>limits[limits.length-1]||reserved<0)throw new RangeError("Contadores inválidos");
 const tier=limits.findIndex(n=>sold<n);
 const remaining=tier<0?0:limits[tier]-sold;
 if(reserved>remaining)throw new RangeError("Reservas exceden cupo vigente");
 return {tier,sold,reserved,remaining,available:remaining-reserved,recommendation:tier>=1&&tier<=3?quotas[tier+3]:0};
}
function stage(id){const b=id[0],n=Number(id.slice(1));if(b==="A")return n>=28?1:n>=20?2:n>=11?3:4;if("JIH".includes(b))return 1;if("GF".includes(b))return 2;if("ED".includes(b))return 3;if("CB".includes(b))return 4;throw new Error("Manzana inválida");}
function ordered(houses){return [...houses].sort((a,b)=>stage(a.id)-stage(b.id)||b.id[0].localeCompare(a.id[0])||(a.id[0]==="A"?b.id.localeCompare(a.id):a.id.localeCompare(b.id)));}
function recommend(houses,count=15){if(!Number.isInteger(count)||count<0)throw new RangeError("Cantidad inválida");return ordered(houses).filter(h=>!excluded.has(h.id)&&!h.enabled&&!["vendida","reservada","bloqueada"].includes(h.status)).slice(0,count).map(h=>h.id);}
function price(tier,area,prices){if(![104.5,108].includes(Number(area)))throw new RangeError("Tipología inválida");return prices.find(p=>Number(p.list_no)===tier&&Number(p.area_m2)===Number(area))?.price_cop??null;}
const api={quotas,limits,commercialState,stage,ordered,recommend,price,isExcluded:id=>excluded.has(id)};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.AllegranzaCommercial=api;
})(globalThis);
