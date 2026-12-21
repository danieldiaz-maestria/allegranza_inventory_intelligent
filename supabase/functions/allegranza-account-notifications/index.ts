import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const site = "https://danieldiaz-maestria.github.io/allegranza_inventory_intelligent/";
const testRecipient = "danieldiaz@unicauca.edu.co";
type Job = {id:string; kind:"seller_pending"|"seller_approved"; recipient_email:string; claim_token:string; payload:{name?:string;email?:string;whatsapp?:string;referral?:string;registered_at?:string}};
const val = (value?:string) => value?.trim() || "Sin registrar";
function message(job: Job) {
 const p = job.payload;
 if (job.kind === "seller_pending") {
  const date = p.registered_at ? new Date(p.registered_at).toLocaleString("es-CO",{timeZone:"America/Bogota"}) : "Sin registrar";
  return {subject:"Allegranza | Nuevo vendedor pendiente de activación",text:[
   "Un vendedor ha confirmado su correo y está pendiente de aprobación.",
   "Nombre: "+val(p.name),"Correo: "+val(p.email),"WhatsApp: "+val(p.whatsapp),
   "Referido: "+val(p.referral),"Fecha de registro: "+date,
   "Ingresa como administrador y abre Usuarios > Cuentas registradas para activarlo: "+site+"inventario.html"
  ].join("\n")};
 }
 return {subject:"Allegranza | Tu cuenta de vendedor está activa",text:[
  "Hola "+val(p.name)+",","Tu cuenta ha sido aprobada por administración.",
  "Ya puedes ingresar como vendedor y gestionar las viviendas disponibles.",
  "Inicia sesión: "+site+"acceso.html"
 ].join("\n\n")};
}
Deno.serve(async(req:Request)=>{
 const respond=(data:unknown,status=200)=>Response.json(data,{status});
 if(req.method!=="POST")return respond({error:"Method not allowed"},405);
 const token=req.headers.get("x-account-worker");
 if(!token)return respond({error:"Unauthorized"},401);
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),key=Deno.env.get("RESEND_API_KEY");
 if(!url||!service||!key)return respond({error:"Notification configuration missing"},503);
 const headers={apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"};
 async function rpc(name:string,args:unknown) {
  const r=await fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(args),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error("Queue operation failed");
  const body=await r.text();return body?JSON.parse(body):null;
 }
 try {
  if(await rpc("allegranza_account_worker_auth",{p_token:token})!==true)return respond({error:"Unauthorized"},401);
  const configured=Deno.env.get("RESEND_FROM_EMAIL")?.trim();
  const sandbox=!configured||configured.toLowerCase().includes("@resend.dev");
  const from=configured||"Allegranza <onboarding@resend.dev>";
  // Resend's default test sender cannot email arbitrary recipients. Keep those jobs intact.
  const jobs:Job[]=await rpc("allegranza_claim_account_mail",{p_test_recipient:sandbox?testRecipient:null});
  let sent=0,failed=0;
  for(const job of jobs){
   let ok=false,error:string|null=null;
   try{
    const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{
     Authorization:"Bearer "+key,"Content-Type":"application/json",
     "Idempotency-Key":"allegranza-account-"+job.id
    },body:JSON.stringify({from,to:[job.recipient_email],...message(job)}),signal:AbortSignal.timeout(10000)});
    ok=r.ok;if(!ok)error="Resend HTTP "+r.status;
   }catch{error="Resend connection or timeout";}
   await rpc("allegranza_finish_account_mail",{p_id:job.id,p_claim_token:job.claim_token,p_sent:ok,p_error:error});
   if(ok)sent++;else failed++;
  }
  return respond({sent,failed,sandbox});
 }catch{return respond({error:"Notification processing failed"},500);}
});
