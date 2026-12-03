// Administrative invitation endpoint: only active Allegranza admins may invite.
// Service key stays in the Edge runtime and is never sent to the browser.
const PAGES_ORIGIN = 'https://danieldiaz-maestria.github.io';
const PAGES_URL = PAGES_ORIGIN + '/allegranza_inventory_intelligent/';
const LEGACY_ORIGIN = 'https://allegranza-smart-inventory.netlify.app';
const ALLOWED_ORIGINS = new Set([PAGES_ORIGIN, LEGACY_ORIGIN]);
const BASE_CORS = {
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Vary': 'Origin',
};
Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') || '';
  const allowed = ALLOWED_ORIGINS.has(origin);
  const headers = {...BASE_CORS,...(allowed ? {'Access-Control-Allow-Origin':origin} : {})};
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {status,headers});
  if (req.method === 'OPTIONS')
    return new Response(null,{status:allowed?204:403,headers});
  if (req.method!=='POST') return reply(405,{error:'Método no permitido'});
  if (!allowed) return reply(403,{error:'Origen no autorizado'});
  const targetUrl = origin===PAGES_ORIGIN ? PAGES_URL : LEGACY_ORIGIN+'/';
  const jwt = (req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'').trim();
  if (!jwt) return reply(401,{error:'Sesión requerida'});
  const base=Deno.env.get('SUPABASE_URL');
  const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!base||!secret) return reply(503,{error:'Servicio de invitaciones no configurado'});
  const authHead={apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'};
  try {
    // Verify the caller JWT with Supabase Auth, not by decoding untrusted claims.
    const check=await fetch(base+'/auth/v1/user',{
      headers:{apikey:secret,Authorization:'Bearer '+jwt}
    });
    if(!check.ok) return reply(401,{error:'Sesión vencida o inválida'});
    const actor=await check.json();
    if(!actor?.id) return reply(401,{error:'Sesión inválida'});
    const profile=await fetch(base+'/rest/v1/allegranza_profiles?select=role,active&user_id=eq.'+
      encodeURIComponent(actor.id),{headers:authHead});
    if(!profile.ok) return reply(503,{error:'No fue posible validar permisos'});
    const [record]=await profile.json();
    if(record?.role!=='admin'||record?.active!==true) return reply(403,{error:'Solo administradores pueden invitar vendedores'});
    const body=await req.json();
    const email=String(body?.email||'').trim().toLowerCase();
    const fullName=String(body?.display_name||'').trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)
      return reply(400,{error:'Correo electrónico inválido'});
    if(fullName.length<2||fullName.length>100)
      return reply(400,{error:'Escribe el nombre completo del vendedor'});
    const invite=await fetch(base+'/auth/v1/invite?redirect_to='+
       encodeURIComponent(targetUrl),{
       method:'POST',headers:authHead,body:JSON.stringify({
         email,data:{display_name:fullName}
       })
    });
    const result=await invite.json().catch(()=>({}));
    if(!invite.ok){
      const reason=String(result?.msg||result?.message||result?.error_description||result?.error||'Error al invitar');
      return reply(invite.status===422?409:400,{error:reason});
    }
    if(!result?.id) return reply(502,{error:'El servidor no devolvió el identificador del invitado'});
    const save=await fetch(base+'/rest/v1/allegranza_profiles?user_id=eq.'+
      encodeURIComponent(result.id),{
        method:'PATCH',headers:{...authHead,Prefer:'return=representation'},
        body:JSON.stringify({role:'consulta',active:false,email,display_name:fullName})
      });
    const records=await save.json().catch(()=>[]);
    if(!save.ok || !Array.isArray(records) || records.length!==1)
      return reply(502,{error:'Se envió la invitación, pero no se pudo activar el perfil. Actívalo en Usuarios.'});
    return reply(200,{ok:true,email,display_name:fullName,message:'Invitación enviada. Tras verificar el correo, el administrador deberá activar al vendedor.'});
  } catch {
    return reply(500,{error:'No se pudo completar la invitación. Inténtalo desde el panel de usuarios.'});
  }
});