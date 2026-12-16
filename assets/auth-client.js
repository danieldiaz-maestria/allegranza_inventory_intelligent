/* Shared authentication transport for the public access page and inventory. */
(() => {
 'use strict';
 const API='https://kbnxwuznzjeaeocinfeb.supabase.co';
 const PUBLIC_KEY='sb_publishable_xtmBKV1up_3gR03tcyZiMw_a2LP-TWU';
 const keyName='allegranza_public_session_v1';
 async function request(path, options={}, token=null){
 const headers={'apikey':PUBLIC_KEY, ...(options.body?{'Content-Type':'application/json'}:{}), ...(token&&!path.startsWith('/auth/v1/token')&&!path.startsWith('/auth/v1/signup')?{'Authorization':'Bearer '+token}:{}),...(options.headers||{})};
 const resp=await fetch(API+path,{...options,headers});const text=await resp.text();let payload;try{payload=text?JSON.parse(text):null}catch{payload=text}
 if(!resp.ok){const msg=payload?.message||payload?.msg||payload?.error_description||payload?.error||payload?.hint||`Solicitud rechazada (${resp.status})`;throw Error(String(msg))}return payload;
}

 window.AllegranzaAuth=Object.freeze({API,PUBLIC_KEY,keyName,request});
})();
