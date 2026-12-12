import "jsr:@supabase/functions-js/edge-runtime.d.ts";
Deno.serve(async (req: Request) => {
 const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
 const respond=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
 if(req.method==="OPTIONS")return new Response("ok",{status:200,headers:cors});
 if(req.method!=="POST")return respond({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),key=Deno.env.get("RESEND_API_KEY");
 if(!url||!service||!key)return respond({error:"Notification configuration missing"},503);
 const auth=req.headers.get("Authorization")||"";
 const session=await fetch(url+"/auth/v1/user",{headers:{apikey:service,Authorization:auth}});
 if(!session.ok)return respond({error:"Unauthorized"},401);
 const user=await session.json();
 const headers={apikey:service,Authorization:"Bearer "+service,"Content-Type":"application/json"};
 const profile=await fetch(url+"/rest/v1/allegranza_profiles?select=role,active&user_id=eq."+encodeURIComponent(user.id),{headers});
 const rows=await profile.json();
 if(!profile.ok||!rows[0]?.active||!["admin","asesor"].includes(rows[0].role)||!user.email_confirmed_at)return respond({error:"Forbidden"},403);
 const call=async(name:string,args:unknown)=>{const res=await fetch(url+"/rest/v1/rpc/"+name,{method:"POST",headers,body:JSON.stringify(args)});if(!res.ok)throw Error("Queue operation failed");return res.json();};
 try{
 const jobs=await call("allegranza_claim_mail",{});
 let sent=0,failed=0;
 for(const j of jobs){
 const subject=(j.kind==="separacion"?"Nueva separación":"Solicitud de venta")+" — Casa "+j.house_id;
 const lines=[subject,"Vivienda: "+j.house_id,"Responsable: "+j.actor_name,"Fecha: "+j.created_at];
 if(j.payload.expires_at)lines.push("Vencimiento: "+j.payload.expires_at);
 if(j.payload.price)lines.push("Precio: COP "+Number(j.payload.price).toLocaleString("es-CO"));
 if(j.kind==="separacion"&&j.payload.comment)lines.push("Comentario del vendedor: "+String(j.payload.comment));
 lines.push("Revisar en https://danieldiaz-maestria.github.io/allegranza_inventory_intelligent/");
 let ok=false;
 try{
 const mail=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"allegranza-mail-"+j.id},body:JSON.stringify({from:"Allegranza <onboarding@resend.dev>",to:["danieldiaz@unicauca.edu.co"],subject,text:lines.join("\n")})});
 ok=mail.ok;
 }catch{}
 await call("allegranza_finish_mail",{p_id:j.id,p_sent:ok});
 if(ok)sent++;else failed++;
 }
 return respond({sent,failed});
 }catch{return respond({error:"Notification processing failed"},500);}
});