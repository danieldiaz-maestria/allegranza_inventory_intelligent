Deno.serve(async(req)=>{
const headers={"Access-Control-Allow-Origin":"https://danieldiaz-maestria.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const reply=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers});
if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
if(req.method!=="POST")return reply({error:"Método no permitido"},405);
try{
const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),key=Deno.env.get("RESEND_API_KEY");
const token=req.headers.get("Authorization");if(!token||!/^Bearer\s+\S+$/i.test(token))return reply({error:"Inicia sesión"},401);
const session=await fetch(url+"/auth/v1/user",{headers:{apikey:service,Authorization:token}});if(!session.ok)return reply({error:"Sesión inválida"},401);
const user=await session.json();const profile=await fetch(url+"/rest/v1/allegranza_profiles?select=role,active&user_id=eq."+encodeURIComponent(user.id),{headers:{apikey:service,Authorization:"Bearer "+service}});
if(!profile.ok)return reply({error:"No se pudo verificar el perfil"},503);
const rows=await profile.json();if(!rows[0]?.active||rows[0].role!=="admin"||!user.email_confirmed_at)return reply({error:"Solo administración"},403);
if(!key)return reply({error:"Falta RESEND_API_KEY en Supabase"},503);
const r=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"allegranza-admin-test-"+user.id+"-"+Math.floor(Date.now()/60000)},body:JSON.stringify({from:"Allegranza <onboarding@resend.dev>",to:["danieldiaz@unicauca.edu.co"],subject:"Prueba de notificaciones — Allegranza",text:"Prueba de correo iniciada desde el panel del administrador. No corresponde a una venta ni separación real."})});
const d=await r.json();return reply(r.ok?{ok:true,id:d.id,status:r.status}:{error:"Resend ("+r.status+"): "+String(d.message||"Error de envío").slice(0,400)},r.ok?200:502);
}catch{return reply({error:"Error de conexión con el servicio de correo"},502);}
});