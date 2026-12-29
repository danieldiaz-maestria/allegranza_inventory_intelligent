// Browser-level responsive smoke tests. Real credentials and production data are never used.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright');
const PORT=8765;
const ROOT='http://127.0.0.1:'+PORT;
const INVENTORY=ROOT+'/inventario.html';
const USER_ID='00000000-0000-4000-8000-000000000111';
const houses=JSON.parse(fs.readFileSync('assets/lots.json','utf8'));
const session={
 access_token:'test-access-token',refresh_token:'test-refresh-token',
 token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600
};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitServer(){
 for(let attempt=0;attempt<40;attempt++){
  try{const r=await fetch(ROOT+'/');if(r.ok)return;}catch{}
  await sleep(150);
 }
 throw Error('The local test server did not start');
}
function mockApi(context,role='consulta',site={maintenance:false,superadmin:false}){
 const profile={user_id:USER_ID,role,active:role!=='consulta',
  display_name:'Usuario de prueba',email:'prueba@example.invalid',email_verified:true};
 return context.route('https://kbnxwuznzjeaeocinfeb.supabase.co/**', async route=>{
  const u=new URL(route.request().url());
  let payload=[];
  if(u.pathname.endsWith('/rpc/allegranza_site_status'))payload=site;
  else if(u.pathname.endsWith('/rpc/allegranza_set_maintenance')){
   assert.ok(site.superadmin);
   payload=site.maintenance=route.request().postDataJSON().p_enabled;
  }else if(u.pathname.endsWith('/rpc/allegranza_public_snapshot')){
   payload=houses.map((h,i)=>({id:h.id,status:(i<15||h.id==='A40')?'disponible':'no_habilitada'}));
  }else if(u.pathname.includes('/auth/v1/token')){
   payload=session;
  }else if(u.pathname.includes('/auth/v1/signup')){
   payload={user:{id:USER_ID,email:'prueba@example.invalid'}};
  }else if(u.pathname.includes('/auth/v1/user')){
   payload={id:USER_ID,email:'prueba@example.invalid',email_confirmed_at:'2026-12-01T00:00:00Z'};
  }else if(u.pathname.endsWith('/rpc/allegranza_partner_dashboard')){
   payload={team:[{name:'Vendedor de prueba',active:true,held:1,reserved:0,sold:1,reversed:0,value:435000000}],comparison:[{name:'Socio de prueba',mine:true,sold:1,value:435000000}],sales:[],monthly:[],goals:[],prices:[{list_no:0,area_m2:104.5,price_cop:435000000}],tier:0,houses:houses.map((h,i)=>({...h,enabled:i<15,status:i<15?'disponible':'pendiente',area_m2:104.5}))};
  }else if(u.pathname.endsWith('/rpc/allegranza_set_profile_name')){
   assert.equal(role,'admin','Only admin may request the name edit');
   const args=route.request().postDataJSON();
   assert.equal(args.p_user_id,USER_ID);
   profile.display_name=args.p_display_name;payload=null;
  }else if(u.pathname.endsWith('/rpc/allegranza_partner_admin')){
   payload={assignments:[],goals:[]};
  }else if(u.pathname.includes('/rpc/allegranza_advisor_snapshot')){
   payload=houses.map((h,i)=>({...h,block:h.id[0],stage:h.stage,area_m2:104.5,
      enabled:i<15,status:i<15?'disponible':'pendiente',reservation_count:0,
      price_cop:i<15?435000000:null}));
  }else if(u.pathname.endsWith('/allegranza_houses')){
   payload=houses.map((h,i)=>({...h,block:h.id[0],unit_no:i+1,stage:h.stage,
      area_m2:h.id==='J05'?108:104.5,list_no:i<15?0:1,additional:false,plan_marked:false,
      enabled:i<15,status:i<15?'disponible':'pendiente'}));
  }else if(u.pathname.endsWith('/allegranza_profiles')){
   payload=[profile];
  }else if(u.pathname.endsWith('/allegranza_prices')){
   payload=[{list_no:0,area_m2:104.5,price_cop:435000000}];
  }else if(u.pathname.endsWith('/allegranza_settings')){
   payload=[{key:'additional_price_cop',value_numeric:435000000}];
  }
  await route.fulfill({status:200,contentType:'application/json',
    headers:{'access-control-allow-origin':'*'},
    body:JSON.stringify(payload)});
 });
}
async function assertVisible(locator,message){
 assert.equal(await locator.isVisible(),true,message);
}
async function assertHidden(locator,message){
 assert.equal(await locator.isVisible(),false,message);
}
async function assertNoPageOverflow(page,width){
 const amount=await page.evaluate(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth));
 assert.ok(amount<=2,'Unexpected document-level horizontal overflow at '+width+' px: '+amount);
}
async function assertAccessPage(page,width){
 await page.waitForURL('**/acceso.html');
 await page.locator('#authForm').waitFor({state:'visible'});
 await assertVisible(page.locator('#authTitle'),width+': independent access title');
 assert.equal(await page.locator('#projectHome,#app,#commercialSummary,#authModal').count(),0,'No brochure, inventory or modal on the access page');
 await assertNoPageOverflow(page,width);
}
async function returnToProject(page){
 await page.locator('.access-back').click();
 await page.waitForURL(ROOT+'/');
 await assertVisible(page.locator('#projectHome'),'Return link opens the public project');
 assert.equal(await page.locator('#app,#mapWrap,#commercialSummary').count(),0,'Public project has no inventory markup');
}
async function openPublicInventory(page){
 await page.locator('.hero-actions a[href="./inventario.html"]').click();
 await page.waitForURL(INVENTORY);
 await page.waitForFunction(()=>document.querySelector('#rolePill')?.textContent?.includes('Acceso público'));
 assert.equal(await page.locator('#projectHome,#projectGallery').count(),0,'Independent inventory does not load the brochure');
 await assertVisible(page.locator('#mapWrap'),'Public availability remains accessible without a session');
 assert.equal(page.context().pages().length,1,'Navigation uses the same tab');
}
async function publicViewport(browser,width){
 const context=await browser.newContext({viewport:{width,height:800},deviceScaleFactor:1});
 await mockApi(context);
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(INVENTORY,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#rolePill')?.textContent?.includes('Acceso público'),{timeout:12000});
  assert.equal(await page.locator('#projectHome,#projectGallery').count(),0,width+': independent availability page has no brochure');
  await assertVisible(page.locator('#headerAuthButton'),width+': top sign-in must always be visible');
  await assertHidden(page.locator('#headerLogoutButton'),width+': logged-out sign-out must be hidden');
  await assertNoPageOverflow(page,width);
  await assertHidden(page.locator('#commercialSummary'),'Public cannot see any commercial summary');
  assert.equal(await page.locator('#commercialSummary').evaluate(e=>e.hidden),true,'Public summary must be natively hidden');
  assert.equal(await page.locator('#kpiTotal').textContent(),'—','Public summary must not contain a total');
  assert.equal(await page.locator('#planOverlay [data-house]').count(),16,'Only available markers');
   if(width===1440){
    const pin=page.locator('#planOverlay .house-pin[data-house="A40"]');
    const marker=pin.locator('circle.house-marker');
    assert.equal(await marker.evaluate(e=>getComputedStyle(e).opacity),'0','2D markers hidden at rest');
    assert.equal(await pin.locator('.house-hit-area').count(),1,'Invisible lot-sized hit target');
    await pin.hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.house-pin[data-house="A40"] circle')).opacity==='1');
    await page.locator('#mapHeading').hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.house-pin[data-house="A40"] circle')).opacity==='0');
   }

   await page.waitForFunction(()=>document.getElementById('planImage').naturalWidth===2048);
   assert.equal(await page.locator('#planOverlay').getAttribute('viewBox'),'0 0 2048 875','Image and markers aligned');
   await page.locator('#modeIso').click();
   await page.waitForFunction(()=>document.querySelectorAll('#planOverlay .iso-house').length===125);
   assert.equal(await page.locator('#planOverlay .iso-block-label').count(),10,'All ten blocks labeled');
   assert.equal(await page.locator('#planOverlay [data-house="J05"]').getAttribute('aria-label'),'Casa J05','J05 has no public commercial status');
   assert.equal(await page.locator('#planOverlay .iso-house').evaluateAll(els=>new Set(els.map(e=>e.querySelector('polygon').getAttribute('fill'))).size),1,'All public volumes use one neutral color');
   await assertHidden(page.locator('.map-footer .legend'),'Public isometric view hides commercial legend');
   await page.locator('#planOverlay [data-house="J05"]').click();
   assert.equal(await page.locator('#detailNumber').textContent(),'J05');
   assert.equal(await page.locator('#detailContent .status-pill').count(),0,'No availability label after selection');
   await assertHidden(page.locator('#quickHouseCard'),'No commercial quick card on public isometric view');
   await page.locator('#modePlan').click();
   assert.equal(await page.locator('#planOverlay .house-pin').count(),16,'Return to 2D availability view');

  if(width<=700){
   const height=await page.locator('#mapWrap').evaluate(e=>e.getBoundingClientRect().height);
   assert.ok(height<=330,width+': map must have compact height: '+height);
   await assertVisible(page.locator('#mobileFiltersToggle'),width+': mobile filters toggle');
   await assertHidden(page.locator('#mapFilters'),width+': filters should start closed');
   await page.click('#mobileFiltersToggle');
   await assertVisible(page.locator('#mapFilters'),width+': tapping the filters should open them');
   await page.click('#mobileFiltersToggle');
   await assertHidden(page.locator('#mapFilters'),width+': filters should close');
   await page.locator('#planOverlay [data-house="A40"]').click();
   await assertVisible(page.locator('#quickHouseCard'),width+': tapping house should reveal compact info');
   await assertHidden(page.locator('#houseDetailPanel'),width+': full detail stays collapsed until requested');
   if(width===390){
    fs.mkdirSync('artifacts/responsive',{recursive:true});
    await page.screenshot({path:'artifacts/responsive/public-mobile-selected-390.png',fullPage:true});
   }
   assert.equal(await page.locator('#quickHouseId').textContent(),'Casa A40');
   assert.match(await page.locator('#quickPrice').textContent(),/Solo vendedores autorizados/,
    'Public users must not see house prices');
   const getWidth=()=>page.locator('#mapInner').evaluate(el=>el.getBoundingClientRect().width);
   const before=await getWidth();
   await page.locator('#zoomIn').click();
   await page.waitForTimeout(260);
   const after=await getWidth();
   assert.ok(after>before*1.09,width+': zoom in must enlarge map');
   assert.equal((await page.locator('#zoomLabel').textContent()).trim(),'120 %');
   await page.locator('#zoomOut').click();
   await page.waitForTimeout(260);
   assert.ok(Math.abs((await getWidth())-before)<4,width+': zoom out must reverse zoom in');
   await page.locator('#zoomOut').click();
   await page.waitForTimeout(260);
   assert.ok(await getWidth()<before,width+': zoom out must reduce map');
   await page.locator('#zoomFit').click();
   assert.equal((await page.locator('#zoomLabel').textContent()).trim(),'100 %');
   await page.locator('#quickDetailsButton').click();
   await assertVisible(page.locator('#houseDetailPanel'),width+': full detail still available');
   await assertNoPageOverflow(page,width);
  }
  if(width>=1100){
   await assertVisible(page.locator('#sidebar'),width+': desktop sidebar must be visible');
   await assertVisible(page.locator('#authButton'),width+': desktop sidebar sign-in must be visible');
   await assertHidden(page.locator('#menuToggle'),width+': desktop menu trigger must be hidden');
  }else{
   await assertVisible(page.locator('#menuToggle'),width+': drawer trigger must be visible');
   await assertHidden(page.locator('#sidebar'),width+': drawer must start closed');
   await page.click('#menuToggle');
   await page.locator('#sidebar').waitFor({state:'visible',timeout:4000});
   await assertVisible(page.locator('#sidebar'),width+': drawer must open');
   try{await page.locator('#authButton').waitFor({state:'visible',timeout:3000});}
   catch(error){
    const debug=await page.evaluate(()=>{
     const e=document.getElementById('authButton'),p=document.getElementById('sidebar');
     const st=getComputedStyle(e),ps=getComputedStyle(p);
     return{width:innerWidth,body:document.body.className,authClass:e.className,authDisplay:st.display,
       authVisibility:st.visibility,authBounds:e.getBoundingClientRect().toJSON(),
       sidebarDisplay:ps.display,sidebarVisibility:ps.visibility,sidebarTransform:ps.transform,
       sidebarScrollHeight:p.scrollHeight,sidebarHeight:p.clientHeight,aria:p.getAttribute('aria-hidden')};
    });
    console.log('DRAWER SIGN-IN DIAGNOSTIC',JSON.stringify(debug));
    throw error;
   }
   await assertVisible(page.locator('#authButton'),width+': drawer sign-in must be visible');
   assert.equal(await page.locator('#menuToggle').getAttribute('aria-expanded'),'true');
   await page.keyboard.press('Escape');
   await page.locator('#sidebar').waitFor({state:'hidden',timeout:4000});
   await assertHidden(page.locator('#sidebar'),width+': Escape must close the drawer');
   assert.equal(await page.locator('#menuToggle').getAttribute('aria-expanded'),'false');
   assert.equal(await page.evaluate(()=>document.activeElement?.id),'menuToggle',
     width+': focus must return to menu trigger');
   await page.click('#menuToggle');
   await page.click('#authButton');
   await assertAccessPage(page,width);
   await returnToProject(page);
   await openPublicInventory(page);
  }
  await page.click('#headerAuthButton');
  await assertAccessPage(page,width);
  if(width===1440||width===390){fs.mkdirSync('artifacts/responsive',{recursive:true});await page.screenshot({path:'artifacts/responsive/access-'+width+'.png',fullPage:true});}
  // A mocked login verifies the client controls without touching production auth.
  if(width===1024||width===390){
   await page.locator('#authEmail').fill('prueba@example.invalid');
   await page.locator('#authPassword').fill('example-password');
   await page.locator('#authSubmit').click();
   await page.waitForURL(INVENTORY);
   await page.waitForFunction(()=>!document.getElementById('headerLogoutButton').classList.contains('hidden'),{timeout:12000});
   await assertVisible(page.locator('#headerLogoutButton'),width+': logout must be available after login');
   await assertHidden(page.locator('#projectHome'),width+': successful login bypasses public project');
   await page.locator('#headerLogoutButton').click();
   await page.waitForURL(ROOT+'/');
   await assertVisible(page.locator('#projectHome'),width+': logout returns to commercial project');
   assert.equal(await page.locator('#app').count(),0,'No inventory on the project after logout');
   await openPublicInventory(page);
  }else{await returnToProject(page);await openPublicInventory(page);}
  if(width===1440||width===1024||width===390){
   fs.mkdirSync('artifacts/responsive',{recursive:true});
   await page.screenshot({path:'artifacts/responsive/public-'+width+'.png',fullPage:true});
  }
  assert.deepEqual(errors,[],width+': JavaScript errors');
  console.log('PASS public '+width+'px: navigation, session and no overflow');
 }finally{await context.close()}
}
async function advisorListPrivacy(browser,width){
 const context=await browser.newContext({viewport:{width,height:800},deviceScaleFactor:1});
 await mockApi(context,'asesor');
 await context.addInitScript(value=>localStorage.setItem('allegranza_public_session_v1',JSON.stringify(value)),session);
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(INVENTORY,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.getElementById('rolePill')?.textContent?.includes('Vendedor'),{timeout:12000});
  await assertHidden(page.locator('#projectHome'),'Seller bypasses project brochure');
  await assertHidden(page.locator('#listFilterField'),'Seller cannot see list filter');
  await assert.equal(await page.locator('#filterList option').count(),1,'Seller must not receive list filter options');
  await assertVisible(page.locator('#headerLogoutButton'),'Seller remains authenticated');
  const clickableHouse=width<=700?'A01':'A10'; // Keep the desktop test clear of floating zoom controls.
  await page.locator('#planOverlay [data-house="'+clickableHouse+'"]').click();
  const details=(await page.locator('#detailContent').textContent()).toUpperCase();
  assert.ok(!details.includes('LISTA COMERCIAL'), 'Seller property sheet cannot include commercial lists');
  assert.match(await page.locator('#detailContent').textContent(),/Precio comercial/,'Seller still sees price');
  if(width<=700){
   await assertVisible(page.locator('#quickHouseCard'),'Seller mobile preview visible');
   assert.match(await page.locator('#quickPrice').textContent(),/435\.000\.000/,'Seller still sees authorized price');
   await page.click('#menuToggle');
   await page.locator('[data-view="catalogo"]').waitFor({state:'visible'});
  }
  await page.locator('[data-view="catalogo"]').click();
  await assertVisible(page.locator('#catalogoView'),'Seller catalog visible');
  await assertHidden(page.locator('#catalogListHead'),'Seller catalog cannot show list column');
  assert.equal(await page.locator('#inventoryBody tr:first-child td').count(),5,'Seller catalog has five public/commercial columns');
  await assertHidden(page.locator('[data-view="mis"]'),'Seller cannot view nonavailable portfolio');
  await assertHidden(page.locator('#commercialSummary'),'Seller cannot see any commercial summary');
  assert.equal(await page.locator('#commercialSummary').evaluate(e=>e.hidden),true);
  assert.equal(await page.locator('#inventoryBody tr').count(),15,'Only available homes in seller catalog');
  await assertNoPageOverflow(page,width);
  assert.deepEqual(errors,[],'Seller browser JavaScript errors');
  console.log('PASS seller '+width+'px: no list filter, labels, or columns; authorized prices retained');
 }finally{await context.close()}
}

