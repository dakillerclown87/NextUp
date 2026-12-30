const {chromium}=require('playwright'),{spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
(async()=>{const root=path.resolve(__dirname,'..'),home=fs.mkdtempSync(path.join(os.tmpdir(),'nextup-design-'));let browser,proc;
try{proc=spawn('python3',['-u','tools/test_nextup_host.py','--redesign-fixture'],{cwd:root,env:{...process.env,NEXTUP_HOME:home}});const url=await new Promise((resolve,reject)=>{let out='',err='';const timer=setTimeout(()=>reject(Error(err||'startup timeout')),12000);proc.stderr.on('data',d=>err+=d);proc.stdout.on('data',d=>{out+=d;const m=out.match(/Dashboard URL: (http[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});proc.on('exit',c=>{clearTimeout(timer);reject(Error(err+' exit '+c))})});
browser=await chromium.launch({executablePath:process.env.NEXTUP_TEST_CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});const page=await browser.newPage({viewport:{width:1168,height:784}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await page.route('https://preview.invalid/**',r=>{const n=Number((r.request().url().match(/art(\d)/)||[])[1]||0),colors=[['#24204f','#ef77b0'],['#162145','#35b9c5'],['#593247','#fbc574'],['#201b48','#8f77df']][n%4];return r.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360"><defs><linearGradient id="g" x2=".7" y2="1"><stop stop-color="${colors[0]}"/><stop offset="1" stop-color="${colors[1]}"/></linearGradient><radialGradient id="sun"><stop stop-color="#fff2db"/><stop offset="1" stop-color="${colors[1]}"/></radialGradient></defs><rect width="360" height="360" fill="url(#g)"/><circle cx="180" cy="138" r="65" fill="url(#sun)"/><path d="M0 235 75 172 190 279 273 182 360 226V360H0Z" fill="${colors[0]}"/><path d="M0 298 80 229 162 300 232 231 360 290V360H0Z" fill="#101723"/><text x="24" y="32" font-family="sans-serif" fill="white" font-size="10" letter-spacing="6">NIGHT SESSIONS</text><text x="24" y="334" font-family="sans-serif" fill="white" font-size="12" letter-spacing="3">NEXTUP / ${String(n+1).padStart(2,'0')}</text></svg>`})});
await page.goto(url);await page.locator('.listening-card h2').waitFor();
await page.emulateMedia({reducedMotion:'reduce'});
page.setDefaultTimeout(7500);
// A first-run guide must tolerate normal state refreshes, then stay dismissed.
const setup=page.locator('#setup[open]'),nextStep=setup.locator('[data-go=next]');
await setup.waitFor();
await setup.locator('#setup-mode').selectOption('youtube');
await nextStep.click();
await setup.locator('#setup-youtube_api_key').waitFor();
assert.equal(await page.locator('#search-form [name=provider]').inputValue(),'youtube');
await setup.locator('[data-go=back]').click();
await setup.locator('#setup-mode').selectOption('mixed');
await nextStep.click();
const client=setup.locator('#setup-spotify_client_id');
await client.fill('masked-fixture');
await page.evaluate(()=>refresh(false));
assert.equal(await client.inputValue(),'masked-fixture');
assert.equal(await client.getAttribute('type'),'password');
await client.fill('');
await nextStep.click();
await setup.locator('#setup-youtube_api_key').waitFor();
await nextStep.click();
await setup.locator('#setup-channel').waitFor();
await nextStep.click();
await setup.locator('#setup-command').waitFor();
await nextStep.click();
await setup.waitFor({state:'detached'});
await page.reload();await page.locator('.listening-card h2').waitFor();
assert.equal(await setup.count(),0);
const waitLabel=await page.evaluate(()=>{
  state.spotify_limit={seconds:125,manual:false,quota:false};syncSetup();
  return document.querySelector('#spotify-wait').innerText;
});
assert.match(waitLabel,/00:02:05/);
await page.evaluate(()=>refresh(false));
assert.equal(await page.locator('#spotify-wait').isVisible(),false);
await page.locator('#full-toggle').click();
await page.waitForFunction(()=>document.body.dataset.compact==='false');
const support=page.locator('#support-project');assert.equal(await support.getAttribute('href'),'https://ko-fi.com/nextupplus');assert.equal(await support.getAttribute('target'),'_blank');assert.equal(await page.locator('.support-caption').innerText(),'support the project');
await page.context().route('https://ko-fi.com/nextupplus',r=>r.fulfill({body:'Support-page test fixture'}));const pop=page.waitForEvent('popup');await support.click();const supportPage=await pop;await supportPage.waitForLoadState();assert.equal(supportPage.url(),'https://ko-fi.com/nextupplus');await supportPage.close();

const api=(op,data)=>page.evaluate(async({op,data})=>{const r=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json','X-NextUp-Key':sessionStorage.getItem('nextup-key')},body:JSON.stringify(data)});if(!r.ok)throw Error(await r.text());return r.json()},{op,data});
let ytScenario={};
await page.route('**/api/state',async route=>{const response=await route.fetch(),data=await response.json();data.settings.youtube_player_mode=ytScenario.mode||data.settings.youtube_player_mode;Object.assign(data.connections,ytScenario.connections||{});await route.fulfill({response,json:data});});
const yt=page.locator('[data-service=youtube]');
for(const scenario of [
 {mode:'embedded',connections:{youtube_player:false,chrome_connected:true},label:'Player closed',connected:false},
 {mode:'embedded',connections:{youtube_player:true,chrome_connected:false},label:'Connected',connected:true},
 {mode:'chrome',connections:{youtube_player:false,chrome_connected:false,chrome_paired:false},label:'Not paired',connected:false},
 {mode:'chrome',connections:{youtube_player:false,chrome_connected:false,chrome_paired:true},label:'Offline',connected:false},
 {mode:'chrome',connections:{youtube_player:false,chrome_connected:true},label:'Waiting for tab',connected:false},
 {mode:'chrome',connections:{youtube_player:true,chrome_connected:true},label:'Connected',connected:true},
 {mode:'chrome',connections:{youtube_player:true,chrome_connected:false,chrome_paired:true},label:'Offline',connected:false}
]){ytScenario=scenario;await page.evaluate(()=>refresh(false));assert.equal(await yt.locator('small').innerText(),scenario.label);assert.equal(await yt.getAttribute('data-connected'),String(scenario.connected));}
await yt.click();await page.locator('#youtube-integration').waitFor();assert.equal(await page.locator('#settings-page').inputValue(),'connections');assert(await page.locator('#youtube-integration').isVisible());
await page.unroute('**/api/state');await page.evaluate(()=>refresh(false));
const pollPicker=page.locator('#spotify-poll-mode');
assert.equal(await pollPicker.inputValue(),'balanced');
for(const mode of ['saver','performance','balanced']){
  await pollPicker.selectOption(mode);
  await page.waitForFunction(value=>state.settings.spotify_poll_mode===value && !document.querySelector('#spotify-poll-mode').disabled,mode);
  assert.equal((await page.evaluate(()=>api('state'))).settings.spotify_poll_mode,mode);
}
await page.locator('#navigation [data-nav=home]').click();
await api('settings',{compact_mode:false});await page.waitForFunction(()=>document.body.dataset.compact==='false');
await page.waitForFunction(()=>document.querySelector('#version').textContent.length>2);assert.equal(await page.evaluate(()=>scrollY),0);await page.screenshot({path:path.join(root,'build/NextUp-Redesign-Preview.png'),fullPage:false});
assert(await page.locator('#upcoming-panel').evaluate(e=>e.getBoundingClientRect().top)>=await page.locator('#live-player').evaluate(e=>e.getBoundingClientRect().bottom));
await page.locator('[data-play=pause]').click();await page.locator('[data-play=resume]').waitFor();await page.locator('[data-play=resume]').click();await page.locator('[data-play=pause]').waitFor();
const initial=await page.locator('.request-card').evaluateAll(es=>es.map(e=>e.dataset.queueId));await page.locator('.request-card').nth(2).dragTo(page.locator('.request-card').nth(0));await page.waitForFunction(id=>document.querySelector('.request-card')?.dataset.queueId===id,initial[2]);
await page.locator('#menu-toggle').click();await page.waitForFunction(()=>document.body.classList.contains('sidebar-collapsed'));await page.locator('#menu-toggle').click();await page.waitForFunction(()=>!document.body.classList.contains('sidebar-collapsed'));
await page.locator('[data-nav=rewards]').click();await page.locator('[name=points_enabled]').check();await page.locator('#load-rewards').click();await page.locator('#reward-picker').selectOption('fixture-reward');assert.match(await page.locator('#reward-help').innerText(),/Twitch-created/);await page.getByRole('button',{name:'Save reward settings'}).click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Reward settings saved'));
await page.reload();await page.locator('[data-nav=rewards]').click();assert.equal(await page.locator('#reward-picker').inputValue(),'fixture-reward');
await page.locator('details.panel summary').click();await page.locator('#new-reward-title').fill('SongRequest');await page.locator('#new-reward-cost').fill('750');await page.locator('#create-reward').click();await page.waitForFunction(()=>document.querySelector('#reward-picker').value==='new-reward');assert.match(await page.locator('#reward-help').innerText(),/automatically/);assert.match(await page.locator('#reward-picker option:checked').innerText(),/SongRequest/);
await page.screenshot({path:path.join(root,'build/NextUp-Rewards-Preview.png')});
await page.locator('#navigation [data-nav=settings]').click();
assert.equal(await page.locator('#navigation button').count(),7);
assert.equal(await page.locator('.brand-icon').getAttribute('src'),'/static/nextup-icon.png');
assert.equal(await page.locator('#settings-page option[value=cloud]').count(),0);
for(const section of ['connections','rules','diagnostics','updates','settings']){
 await page.locator('#settings-page').selectOption(section);
 await page.waitForFunction(s=>document.querySelector('#view').dataset.view===s,section);
 assert(await page.locator('#settings-page').isVisible());
 assert.equal(await page.locator('#navigation [data-nav=settings]').getAttribute('aria-current'),'page');
}
await page.locator('#settings-page').selectOption('rules');await page.locator('#points-viewer-preset').click();assert.equal(await page.locator('[name="viewer.request_method"]').inputValue(),'points');assert.equal(await page.locator('[name="tier2.request_method"]').inputValue(),'both');await page.locator('[name="tier3.request_method"]').selectOption('chat');await page.getByRole('button',{name:'Save request rules',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Request rules saved'));await page.reload();await page.locator('#navigation [data-nav=settings]').click();await page.locator('#settings-page').selectOption('rules');assert.equal(await page.locator('[name="viewer.request_method"]').inputValue(),'points');assert.equal(await page.locator('[name="tier3.request_method"]').inputValue(),'chat');await page.screenshot({path:path.join(root,'build/NextUp-Request-Access-Preview.png')});await page.locator('#settings-page').selectOption('settings');
await page.screenshot({path:path.join(root,'build/NextUp-Settings-Preview.png')});
await page.locator('[data-hex=accent]').fill('#20e0b4');await page.getByRole('button',{name:'Save colors'}).click();await page.waitForFunction(()=>document.body.style.getPropertyValue('--accent')==='#20e0b4');await page.locator('#reset-colors').click();await page.waitForFunction(()=>document.body.style.getPropertyValue('--accent')==='');
await page.locator('#navigation [data-nav=home]').click();await page.locator('#compact-toggle').click();await page.setViewportSize({width:820,height:600});await page.waitForFunction(()=>document.body.dataset.compact==='true');
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.equal(await page.locator('#compact-toggle').getAttribute('aria-pressed'),'true');assert(await page.locator('.listening-card').evaluate(el=>el.offsetHeight<180));await page.evaluate(()=>scrollTo(0,0));assert(await page.evaluate(()=>document.querySelector('#navigation [data-nav=settings]').getBoundingClientRect().bottom<=document.querySelector('#navigation').getBoundingClientRect().bottom+1));await page.screenshot({path:path.join(root,'build/NextUp-Compact-Preview.png'),fullPage:false});
await page.setViewportSize({width:640,height:460});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('#menu-toggle').click();await page.locator('#menu-toggle').click();await page.locator('#navigation [data-nav=queue]').click();await page.locator('#allow-explicit').waitFor();
await page.locator('#theme').uncheck();await page.waitForFunction(()=>document.body.dataset.theme==='light');await page.screenshot({path:path.join(root,'build/NextUp-Light-Preview.png'),fullPage:false});
await page.locator('#navigation [data-nav=settings]').click();
await page.locator('#settings-page').selectOption('updates');
assert.equal(await page.locator('#update-mode').inputValue(),'notify');
await page.locator('#check-update').click();
await page.locator('#stage-update').waitFor();
assert.equal(await page.locator('#release-notes').textContent(),'Fixture release notes');
await page.locator('#navigation [data-nav=home]').click();
await page.locator('#update-toast [data-update=later]').click();
await page.evaluate(()=>refresh(false));
assert.equal(await page.locator('#update-toast').isVisible(),false);
await page.reload();
await page.locator('#update-toast [data-update=stage]').click();
await page.locator('#update-toast').getByText('Update ready').waitFor();
await page.locator('#update-toast [data-nav=updates]').click();
assert(await page.locator('#restart-update').isDisabled());
assert.match(await page.locator('#update-state').textContent(),/verified/);
await page.locator('#update-mode').selectOption('automatic');
await page.waitForFunction(()=>state.settings.update_mode==='automatic');
await page.reload();
await page.locator('#navigation [data-nav=settings]').click();
await page.locator('#settings-page').selectOption('updates');
assert.equal(await page.locator('#update-mode').inputValue(),'automatic');
assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
console.log('PASS: update notification, Later, verified stage during playback, restart guard and preference persistence.');
assert.deepEqual(errors,[]);console.log('PASS: player controls, stacked queue, drag reorder, menu expand/collapse, rewards settings, custom colors, compact 820x600 and minimum 640x460, light theme.');
}finally{if(browser)await browser.close();if(proc){proc.kill('SIGINT');await new Promise(r=>{proc.once('exit',r);setTimeout(r,1200)})}fs.rmSync(home,{recursive:true,force:true})}})().catch(e=>{console.error(e);process.exitCode=1});
