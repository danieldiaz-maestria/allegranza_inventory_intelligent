(() => {
 'use strict';
 const {keyName,request}=window.AllegranzaAuth;
 const ui=id=>document.getElementById(id);
 let mode='signin';
 function setMode(next){
  mode=next;const signup=mode==='signup';
  document.body.classList.toggle('is-signup',signup);
  ui('authTitle').textContent=signup?'Crear cuenta':'Iniciar sesión';
  ui('authIntro').textContent=signup?'Regístrate y confirma tu correo. Administración habilitará tu acceso como vendedor.':'Accede con tu cuenta para continuar al sistema de Allegranza.';
  ui('authSubmit').textContent=signup?'Crear cuenta':'Iniciar sesión';
  ui('authQuestion').textContent=signup?'¿Ya tienes cuenta?':'¿No tienes cuenta?';
  ui('authSwitch').textContent=signup?'Iniciar sesión':'Crear cuenta';
  ui('authPassword').autocomplete=signup?'new-password':'current-password';
  for(const id of ['authName','authWhatsapp','authReferral']){
   ui(id+'Label').classList.toggle('hidden',!signup);
   ui(id).required=signup;ui(id).disabled=!signup;
  }
  ui('authError').classList.add('hidden');
  document.title=(signup?'Crear cuenta':'Iniciar sesión')+' · Allegranza';
 }
 ui('authSwitch').addEventListener('click',()=>{ui('authNotice').classList.add('hidden');setMode(mode==='signin'?'signup':'signin');ui('authEmail').focus()});
 document.querySelectorAll('.password-toggle').forEach(button=>button.addEventListener('click',()=>{
  const input=ui(button.dataset.target),visible=input.type==='password';
  input.type=visible?'text':'password';button.setAttribute('aria-pressed',String(visible));
  button.setAttribute('aria-label',visible?'Ocultar contraseña':'Mostrar contraseña');button.title=button.getAttribute('aria-label');
  button.querySelector('.eye-open').classList.toggle('hidden',visible);button.querySelector('.eye-closed').classList.toggle('hidden',!visible);
 }));
 ui('authForm').addEventListener('submit',async event=>{
  event.preventDefault();
  const email=ui('authEmail').value.trim(),password=ui('authPassword').value,signup=mode==='signup';
  const submit=ui('authSubmit'),switcher=ui('authSwitch');
  ui('authError').classList.add('hidden');ui('authNotice').classList.add('hidden');
  let redirecting=false;
  submit.disabled=true;switcher.disabled=true;submit.textContent=signup?'Creando cuenta…':'Ingresando…';
  try{
   if(signup && document.querySelector('.access-register').hidden)throw Error('Registro en mantenimiento');
   if(signup){
    const phone=ui('authWhatsapp').value.trim().replace(/[\s()-]/g,'');
    if(!/^\+?[0-9]{7,15}$/.test(phone))throw Error('Ingresa un número de WhatsApp válido');
    if(!ui('authReferral').value.trim())throw Error('Indica el nombre del referido o Ninguno');
   }
   // Keep the approved confirmation callback and existing session format.
   const redirect='https://danieldiaz-maestria.github.io/allegranza_inventory_intelligent/';
   const endpoint=signup?'/auth/v1/signup?redirect_to='+encodeURIComponent(redirect):'/auth/v1/token?grant_type=password';
   const data=await request(endpoint,{method:'POST',body:JSON.stringify(signup?{email,password,data:{display_name:ui('authName').value.trim(),whatsapp:ui('authWhatsapp').value.trim(),referral_name:ui('authReferral').value.trim()}}:{email,password})});
   if(signup&&!data?.access_token){
    setMode('signin');ui('authPassword').value='';
    ui('authNotice').textContent='Cuenta creada. Confirma el enlace enviado por correo antes de iniciar sesión.';
    ui('authNotice').classList.remove('hidden');return;
   }
   if(!data?.access_token||!data?.refresh_token)throw Error('No se pudo iniciar sesión. Inténtalo de nuevo.');
   localStorage.setItem(keyName,JSON.stringify({...data,expires_at:Math.floor(Date.now()/1000)+(data.expires_in??3600)}));
   // The inventory continues to verify the session and restore its existing role dashboard.
   redirecting=true;submit.textContent='Abriendo el inventario…';
   location.replace('./inventario.html');
  }catch(error){
   ui('authError').textContent=error.message;ui('authError').classList.remove('hidden');
  }finally{if(!redirecting){submit.disabled=false;switcher.disabled=false;submit.textContent=mode==='signup'?'Crear cuenta':'Iniciar sesión';}}
 });
 setMode('signin');
})();