async function adminViewport(browser){
 const context=await browser.newContext({viewport:{width:900,height:800}});
 await mockApi(context,'admin');
 await context.addInitScript(value=>localStorage.setItem('allegranza_public_session_v1',JSON.stringify(value)),session);
 const page=await context.newPage(),errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 try{
  await page.goto(INVENTORY,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.getElementById('rolePill')?.textContent?.includes('Administrador'),{timeout:12000});
  await assertHidden(page.locator('#projectHome'),'Admin bypasses project brochure');
  await assertVisible(page.locator('#commercialSummary'),'Admin retains commercial summary');
  assert.equal(await page.locator('#kpiTotal').textContent(),'125');
  assert.equal(await page.locator('#planOverlay .house-pin[data-house="J05"]').count(),1,'J05 is a real admin inventory marker');
  await page.locator('#planOverlay .house-pin[data-house="J05"]').click();
  assert.match(await page.locator('#detailContent').textContent(),/108 m²/,'J05 corner typology');
  assert.match(await page.locator('#detailContent').textContent(),/No habilitada/,'J05 initially disabled');
  assert.match(await page.locator('#detailContent').textContent(),/ETAPA 1/,'J05 belongs to stage 1');
  await page.locator('#planOverlay .house-pin[data-house="D01"]').click();
  assert.match(await page.locator('#detailContent').textContent(),/4,5 – 5,5 años/,'Updated delivery estimate for stage 3');

  await assertVisible(page.locator('#headerLogoutButton'),'Admin sign-out in topbar');
  await assertHidden(page.locator('#listFilterField'),'Global pricing no longer filters by assigned list');
  assert.ok(await page.locator('#filterList option').count()>0,'Filter remains structurally available');
  // Administrator must see price in the mobile preview even before opening the full detail.
  await page.setViewportSize({width:390,height:800});
  await page.locator('#planOverlay [data-house="A01"]').click();
  await assertVisible(page.locator('#quickHouseCard'),'Admin mobile quick summary');
  assert.match(await page.locator('#quickPrice').textContent(),/435\.000\.000/,
    'Admin mobile quick summary should show the authorized commercial price');
  fs.mkdirSync('artifacts/responsive',{recursive:true});
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:'artifacts/responsive/admin-mobile-price-390.png',fullPage:true});
  await page.setViewportSize({width:900,height:800});
  await page.click('#menuToggle');
  await page.locator('[data-view="reservas"]').waitFor({state:'visible',timeout:4000});
  await assertVisible(page.locator('[data-view="reservas"]'),'Admin reservations in drawer');
  const logout=page.locator('#logoutButton');
  try{await logout.waitFor({state:'visible',timeout:4000});}
  catch(error){
   console.log('ADMIN DRAWER DIAGNOSTIC',JSON.stringify(await logout.evaluate(e=>{
    const p=e.closest('.sidebar'),b=e.closest('.side-bottom'),st=getComputedStyle(e);
    return {body:document.body.className,button:e.className,display:st.display,visibility:st.visibility,
      rect:e.getBoundingClientRect().toJSON(),sideRect:b.getBoundingClientRect().toJSON(),
      sidebarRect:p.getBoundingClientRect().toJSON(),sideScroll:p.scrollHeight,sidebarHeight:p.clientHeight};
   })));
   throw error;
  }
  await assertVisible(logout,'Admin sign-out in drawer');
  await page.click('[data-view="reservas"]');
  await assertVisible(page.locator('#reservasView'),'Admin navigation must open reservations');
  await page.locator('#sidebar').waitFor({state:'hidden',timeout:4000});
  await assertHidden(page.locator('#sidebar'),'Navigating must close the drawer');
  fs.mkdirSync('artifacts/responsive',{recursive:true});
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:'artifacts/responsive/admin-900.png',fullPage:true});
  await page.click('#menuToggle');
  await page.locator('[data-view="usuarios"]').click();
  await page.locator('.user-edit-name').click();
  await assertVisible(page.locator('#profileNameDialog'),'Admin name editor opens');
  await page.locator('#profileNameInput').fill('Nombre Apellido Actualizado');
  await Promise.all([
   page.waitForResponse(r=>r.url().includes('allegranza_set_profile_name')&&r.ok()),
   page.locator('#profileNameSave').click()
  ]);
  await page.locator('#profileNameDialog').waitFor({state:'hidden'});
  assert.match(await page.locator('#usersList .user-identity strong').textContent(),/Nombre Apellido Actualizado/);
  await assertNoPageOverflow(page,900);
  assert.deepEqual(errors,[],'Admin JavaScript errors');
  console.log('PASS admin 900px: role menu, reservations and logout');
 }finally{await context.close()}
}
async function fingerSwipe(page,x,y,dx,dy){
 const client=await page.context().newCDPSession(page);
 try{
  const point=(cx,cy)=>[{x:Math.round(cx),y:Math.round(cy),id:1}];
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:point(x,y)});
  for(let i=1;i<=12;i++){
   await client.send('Input.dispatchTouchEvent',{
    type:'touchMove',
    touchPoints:point(x+dx*i/12,y+dy*i/12)
   });
   await sleep(16);
  }
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }finally{await client.detach()}
 await page.waitForTimeout(400);
}
async function mobileScrollChaining(browser){
 const context=await browser.newContext({
  viewport:{width:390,height:760},deviceScaleFactor:1,
  isMobile:true,hasTouch:true
 });
 await mockApi(context);
 const page=await context.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(INVENTORY,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('#rolePill')?.textContent?.includes('Acceso público'),{timeout:12000});
  // Touch users can select a location even when the marker starts invisible.
   const touchPin=page.locator('#planOverlay .house-pin[data-house="A40"]');
   assert.equal(await touchPin.locator('circle').evaluate(e=>getComputedStyle(e).opacity),'0');
   await touchPin.tap();
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('.house-pin[data-house="A40"] circle')).opacity==='1');
   await assertVisible(page.locator('#quickHouseCard'),'Touch selection reveals house marker and summary');
   // The public view intentionally collapses full house details, so add a
  // test-only continuation section to verify document-scroll handoff.
  await page.evaluate(()=>{
   const continuation=document.createElement('div');
   continuation.id='scroll-chain-test-continuation';
   continuation.style.height='1000px';
   continuation.setAttribute('aria-hidden','true');
   document.getElementById('mainContent').appendChild(continuation);
  });
  for(const [mode,selector] of [['isometric','#modeIso'],['original','#modePlan']]){
   await page.locator(selector).click();
   const box=page.locator('#mapWrap');
   await page.evaluate(()=>{
     const e=document.getElementById('mapWrap');
     window.scrollTo({top:window.scrollY+e.getBoundingClientRect().top-170,behavior:'instant'});
   });
   await page.waitForTimeout(90);
   const bounds=await box.boundingBox();
   assert.ok(bounds&&bounds.y<760&&bounds.y+bounds.height>130,
     'Map must be visible for touch test, bounds='+JSON.stringify(bounds));
   const x=bounds.x+bounds.width*0.30,y=bounds.y+bounds.height*0.62;
   const before=await page.evaluate(()=>{
    const e=document.querySelector('#mapWrap');
    e.scrollTop=e.scrollHeight;
    return {
     scrollY:window.scrollY,
     maxPageScroll:document.documentElement.scrollHeight-innerHeight,
     overscrollY:getComputedStyle(e).overscrollBehaviorY,
     touchAction:getComputedStyle(e).touchAction
    };
   });
   assert.equal(before.overscrollY,'auto',mode+': vertical scroll must chain naturally');
   assert.ok(before.maxPageScroll-before.scrollY>70,mode+': space needed to test scrolling page');
   await fingerSwipe(page,x,y,0,-175);
   const after=await page.evaluate(()=>window.scrollY);
   assert.ok(after>before.scrollY+25,
    mode+': finger swipe at bottom of map must continue scrolling page, before='+before.scrollY+' after='+after);
   // Swipe down from the top edge to travel back up the page.
   await page.evaluate(()=>{
    const e=document.querySelector('#mapWrap');
    e.scrollTop=0;
   });
   const rect=await box.boundingBox();
   await fingerSwipe(page,rect.x+rect.width*.30,Math.min(690,rect.y+rect.height*.36),0,165);
   const afterDown=await page.evaluate(()=>window.scrollY);
   assert.ok(afterDown<after-25,mode+': finger swipe at top of map must scroll page upward');
   console.log('PASS touch '+mode+': scroll escapes both edges of map to page');
  }
  // Horizontal gesture must still pan the map rather than push the document.
  await page.locator('#modeIso').click();
  await page.locator('#mapWrap').scrollIntoViewIfNeeded();
  const b=await page.locator('#mapWrap').boundingBox();
  const beforeX=await page.evaluate(()=>{
   const el=document.getElementById('mapWrap');el.scrollLeft=0;return el.scrollLeft;
  });
  await fingerSwipe(page,b.x+b.width*.75,b.y+b.height*.48,-145,0);
  const afterX=await page.locator('#mapWrap').evaluate(el=>el.scrollLeft);
  assert.ok(afterX>beforeX+40,'Horizontal touch drag must still pan the housing map');
  assert.deepEqual(errors,[],'Touch scroll browser errors');
  console.log('PASS touch: horizontal map panning preserved');
 }finally{await context.close()}
}

async function partnerViewport(browser,width){
 const context=await browser.newContext({viewport:{width,height:800}});
 await mockApi(context,'socio');
 await context.addInitScript(value=>localStorage.setItem('allegranza_public_session_v1',JSON.stringify(value)),session);
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
 await page.goto(INVENTORY,{waitUntil:'domcontentloaded'});
 await page.locator('#sociosView').waitFor({state:'visible'});
 assert.match(await page.locator('#rolePill').textContent(),/Socio/);
 await assertHidden(page.locator('#projectHome'),'Partner bypasses project brochure');
 await assertVisible(page.locator('#commercialSummary'),'Partner retains commercial summary');
 assert.match(await page.locator('#partnerContent').textContent(),/Vendedor de prueba/);
 await assertHidden(page.locator('[data-view="usuarios"]'),'Partner cannot administer users');
 await assertHidden(page.locator('[data-view="reservas"]'),'Partner cannot manage reservations');
 await page.locator('#partnerFilter').click();
 await assertNoPageOverflow(page,width);
 const cleanup=await page.evaluate(()=>{document.getElementById('headerLogoutButton').click();return{hidden:document.getElementById('commercialSummary').hidden,total:document.getElementById('kpiTotal').textContent,partner:document.getElementById('partnerContent').textContent};});
 assert.deepEqual(cleanup,{hidden:true,total:'—',partner:''},'Commercial data clears synchronously on logout');
 await page.waitForURL(ROOT+'/');
 await assertVisible(page.locator('#projectHome'),'Logout returns to project');
 assert.equal(await page.locator('#app,#commercialSummary').count(),0);
 assert.deepEqual(errors,[]);
 console.log('PASS partner '+width+'px: executive dashboard, permissions and logout');
 }finally{await context.close();}
}
async function registrationFields(browser){
 const context=await browser.newContext({viewport:{width:390,height:760}});
 await mockApi(context);
 const page=await context.newPage();
 try{
 await page.goto(ROOT+'/',{waitUntil:'domcontentloaded'});
 await page.locator('#projectAuth').click();
 await assertAccessPage(page,390);
 await assertHidden(page.locator('#authWhatsapp'),'WhatsApp hidden on login');
 await page.locator('#authSwitch').click();
 await assertVisible(page.locator('#authWhatsapp'),'WhatsApp visible on signup');
 await assertVisible(page.locator('#authReferral'),'Referral visible on signup');
 assert.equal(await page.locator('#authWhatsapp').evaluate(e=>e.required),true);
 assert.equal(await page.locator('#authReferral').evaluate(e=>e.required),true);
 await page.locator('#authEmail').fill('prueba@example.invalid');
 await page.locator('#authName').fill('Usuario de prueba');
 await page.locator('#authWhatsapp').fill('+57 300 000 0000');
 await page.locator('#authReferral').fill('Ninguno');
 await page.locator('#authPassword').fill('example-password');
 await page.locator('.password-toggle').click();
 assert.equal(await page.locator('#authPassword').getAttribute('type'),'text');
 await page.locator('.password-toggle').click();
 assert.equal(await page.locator('#authPassword').getAttribute('type'),'password');
 await page.locator('#authSubmit').click();
 await page.locator('#authNotice').waitFor({state:'visible'});
 assert.match(await page.locator('#authNotice').textContent(),/Confirma el enlace/);
 await assertHidden(page.locator('#authReferral'),'Referral hidden on login');
 assert.equal(new URL(page.url()).pathname,'/acceso.html','Registration stays on access page until confirmation');
 await assertNoPageOverflow(page,390);
 console.log('PASS signup: required registration fields, visibility and email confirmation notice');
 }finally{await context.close();}
}
async function projectLanding(browser,width){
 const context=await browser.newContext({viewport:{width,height:800},reducedMotion:'reduce'});
 await mockApi(context);
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const requests=[];page.on('request',r=>requests.push(r.url()));
 try{
  await page.goto(ROOT+'/',{waitUntil:'networkidle'});
  await assertVisible(page.locator('#projectAuth'),'Public sign-in visible in the first screen');
  assert.equal(await page.locator('#app,#mapWrap,#commercialSummary,#sidebar').count(),0,'Project landing contains no inventory component');
  assert.ok(!requests.some(url=>!url.endsWith('/rpc/allegranza_site_status')&&/supabase\.co|\/app\.js|\/assets\/lots\.json/.test(url)),'Home must not load private inventory or unrelated Supabase data');
  await assertNoPageOverflow(page,width);
  await page.locator('#projectAuth').click();
  await assertAccessPage(page,width);
  await returnToProject(page);
  await page.locator('[data-gallery="all"]').click();
  await assertVisible(page.locator('#projectGallery'),'Gallery opens');
  assert.equal(await page.locator('#galleryCount').textContent(),'01 / 27');
  for(let i=0;i<27;i++){
   await page.waitForFunction(()=>{const img=document.getElementById('galleryImage');return img.complete&&img.naturalWidth>0;});
   await page.locator('#galleryNext').click();
  }
  assert.equal(await page.locator('#galleryCount').textContent(),'01 / 27');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('#galleryCount').textContent(),'27 / 27');
  await page.keyboard.press('Escape');
  await assertHidden(page.locator('#projectGallery'),'Gallery closes by keyboard');
  await assertNoPageOverflow(page,width);
  for(const image of await page.locator('.project-home img').all()){
   await image.scrollIntoViewIfNeeded();
   await image.evaluate(async el=>{await el.decode();});
  }
  await page.evaluate(()=>window.scrollTo(0,0));
  fs.mkdirSync('artifacts/responsive',{recursive:true});
  await page.screenshot({path:'artifacts/responsive/project-landing-'+width+'.png',fullPage:true});
  await openPublicInventory(page);
  await assertHidden(page.locator('#commercialSummary'),'Public map has no commercial summary');
  if(width<=1099){await page.locator('#menuToggle').click();await page.locator('#sidebar').waitFor({state:'visible'});}
  await page.locator('.project-back-link').click();
  await page.waitForURL(ROOT+'/');
  await assertVisible(page.locator('#projectHome'),'Map back link restores brochure');
  assert.equal(await page.locator('#app').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS editorial landing '+width+'px: no inventory data loaded, independent map and access, 27 renders');
 }finally{await context.close();}
}
async function accessRoleFlow(browser,role,expected){
 const context=await browser.newContext({viewport:{width:1280,height:800}});
 await mockApi(context,role);
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(ROOT+'/acceso.html',{waitUntil:'domcontentloaded'});
  await assertAccessPage(page,1280);
  await page.locator('#authEmail').fill('prueba@example.invalid');
  await page.locator('#authPassword').fill('example-password');
  await page.locator('#authSubmit').click();
  await page.waitForURL(INVENTORY);
  await page.waitForFunction(label=>document.getElementById('rolePill')?.textContent?.includes(label),expected);
  await assertHidden(page.locator('#projectHome'),'Authenticated users go straight to normal panel');
  await assertVisible(page.locator('#headerLogoutButton'),'Logout available after independent sign-in');
  if(role==='socio')await page.locator('#sociosView').waitFor({state:'visible'});
  else await page.locator('#planoView').waitFor({state:'visible'});
  if(role==='asesor')await assertHidden(page.locator('#commercialSummary'),'Seller summary hidden');
  else await assertVisible(page.locator('#commercialSummary'),'Authorized summary preserved');
  await page.locator('#headerLogoutButton').click();
  await page.waitForURL(ROOT+'/');
  await assertVisible(page.locator('#projectHome'),'Logout restores public project');
  assert.equal(await page.locator('#app,#commercialSummary').count(),0,'No private panel on public project after logout');
  assert.equal(await page.evaluate(()=>localStorage.getItem('allegranza_public_session_v1')),null);
  await openPublicInventory(page);
  await assertHidden(page.locator('#commercialSummary'),'Summary hidden on public inventory after logout');
  assert.deepEqual(errors,[]);
  console.log('PASS independent sign-in for '+role+': role dashboard and logout');
 }finally{await context.close();}
}
async function accessInvalidCredentials(browser){
 const context=await browser.newContext({viewport:{width:390,height:760}});
 await mockApi(context);
 await context.route('**/auth/v1/token?grant_type=password',route=>route.fulfill({status:400,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({error_description:'Credenciales incorrectas'})}));
 const page=await context.newPage();
 try{
  await page.goto(ROOT+'/acceso.html',{waitUntil:'domcontentloaded'});
  await page.locator('#authEmail').fill('incorrecto@example.invalid');
  await page.locator('#authPassword').fill('invalid-password');
  await page.locator('#authSubmit').click();
  await page.locator('#authError').waitFor({state:'visible'});
  assert.match(await page.locator('#authError').textContent(),/Credenciales incorrectas/);
  assert.equal(new URL(page.url()).pathname,'/acceso.html');
  assert.equal(await page.evaluate(()=>localStorage.getItem('allegranza_public_session_v1')),null);
  console.log('PASS independent sign-in rejects bad credentials without opening inventory');
 }finally{await context.close();}
}
async function legacyCallbackRoutes(browser){
 const context=await browser.newContext({viewport:{width:1280,height:800}});
 await mockApi(context,'asesor');
 const page=await context.newPage();
 try{
  await page.goto(ROOT+'/#access_token=test-access-token&refresh_token=test-refresh-token&expires_in=3600&type=invite');
  await page.waitForURL(INVENTORY);
  await page.locator('#passwordModal').waitFor({state:'visible'});
  await assertHidden(page.locator('#commercialSummary'),'Invited advisor retains restricted view');
  assert.equal(new URL(page.url()).hash,'','Sensitive callback fragment cleared by inventory');
  await page.locator('#newPassword').fill('example-password');
  await page.locator('#passwordSubmit').click();
  await page.locator('#passwordModal').waitFor({state:'hidden'});
  await page.locator('#headerLogoutButton').click();
  await page.waitForURL(ROOT+'/');
  await page.goto(ROOT+'/#app');
  await page.waitForURL(INVENTORY);
  await page.waitForFunction(()=>document.querySelector('#rolePill')?.textContent?.includes('Acceso público'));
  console.log('PASS legacy links: email invitation callback, password setup and old public map anchor');
 }finally{await context.close();}
}
async function coldPublicSummary(browser){
 const context=await browser.newContext({javaScriptEnabled:false,viewport:{width:1280,height:800}});
 try{
  await context.route('**/*.css*',route=>route.abort());
  const page=await context.newPage();await page.goto(ROOT+'/',{waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('#app,#commercialSummary,#mapWrap').count(),0,'Even without CSS and JavaScript the landing contains no inventory');
  await page.goto(INVENTORY,{waitUntil:'domcontentloaded'});
  await assertHidden(page.locator('#commercialSummary'),'Summary hidden even before JS or external CSS loads');
  assert.equal(await page.locator('#kpiTotal').textContent(),'—');
  console.log('PASS public summary fail-closed HTML');
 }finally{await context.close();}
}
async function tour(browser,width){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
 await mockApi(context);
 try{
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(ROOT+'/assets/experiencia.html?casa=J05#habitar');
  await page.waitForSelector('.lot-marker.selected',{state:'attached',timeout:8000});
  assert.equal(await page.locator('.lot-marker').count(),125);
  assert.equal(await page.locator('#lotTitle').textContent(),'Casa J05');
  assert.equal(await page.locator('#floorImage').getAttribute('src'),'./assets/experience/esq-1.webp');
  await page.locator('[data-floor="2"]').click();
  await page.locator('.floor-pin[aria-label="Ver Baño"]').click();
  assert.equal(await page.locator('#roomTitle').textContent(),'Baño');
  await page.locator('#modelMode').click();
  await page.waitForFunction(()=>!document.getElementById('modelView').hidden || document.getElementById('modelStatus').textContent.includes('no disponible'));
  if(await page.locator('#modelView').isVisible()){
   assert.equal(await page.locator('#tags button').count(),10);
   await page.locator('#rightTurn').click();
   await page.locator('#flatMode').click();
   assert.equal(await page.locator('#lotTitle').textContent(),'Casa J05');
  }
  assert.ok(await page.locator('#mapViewport').isVisible());
  await page.locator('#blockSelect').selectOption('J');
  await page.locator('#lotSelect').selectOption('J04');
  await page.locator('#visitLot').click();
  assert.equal(await page.locator('#floorImage').getAttribute('src'),'./assets/experience/med-1.webp');
  await page.locator('#amenities button').nth(4).click();
  assert.equal(await page.locator('#amenityTitle').textContent(),'Gimnasio');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Tour fits screen '+width);
  assert.deepEqual(errors,[]);
  console.log('PASS interactive tour',width);
 }finally{await context.close();}
}
async function homeScroll(browser,width){
 const mobile=width===390;
 const context=await browser.newContext({viewport:{width,height:760},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
 await mockApi(context);
 try{
  const page=await context.newPage();
  await page.goto(ROOT+'/');
  await page.waitForSelector('#mapMarkers button',{state:'attached'});
  assert.equal(await page.locator('#mapMarkers button').count(),125);
  await page.locator('#zoomIn').click();
  await page.locator('#zoomIn').click();
  for(const direction of [1,-1]){
   console.log("Home scroll test",width,direction);
   const start=await page.locator('#mapViewport').evaluate((el,d)=>{
    el.scrollIntoView({block:'center',behavior:'instant'});
    el.scrollTop=d>0?el.scrollHeight:0;
    return window.scrollY;
   },direction);
   await sleep(120);
   if(mobile)await fingerSwipe(page,width/2,380,0,-direction*135);
   else{await page.mouse.move(width/2,380);await page.mouse.wheel(0,direction*220);}
   await page.waitForFunction(({start,direction})=>(scrollY-start)*direction>25,{start,direction},{timeout:4000});
  }
  console.log('PASS home map scroll both edges',width);
 }finally{await context.close()}
}
async function maintenanceScreen(browser){
 const context=await browser.newContext({viewport:{width:1200,height:800}});
 const site={maintenance:true,superadmin:false};
 await mockApi(context,'admin',site);
 const page=await context.newPage();
 try{
  for(const path of ['/','/inventario.html','/acceso.html','/assets/experiencia.html?casa=J05']){
   await page.goto(ROOT+path);
   await page.locator('#maintenanceScreen').waitFor({state:'visible',timeout:5000});
   assert.equal(await page.locator('#projectHome:visible,#app:visible,#authForm:visible').count(),0);
  }
  await page.locator('#maintenanceScreen a').click();
  await page.locator('#authForm').waitFor({state:'visible'});
  assert.equal(await page.locator('#authSwitch').isVisible(),false);
  await page.evaluate(value=>localStorage.setItem('allegranza_public_session_v1',JSON.stringify(value)),session);
  await page.goto(INVENTORY);
  await page.locator('#maintenanceScreen').waitFor({state:'visible'});
  site.superadmin=true;
  await page.reload();
  await page.locator('[data-view="usuarios"]').click();
  await page.locator('#siteToggle').uncheck();
  await page.waitForFunction(()=>document.querySelector('#siteState').textContent.includes('abierto'));
  assert.equal(site.maintenance,false);
  await page.locator('#siteToggle').check();
  await page.waitForFunction(()=>document.querySelector('#siteState').textContent.includes('Solo tú'));
  assert.equal(site.maintenance,true);
  console.log('PASS maintenance access and superadmin switch');
 }finally{await context.close()}
}
async function houseTour(browser,width,offline3D=false){
 const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
 await mockApi(context);
 if(offline3D)await context.addInitScript(()=>{
  const original=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(kind,...rest){
   return kind.startsWith('webgl')?null:original.call(this,kind,...rest);
  };
 });
 try{
  const page=await context.newPage();
  await page.goto(ROOT+'/?casa=J05#explorar');
  await page.click('#visitLot');
  await page.waitForFunction(()=>document.querySelector('#houseMode').disabled || document.querySelector('#housePins button'));
  if(offline3D){
   assert.ok(await page.isDisabled('#houseMode'));
   assert.ok(await page.isVisible('#roomShell'));
   await page.click('#roomNext');
   assert.equal(await page.innerText('#roomTitle'),'Sala y comedor');
  }else{
   assert.ok(await page.isVisible('#houseCanvas'));
   assert.match(await page.innerText('#houseStatus'),/J05.*Esquinera/);
   await page.click('[data-level="2"]');
   await page.click('#houseRight');await page.click('#houseIn');await page.click('#houseTop');
   await page.click('#housePins button[aria-label="Ver Baño"]');
   assert.equal(await page.innerText('#roomTitle'),'Baño');
   await page.click('#houseMode');await page.click('[data-type="med"]');
   await page.click('#houseReset');await page.click('[data-floor="1"]');
   await page.click('#housePins button[aria-label="Ver Cocina"]');
   assert.equal(await page.innerText('#roomTitle'),'Cocina');
   assert.equal(await page.getAttribute('#floorImage','src'),'./assets/experience/med-1.webp');
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  console.log('PASS house tour',width,offline3D?'fallback':'3D');
 }finally{await context.close()}
}
async function staticCover(browser,width){
 const context=await browser.newContext({viewport:{width,height:800},reducedMotion:'no-preference'});
 await mockApi(context);
 try{
  const page=await context.newPage(), motion=[];
  page.on('request',r=>{
   if(/\/(flight-grid\.webp|(?:flight-wide|flight-portrait|orbit)\.mp4)/.test(r.url()))motion.push(r.url());
  });
  await page.goto(ROOT+'/');
  await page.waitForSelector('.lot-marker',{state:'attached'});
  const poster=page.locator('#flightPoster');
  await poster.evaluate(img=>img.decode());
  const src=await poster.evaluate(img=>img.currentSrc);
  assert.ok(src.endsWith(width===390?'flight-portrait.webp':'flight-wide.webp'));
  assert.equal(await page.locator('.flight-visual canvas,.flight-visual video').count(),0);
  for(const top of [80,200,920,0]){
   await page.evaluate(top=>window.scrollTo({top,behavior:'instant'}),top);
   await page.waitForFunction(top=>document.querySelector('#nav').classList.contains('solid')===(top>45)
     && document.querySelector('#descubrir').classList.contains('travelling')===(top>144),top);
   assert.equal(await poster.evaluate(img=>img.currentSrc),src);
   if(top===920)assert.ok((await page.locator('#llegar').boundingBox()).y<800);
  }
  assert.deepEqual(motion,[]);
  console.log('PASS static aerial cover and scroll transitions',width);
 }finally{await context.close()}
}
async function main(){
 const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1'],{stdio:'ignore'});
 let browser;
 try{
  await waitServer();
  browser=await chromium.launch({headless:true});
  await houseTour(browser,390);
  await houseTour(browser,1440);
  await houseTour(browser,390,true);
  await staticCover(browser,1440);
  await staticCover(browser,390);
  await maintenanceScreen(browser);
  await homeScroll(browser,390);
  await homeScroll(browser,1440);
  await tour(browser,390);
  await tour(browser,1440);
  await coldPublicSummary(browser);
  await legacyCallbackRoutes(browser);
  for(const width of [1920,1440,1200,1100,1099,1024,900,768,540,390,320]){
   await publicViewport(browser,width);
  }
  await projectLanding(browser,1440);
  await projectLanding(browser,390);
  await registrationFields(browser);
  await accessInvalidCredentials(browser);
  await accessRoleFlow(browser,'admin','Administrador');
  await accessRoleFlow(browser,'asesor','Vendedor');
  await accessRoleFlow(browser,'socio','Socio');
  await adminViewport(browser);
  await advisorListPrivacy(browser,390);
  await advisorListPrivacy(browser,1200);
  await partnerViewport(browser,390);
  await partnerViewport(browser,1440);
  await mobileScrollChaining(browser);
  console.log('PASS responsive suite: 12 viewport scenarios plus real mobile touch scroll chaining');
 }finally{
  if(browser)await browser.close();
  server.kill('SIGTERM');
 }
}
main().catch(e=>{console.error(e);process.exitCode=1});

