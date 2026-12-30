'use strict';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let key=location.hash.slice(1)||sessionStorage.getItem('nextup-key')||'';if(key){sessionStorage.setItem('nextup-key',key);history.replaceState(null,'',location.pathname)}
let playbackPending=false,songPending=false;
const songDraft={text:'',provider:'spotify'};
let songMessage='',songError=false;
let state,view=location.pathname==='/popout'?'popout':'home',searchResults=[],playlistResults=[];
const pages={settings:['⚙','Settings','Make NextUp yours','Colors, layout, and compact controls.'],popout:['▣','Popout','Your listening room','Player, queue, and playlists in one window.'],rewards:['◇','Rewards','Channel-point rewards','Give your community a say in what plays next.'],home:['▷','Home','Now Playing','Your music. Your community.'],queue:['≡','Queue','The request queue','Review, reorder, and keep the music moving.'],playlists:['♫','Playlists','Playlist playback','Save a YouTube playlist or browse Spotify tracks.'],rules:['◇','Requests','A queue that plays by your rules','Limits apply to both chat commands and channel points.'],commands:['/','Commands','Make it sound like your channel','Customize requests, queue controls, and custom replies.'],connections:['↗','Integrations','Bring your accounts together','Official sign-in. Your passwords stay with the provider.'],widgets:['▣','Stream widgets','Let chat see what’s playing','Separate now-playing and upcoming-queue overlays.'],diagnostics:['⌕','Diagnostics','A little clarity when things break','Local event log and a built-in error-pattern analyzer.'],updates:['↓','Updates','Keep the good stuff coming','Optional, verified updates. Your settings stay with you.']};
const settingsSections={settings:'Appearance',connections:'Integrations',rules:'Requests',diagnostics:'Diagnostics',updates:'Updates'};
function settingsMenu(){return `<div class="settings-navigation"><label for="settings-page">Settings section</label><select id="settings-page" aria-label="Settings section">${Object.entries(settingsSections).map(([id,label])=>`<option value="${id}" ${view===id?'selected':''}>${label}</option>`).join('')}</select></div>`;}

let noticeSource='';
let noticeTimer;
function notice(text,error=false,source=''){
 clearTimeout(noticeTimer);
 noticeSource=source;
 $('#notice').textContent=text;
 $('#notice').classList.toggle('error',error);
 if(text&&!error&&!source)noticeTimer=setTimeout(()=>notice(''),4500);
}
function syncPlaybackNotice(){if(noticeSource!=='playback'||playbackPending)return;const p=state?.playback;if(!p)return;if(p.error)notice(p.error,true,'playback');else if(!p.busy&&!p.failed_item)notice('');}
async function runPlayback(action){
 if(playbackPending||state.playback.busy){notice('Playback is already changing. This click was not queued.');return;}
 playbackPending=true;syncPlaybackButtons();
 // The live status/controls already confirm success. A transient success
 // banner used to appear for one frame before refresh, shifting both columns.
 try{await api('playback',{action});}
 catch(e){notice(e.message,true,'playback');}
 finally{playbackPending=false;try{await refresh(false);}finally{syncPlaybackButtons();}}
}
async function api(op,data){const r=await fetch('/api/'+op,{cache:'no-store',method:data===undefined?'GET':'POST',headers:{'X-NextUp-Key':key,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});let d;try{d=await r.json()}catch{throw Error(r.status===401?'Reopen NextUp from its launcher to reconnect this window.':'The application stopped or returned an invalid response.')}if(!r.ok)throw Error(d.error||'Request failed');return d}
async function act(op,data,message){try{const r=await api(op,data);if(message)notice(message);await refresh(false);return r}catch(e){notice(e.message,true);throw e}}
const time=s=>`${Math.floor((s||0)/60)}:${String(Math.floor((s||0)%60)).padStart(2,'0')}`;
function art(t,big=false){return t?.art&&/^https:\/\//.test(t.art)?`<img class="cover" src="${esc(t.art)}" alt="Album artwork" referrerpolicy="no-referrer">`:`<div class="cover" aria-hidden="true">${t?.provider==='youtube'?'▶':'♫'}</div>`}
function badge(p){return `<span class="badge ${esc(p)}">${p==='spotify'?'Spotify':p==='youtube'?'YouTube':esc(p)}</span>`}
function field(label,key,value,type='text',hint=''){return `<label>${label}<input name="${key}" type="${type}" value="${esc(value)}">${hint?`<small>${hint}</small>`:''}</label>`}
function toggle(label,key,value){return `<label class="check"><input type="checkbox" name="${key}" ${value?'checked':''}>${label}</label>`}
function select(label,key,value,options){return `<label>${label}<select name="${key}">${options.map(([v,t])=>`<option value="${esc(v)}" ${value===v?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`}
function renderNav(){const order=['home','queue','playlists','rewards','commands','widgets','settings'],group=Object.hasOwn(settingsSections,view);$('#navigation').innerHTML=order.map(id=>{const name=pages[id][1];return `${id==="rewards"?'<span class="nav-group">Stream tools</span>':""}<button data-nav="${id}" title="${name}" aria-label="${name}" aria-current="${view===id||(id==='settings'&&group)?'page':'false'}" class="${view===id||(id==='settings'&&group)?'active':''} ${id==='settings'?'nav-divider':''}"><span class="navicon">${uiIcon(id)}</span><span class="navtext">${name}</span></button>`}).join('');$('#crumb').textContent=group?'Settings / '+settingsSections[view]:pages[view][1];$('#title').textContent=group?'Settings':pages[view][2];$('#subtitle').textContent=group?settingsSections[view]:pages[view][3];document.body.dataset.page=view;}
function navigate(id){view=id;notice('');renderNav();render();window.scrollTo({top:0,behavior:'instant'})}
function row(item,index,editing=true){editing=editing&&!item.fallback;const t=item.track,sent=!!item.spotify_delivery;return `<div class="songrow" ${editing?`draggable="${!sent}" data-queue-id="${item.id}"`:""}>${editing&&!sent?`<span class="drag-handle" title="Drag to move">⠿</span>`:""}${art(t)}<div class="songinfo"><b><a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">${esc(t.title)}</a></b><small>${esc(t.artists.join(', '))} · ${time(t.duration)} · ${item.fallback?'Fallback playlist':'requested by '+esc(item.user.login)}</small><small>${esc(item.reason||'')}</small></div>${badge(t.provider)}${sent?`<span class="badge">${item.spotify_delivery==='sent'?'Sent to Spotify':'Check Spotify queue'}</span>`:''}${item.status!=='queued'?`<span class="badge review">${esc(item.status)}</span>`:''}${editing?`<div class="actions">${sent?`<button class="small" data-forget-spotify="${item.id}" title="Remove from NextUp tracking only, after removing in Spotify">Forget in NextUp</button>`:`${item.status==='review'?`<button class="small" data-approve="${item.id}">Approve</button>`:''}<button class="small" aria-label="Move up" data-move="${index}" data-dir="-1">↑</button><button class="small" aria-label="Move down" data-move="${index}" data-dir="1">↓</button><button class="small" data-remove="${item.id}">Remove</button>`}</div>`:''}</div>`}
function results(tracks){return tracks.map((t,i)=>`<div class="songrow">${art(t)}<div class="songinfo"><b>${esc(t.title)}</b><small>${esc(t.artists.join(', '))} · ${time(t.duration)}${t.explicit===true?' · Explicit':t.explicit==null?' · Lyrics unverified':''}</small></div>${badge(t.provider)}<button class="small" ${songPending?'disabled':''} data-add-url="${esc(t.url)}">Add to queue</button></div>`).join('')}
const songIsLink=text=>/^(?:https?:\/\/|spotify:)/i.test(text.trim());
function search(){return `<div class="panel"><h2>Add a song</h2><form id="search-form" class="searchbar" aria-busy="${songPending}"><input name="text" value="${esc(songDraft.text)}" placeholder="Search a title or paste a Spotify / YouTube link" required maxlength="2048" aria-label="Song search" ${songPending?'disabled':''}><select name="provider" aria-label="Search provider" ${songPending?'disabled':''}>${['spotify','youtube'].map(p=>`<option value="${p}" ${songDraft.provider===p?'selected':''}>${p==='spotify'?'Spotify':'YouTube'}</option>`).join('')}</select><button type="submit" class="primary" ${songPending?'disabled':''}>${songPending?'Working…':songIsLink(songDraft.text)?'Add song':'Search'}</button></form><p id="song-status" role="status" class="hint ${songError?'error':''}">${esc(songMessage)}</p><div id="search-results" aria-live="polite">${results(searchResults)}</div></div>`}
function songNotice(text,error=false){songMessage=text;songError=error;notice(text,error);const box=$('#song-status');if(box){box.textContent=text;box.classList.toggle('error',error);}}
function syncSongForm(){
 const f=$('#search-form');
 if(f){f.setAttribute('aria-busy',String(songPending));for(const el of f.elements)el.disabled=songPending;f.elements.text.value=songDraft.text;f.elements.provider.value=songDraft.provider;f.querySelector('[type=submit]').textContent=songPending?'Working…':songIsLink(songDraft.text)?'Add song':'Search';}
 document.querySelectorAll('[data-add-url]').forEach(b=>b.disabled=songPending);
}
function clearSongResults(){searchResults=[];const box=$('#search-results');if(box)box.replaceChildren();}
function editSongInput(e){
 if(e.target.form?.id!=='search-form'||songPending)return;
 songDraft.text=e.target.form.elements.text.value;songDraft.provider=e.target.form.elements.provider.value;
 clearSongResults();syncSongForm();
}
document.addEventListener('input',editSongInput);
document.addEventListener('change',editSongInput);
function songAdded(item){
 songDraft.text='';clearSongResults();syncSongForm();
 const t=item.track;songNotice(`${item.status==='review'?'Added for review':'Queued'}: ${t.title} — ${t.artists.join(', ')} (${t.provider==='spotify'?'Spotify':'YouTube'}).`);
}
async function submitSong(v){
 if(songPending)return;
 songDraft.text=v.text;songDraft.provider=v.provider;songPending=true;clearSongResults();syncSongForm();
 songNotice(songIsLink(v.text)?'Adding song…':'Searching…');
 try{
  const d=await api('song-input',v);
  if(d.item){songAdded(d.item);await refresh(false).catch(()=>songNotice('Song added. Queue display will refresh when the app reconnects.'));}
  else{searchResults=d.tracks;const box=$('#search-results');if(box)box.innerHTML=results(searchResults);songNotice(searchResults.length?'Choose a song to add.':'No songs found. Try another title or artist.');}
 }catch(e){songNotice(e.message,true);throw e;}finally{songPending=false;syncSongForm();}
}
async function addSongResult(url){
 if(songPending)return;songPending=true;syncSongForm();songNotice('Adding song…');
 try{
  const d=await api('request',{url});songAdded(d.item);
  playlistResults=playlistResults.filter(t=>t.url!==url);const box=$('#playlist-results');if(box)box.innerHTML=results(playlistResults);
  await refresh(false).catch(()=>songNotice('Song added. Queue display will refresh when the app reconnects.'));
 }catch(e){songNotice(e.message,true);throw e;}finally{songPending=false;syncSongForm();}
}
function playbackIcon(playing){return `<svg class="playback-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${playing?'<rect x="6" y="4" width="4" height="16" rx="1.2"/><rect x="14" y="4" width="4" height="16" rx="1.2"/>':'<path d="M8 4.5a1 1 0 0 1 1.5-.86l12 7.5a1 1 0 0 1 0 1.72l-12 7.5A1 1 0 0 1 8 19.5z" transform="translate(-2 0)"/>'}</svg>`}
function playerCard(){const c=state.playback.starting||state.playback.current||state.queue.current,t=c?.track,playing=state.playback.status==='Playing';return `<div class="hero listening-card">${playerWaves()}<div class="record-info"><div class="player-art">${art(null,true)}</div><div class="hero-info"><div class="track-label"><span class="status-dot ${playing?'playing':''}"></span><span id="live-status">${esc(state.playback.status)}</span><span data-player-provider>${t?badge(t.provider):''}</span></div><h2 data-player-title>${esc(t?.title||'Your next favorite.')}</h2><p class="track-artist">${esc(t?.artists.join(', ')||'Add a song to get started.')}</p><p class="requested-by">${c?.native_playlist?'From your Spotify playlist':c?.external?'Playing from Spotify':c?.fallback?'From your fallback playlist':c?.user?'Requested by '+esc(c.user.login):'Your stream. Your soundtrack.'}</p></div></div><div class="playback-timeline"><div class="progress"><span data-progress-fill></span></div><div class="time"><span data-progress-time>0:00</span><span data-player-duration>${time(t?.duration)}</span></div></div><div class="transport"><button class="icon-button secondary-transport" id="open-player" title="Open YouTube player" aria-label="Open YouTube player">${uiIcon('youtube')}</button><button class="primary round" data-player-toggle data-playing="${playing}" data-play="${playing?'pause':'resume'}" aria-label="${playing?'Pause':'Play'}">${playbackIcon(playing)}</button><button class="icon-button next-control" data-play="next" ${!state.settings.skip_enabled&&c?'disabled':''} aria-label="Skip to next song" title="Skip to next song">${uiIcon('next')}</button><button class="icon-button secondary-transport" id="open-popout" title="Open popout player" aria-label="Open popout player">${uiIcon('popout')}</button></div></div>`}
// Keep the player DOM alive through Switching/Starting/Playing updates. Artwork
// loads off-screen; a late response must never overwrite a newer song's cover.
function syncPlayerArtwork(card,track){
 const slot=card.querySelector('.player-art');
 const url=/^https:\/\//.test(track?.art||'')?track.art:'';
 const token=url||('empty:'+ (track?.provider||''));
 if(slot.dataset.wanted===token)return;
 slot.dataset.wanted=token;
 const generation=slot._artGeneration=(slot._artGeneration||0)+1;
 const current=()=>slot.isConnected&&slot._artGeneration===generation;
 const placeholder=()=>{if(!current())return;const el=document.createElement('div');el.className='cover';el.setAttribute('aria-hidden','true');el.textContent=track?.provider==='youtube'?'▶':'♫';slot.replaceChildren(el);};
 if(!url){placeholder();return;}
 const img=new Image();img.className='cover';img.alt='Album artwork';img.referrerPolicy='no-referrer';
 img.onerror=placeholder;
 img.onload=async()=>{try{if(img.decode)await img.decode();}catch{placeholder();return;}if(current())slot.replaceChildren(img);};
 img.src=url;
}
function syncLivePlayer(){
 const host=$('#live-player');if(!host)return;
 if(!host.querySelector('.listening-card'))host.innerHTML=playerCard();
 const card=host.querySelector('.listening-card'),p=state.playback,c=p.starting||p.current||state.queue.current,t=c?.track;
 const text=(selector,value)=>{const el=card.querySelector(selector);if(el.textContent!==value)el.textContent=value;};
 text('[data-player-title]',t?.title||'Your next favorite.');
 text('.track-artist',t?.artists?.join(', ')||'Add a song to get started.');
 text('.requested-by',c?.native_playlist?'From your Spotify playlist':c?.external?'Playing from Spotify':c?.fallback?'From your fallback playlist':c?.user?'Requested by '+c.user.login:'Your stream. Your soundtrack.');
 text('#live-status',p.status);
 text('[data-player-duration]',time(t?.duration));
 const provider=card.querySelector('[data-player-provider]'),name=t?.provider||'';
 if(provider.dataset.provider!==name){provider.innerHTML=name?badge(name):'';provider.dataset.provider=name;}
 const button=card.querySelector('[data-player-toggle]'),busy=!!(playbackPending||p.busy||p.starting);
 // Busy is a transition, not a pause. Retain the last confirmed control icon.
 const playing=busy?button.dataset.playing==='true':p.status==='Playing';
 if(button.dataset.playing!==String(playing)){button.innerHTML=playbackIcon(playing);button.dataset.playing=String(playing);}
 button.dataset.play=playing?'pause':'resume';button.setAttribute('aria-label',playing?'Pause':'Play');
 card.setAttribute('aria-busy',String(busy));card.querySelector('.status-dot').classList.toggle('playing',playing);
 syncPlayerArtwork(card,t);
}

function upcoming(){return `<section class="queue-preview"><div class="queue-preview-heading"><h2><span>Up next</span></h2><span class="request-count">${state.queue.items.length} · ${time(state.queue.items.reduce((sum,q)=>sum+(q.track.duration||0),0))}</span><button class="icon-button" data-nav="queue" title="Manage full queue" aria-label="Manage full queue">${uiIcon('arrow')}</button></div><div id="live-queue">${state.queue.items.map(homeQueueRow).join('')||'<div class="empty"><span class="empty-symbol">♫</span><strong>Room for your next favorite.</strong><p>Viewer requests will appear here.</p><button data-nav="queue">Add a song</button></div>'}</div><div class="queue-preview-footer"><span id="fallback-status"></span><button data-nav="queue">Manage queue ${uiIcon('arrow')}</button></div></section>`}
function home(){return `<div class="home-grid"><section class="now-playing-column"><div id="live-player">${playerCard()}</div><p class="hint playback-error" role="status">${esc(state.playback.error)}</p><div class="live-request-strip"><label class="sr">Playback source<select id="provider-mode" aria-label="Playback source">${['mixed','spotify','youtube'].map(x=>`<option value="${x}" ${state.settings.provider_mode===x?'selected':''}>${x==='mixed'?'Both sources':x==='spotify'?'Spotify only':'YouTube only'}</option>`).join('')}</select></label><label class="check"><input type="checkbox" id="quick-requests" ${state.settings.requests_enabled?'checked':''}>Accept requests</label><code>${esc(state.settings.commands.request)}</code><button data-nav="rules" class="icon-button" title="Request settings" aria-label="Request settings">${uiIcon('settings')}</button><button id="add-song-toggle" class="primary" aria-controls="home-search" aria-expanded="false">+ Add song</button></div></section><div class="home-add-song" id="home-search" hidden>${search()}</div><div id="upcoming-panel">${upcoming()}</div></div>`}
function popout(){return `<div class="popout-grid"><section><details open class="panel"><summary>Queue · ${state.queue.items.length}</summary><div id="popout-queue">${state.queue.items.map((x,i)=>row(x,i)).join('')||'<p>No upcoming requests.</p>'}</div></details><details class="panel"><summary>Playlist browser</summary>${playlists()}</details></section><section><div id="live-player">${playerCard()}</div><p class="playback-error hint">${esc(state.playback.error)}</p><div class="popout-brand">Next<span>Up</span><small>YOUR NEXT FAVORITE.</small></div></section></div>`}
function fallbackSettings(){const c=state.settings;const follow=`<label class="check"><input id="follow-spotify-playlist" type="checkbox" ${c.spotify_follow_current_playlist?'checked':''}>Follow Spotify’s current playlist</label><p class="hint">Start any playlist in Spotify. NextUp follows it without importing songs or needing a link. Requests play next; YouTube requests return to that Spotify playlist afterward.</p>`;return `<details class="panel" data-collapse="fallback" open><summary>Playlist playback</summary>${follow}<form id="fallback-form"><p>Enabling a saved playlist replaces Follow Spotify. Viewer requests play first.</p><div class="fieldgrid">${toggle('Enable fallback music','fallback_enabled',c.fallback_enabled)}${select('Preferred fallback platform','fallback_provider',!c.fallback_enabled&&c.provider_mode==='youtube'?'youtube':c.fallback_provider,[['spotify','Spotify'],['youtube','YouTube']])}${field('Spotify playlist link or ID','fallback_playlist',c.fallback_playlist)}${field('YouTube playlist link or ID','fallback_youtube_playlist',c.fallback_youtube_playlist)}${toggle('Shuffle fallback songs','fallback_shuffle',c.fallback_shuffle)}${toggle('Repeat playlist','fallback_repeat',c.fallback_repeat)}</div><p class="hint">Each playlist remembers the last started song, including after restarting NextUp. Turn Shuffle off for playlist order. Fallback songs appear in the queue. New viewer requests always go ahead of them at the next song boundary. Pause stops playback; Start / resume continues it.</p><p class="hint">Artist, known-explicit and length blocks apply. Choosing a fallback playlist approves unrated videos. Spotify playlists load beyond 500 songs (up to 10,000 entries); YouTube loads up to 500. Playlist songs never use viewer request slots. YouTube needs an accessible playlist, an API key and a connected player; Spotify needs Premium and playlist access (owner or collaborator). Playback source must allow the selected platform.</p><p id="fallback-status" role="status"></p><button class="primary">Save fallback settings</button> <button type="button" id="fallback-check">Check saved playlist</button></form></details>`}
function queueCounts(){const rows=state.queue.items,requests=rows.filter(x=>!x.fallback);return `${requests.length} requests · ${rows.length-requests.length} playlist songs · ${requests.filter(x=>x.status==='review').length} awaiting review`}
function queueRows(){return state.queue.items.map((x,i)=>!x.fallback||!state.settings.hide_playlist?row(x,i):'').join('')||'<div class="empty">No viewer requests. Playlist songs are hidden.</div>'}
function queueView(){return `<div class="panel control-grid"><label class="check"><input id="allow-explicit" type="checkbox" ${!state.settings.block_explicit?'checked':''}>Allow explicit songs</label><label class="check"><input id="spotify-native-queue" type="checkbox" ${state.spotify_queue?.enabled?'checked':''}>Use Spotify’s queue</label><label class="check"><input id="hide-playlist" type="checkbox" ${state.settings.hide_playlist?'checked':''}>Hide playlist songs</label></div><details class="queue-help"><summary>About queue modes</summary><p class="hint">With saved fallback off, NextUp follows the Spotify playlist already playing when a request arrives and uses Spotify’s queue automatically. The switch controls other playback modes. NextUp controls the order across both sources. Spotify’s queue receives the next eligible Spotify request; it never skips an intervening YouTube request. Spotify cannot contain YouTube videos. If its queue was changed outside NextUp, NextUp starts the requested track directly. Sent Spotify entries cannot be removed or reordered through Spotify’s API.</p></details><p id="spotify-queue-status" role="status"></p><p class="playback-error" role="status"></p><p id="queue-playback-status"></p><div class="row between" style="margin-bottom:20px"><span id="queue-count">${queueCounts()}</span><div class="actions"><button data-play="resume">Start / resume</button><button data-play="next">Skip / next</button><button id="clear-queue" class="danger">Clear viewer requests</button></div></div>${fallbackSettings()}<div class="panel" id="queue-items">${queueRows()}</div><p class="hint">Approving an unverified YouTube video confirms that you reviewed its content. Artist, duration and known-explicit blocks still apply. Source selection applies to the next song; other-source requests remain queued.</p>${moderatorPanel()}${search()}`}
function rules(){const c=state.settings;return `<form id="rules-form"><div class="panel"><h2>Request controls</h2><div class="fieldgrid">${toggle('Accept song requests','requests_enabled',c.requests_enabled)}${toggle('Allow explicit songs','allow_explicit',!c.block_explicit)}${toggle('Review unknown lyric ratings','review_unknown',c.review_unknown)}${toggle('Require approval for viewer requests','require_approval',c.require_approval)}${toggle('Allow direct skip','skip_enabled',c.skip_enabled)}${toggle('Allow vote-to-skip','vote_skip_enabled',c.vote_skip_enabled)}${field('Votes required','votes_required',c.votes_required,'number')}<label>Maximum song length (seconds)<span class="duration-control"><input name="max_seconds" type="number" min="10" max="7200" step="1" value="${c.max_seconds}" aria-describedby="duration-readout"><output id="duration-readout" aria-live="polite"></output></span></label>${field('Maximum viewer requests (0 = unlimited)','queue_limit',c.queue_limit,'number')}</div><p class="hint">YouTube channel names are not verified artist credits. Lyrics cannot be reliably classified from YouTube metadata. Safe search does not guarantee clean lyrics.</p></div><div class="panel"><h2>Privileges by role</h2><p class="hint">Active = queued + playing. Session 0 = unlimited. Role order: broadcaster, mod, tier 3, tier 2, VIP, tier 1, viewer. Queue order is unaffected. The highest matching role controls the request method.</p><button type="button" id="points-viewer-preset">Viewers use points; other roles use either method</button><p class="hint">Choose Channel points only for viewers and Either method (or Chat command only) for eligible subscribers. Save below. Channel points must also be enabled in Rewards.</p><div class="tablewrap"><table><thead><tr><th>Role</th><th>Request method</th><th>Active limit</th><th>Session limit</th><th>Cooldown (s)</th><th>Skip</th></tr></thead><tbody>${Object.entries(c.roles).map(([r,v])=>`<tr><td>${r}</td><td><select name="${r}.request_method" aria-label="${r} request method">${[['both','Either method'],['points','Channel points only'],['chat','Chat command only'],['disabled','Requests disabled']].map(([value,label])=>`<option value="${value}" ${v.request_method===value?'selected':''}>${label}</option>`).join('')}</select></td>${['pending','session','cooldown'].map(k=>`<td><input type="number" name="${r}.${k}" value="${v[k]}" aria-label="${r} ${k}"></td>`).join('')}<td><input type="checkbox" name="${r}.skip" ${v.skip?'checked':''} aria-label="${r} skip"></td></tr>`).join('')}</tbody></table></div><button type="button" id="new-session" style="margin-top:16px">Reset session request counts</button></div><div class="panel fieldgrid"><label>Blocked artists / YouTube channels<textarea name="blocked_artists" placeholder="One exact artist name or provider artist/channel ID per line">${esc(c.blocked_artists.join('\n'))}</textarea></label><label>Blocked tracks<textarea name="blocked_tracks" placeholder="One track ID or full URL per line">${esc(c.blocked_tracks.join('\n'))}</textarea></label></div><div class="savebar"><button class="primary">Save request rules</button></div></form>`}
function commands(){const c=state.settings;return `<form id="commands-form" class="panel"><h2>Chat commands</h2><div class="fieldgrid">${Object.entries(c.commands).map(([k,v])=>field(k[0].toUpperCase()+k.slice(1),k,v)).join('')}</div><p class="hint">Request with a Spotify or YouTube link. Remove your last request with your Remove command.</p><div class="savebar"><button class="primary">Save command names</button></div></form>`}
function spotifyPolling(mode){
 return `<div class="fieldgrid"><label for="spotify-poll-mode">Spotify playback checks
 <select id="spotify-poll-mode" aria-describedby="spotify-poll-hint">
 ${[['performance','Performance · 2 seconds'],['balanced','Balanced · 5 seconds'],['saver','API Saver · 10 seconds']].map(([key,label])=>`<option value="${key}" ${key===mode?'selected':''}>${label}</option>`).join('')}
 </select></label><p id="spotify-poll-hint" class="hint">Saves automatically. Checks speed up near song changes and slow to once a minute after extended inactivity.</p></div>`;
}
function connections(){let c=state.settings;return `<form id="connections-form"><div class="panel"><div class="row between"><h2>Spotify</h2><span data-account-status="spotify" class="badge spotify">${state.connections.spotify?'Connected':'Not linked'}</span></div><p>Sign in with your own Spotify account. Premium is required for playback controls. Open Spotify on the device you want to use.</p><div class="fieldgrid">${privateField('Spotify Client ID','spotify_client_id',c.spotify_client_id)}<div><span class="muted">Playback device</span><p id="saved-device">${esc(deviceLabel(c))}</p><input type="hidden" name="spotify_device" value="${esc(c.spotify_device)}"><input type="hidden" name="spotify_device_name" value="${esc(c.spotify_device_name)}"></div></div><p class="hint">Register this exact Spotify redirect URI: <code>http://127.0.0.1:8888/callback/spotify</code>. Save the Client ID before connecting. No Client Secret is needed.</p><div class="row"><button type="button" id="spotify-connect" class="primary ${state.connections.spotify?'connected':''}" ${state.connections.spotify?'disabled':''}>${state.connections.spotify?'Connected':'Connect Spotify'}</button><button type="button" id="spotify-reauth" ${state.connections.spotify?'':'hidden'} title="Sign in again with the same account and keep the queue">Reconnect Spotify</button><button type="button" id="devices">Find playback devices</button><button type="button" data-disconnect="spotify">Disconnect</button></div><div id="devices-result"></div>${spotifyPolling(c.spotify_poll_mode)}</div><div class="panel" id="youtube-integration"><div class="row between"><h2>YouTube</h2><span id="youtube-player-status" class="badge">${youtubeConnection().label}</span></div>${select('YouTube playback','youtube_player_mode',c.youtube_player_mode,[['embedded','NextUp embedded player'],['chrome','Browser extension · YouTube tab']])}<p class="hint">Save connections after changing players. In browser mode, install the NextUp extension, pair it below, then select a YouTube tab in its popup.</p><div class="row"><span id="chrome-status" class="badge">${state.connections.chrome_connected?'Browser connected':state.connections.chrome_paired?'Browser paired · offline':'Browser not paired'}</span><button type="button" id="chrome-pair">Generate browser pairing code</button><button type="button" id="chrome-revoke">Forget browser</button></div><div id="chrome-pairing"></div>${field('YouTube Data API key','youtube_api_key','','password',c.youtube_key_set?'A key is saved. Leave blank to keep it.':'Enable YouTube Data API v3 in your Google Cloud project.')}<p class="hint">Embedded mode uses the separate YouTube player window. Browser mode uses your selected youtube.com tab. Keep the selected player open. Playback may be blocked by the video owner or browser.</p><button type="button" id="open-player">Open YouTube player ↗</button></div><div class="panel"><div class="row between"><h2>Twitch</h2><span data-account-status="twitch" class="badge">${state.connections.twitch?'Connected':'Not linked'}</span></div><div class="fieldgrid">${field('Channel login','channel',c.channel)}${privateField('Public Twitch Client ID','twitch_client_id',c.twitch_client_id)}</div><p class="hint">Sign in as the broadcaster for channel points and Tier 2/3 verification. Basic chat works in another channel, subject to its chat permissions. Twitch app redirect placeholder: <code>https://localhost:3000</code>.</p><div class="row"><button type="button" id="twitch-connect" class="primary ${state.connections.twitch?'connected':''}" ${state.connections.twitch?'disabled':''}>${state.connections.twitch?'Connected':'Connect Twitch'}</button><button type="button" data-disconnect="twitch">Disconnect</button><button type="button" data-bot="start">Start bot</button><button type="button" data-bot="stop">Stop bot</button></div><div id="login-info"></div></div><div class="panel"><h2>Channel-point requests</h2><p>Select an existing Twitch reward or create a new song-request reward.</p><button type="button" data-nav="rewards">Manage channel-point rewards</button></div><div class="savebar"><button class="primary">Save connections</button></div></form>`}
function widgets(){const options=[['now','Spectrum card',600,240],['gradient','Gradient card',600,260],['queue','Upcoming queue',600,480]];return `${widgetEditorView()}<button id="studio-return" class="primary">← Return to Widget Studio</button><details class="panel"><summary>Equalizer audio source</summary>${widgetAudioView()}</details><details class="panel"><summary>Built-in widget appearance</summary><div class="fieldgrid"><label class="check"><input id="widget-equalizer" type="checkbox" ${state.settings.widget_equalizer?'checked':''}>Equalizer on built-in widgets</label><label class="check"><input id="widget-branding" type="checkbox" ${state.settings.widget_branding?'checked':''}>NextUp branding</label><label>Equalizer style<select id="widget-equalizer-style">${equalizerOptions(state.settings.widget_equalizer_style)}</select></label></div></details><div class="grid2">${options.map(([k,label,w,h])=>`<div class="panel"><h2>${label}</h2><iframe class="widget-preview-frame" src="${esc(state.widgets[k])}" title="${label} preview"></iframe><label>Browser source URL<input readonly value="${esc(state.widgets[k])}"></label><div class="row"><button data-copy="${k}">Copy URL</button><a href="${esc(state.widgets[k])}" target="_blank" rel="noopener">Preview ↗</a></div><p class="hint">Suggested browser source: ${w} × ${h}.</p><button data-edit-widget="${k}">Customize a copy</button><button data-export-widget="${k}">Export / submit preset</button></div>`).join('')}</div><section class="panel"><h2>Your widget presets</h2><p class="hint">Copy URL gives a permanent local OBS link. It survives restarts and updates on this PC. Save changes keeps the same preset link; Save as new creates a different widget. Start NextUp before OBS loads the browser source.</p><p>Import a preset, then choose Save as new widget. Export a design to share it.</p><label>Add widget<input type="file" id="import-widget" accept=".json,application/json"></label><div id="preset-list" class="grid2">${state.settings.widget_presets.map((v,i)=>savedWidgetCard(v,i)).join('')||'<p>No saved widgets yet. Save a design to add its preview here.</p>'}</div></section><details class="panel" data-collapse="widget-help"><summary>OBS · Streamlabs · StreamElements setup</summary><p>Add a URL as a Browser Source in OBS or Streamlabs Desktop. For StreamElements use an HTTPS widget link and embed it in a custom widget.</p><button id="overlay-tunnel">Create HTTPS widget link</button><p class="hint">Requires cloudflared. Temporary links change after restart. Only expose read-only port 8889; never expose the app port.</p><textarea readonly>${esc('<iframe src="'+(state.widgets_public?.now||'CREATE_HTTPS_LINK_FIRST')+'" style="border:0;width:100%;height:100%;background:transparent"></iframe>')}</textarea></details>`}
const launcherColors={bg:'#101115',panel:'#191a21',raised:'#24252e',sidebar:'#15161b',text:'#f5f5fa',muted:'#a1a3b4',line:'#2c2d36',accent:'#beaaff',accent2:'#ee99d3',danger:'#ff889c',ink:'#20172f'};
const themeDefaults={bg:'#0d141b',panel:'#192128',raised:'#242d35',sidebar:'#0e161d',text:'#f4f6f8',muted:'#aab3bc',line:'#333e47',accent:'#2ed3e5',accent2:'#d946d9',danger:'#ff7b95',ink:'#06111b'};
function appearance(){const labels={bg:'Window background',panel:'Cards / panels',raised:'Buttons / controls',sidebar:'Side menu',text:'Main text',muted:'Secondary text',line:'Borders / progress track',accent:'Gradient start / links',accent2:'Gradient end',danger:'Errors / remove',ink:'Accent button text'},colors={...launcherColors,...state.settings.theme_colors};return `<form id="appearance-form" class="panel"><h2>Color your workspace</h2><p>Pick a color or enter a six-digit hex code. These colors also apply to your live widgets.</p><div class="fieldgrid">${Object.entries(labels).map(([k,l])=>`<label>${l}<span class="color-field"><input type="color" data-color="${k}" value="${esc(colors[k])}" aria-label="${l} color"><input name="${k}" data-hex="${k}" value="${esc(colors[k])}" pattern="#[A-Fa-f0-9]{6}" maxlength="7" aria-label="${l} hex code"></span></label>`).join('')}</div><div class="savebar"><button type="button" id="reset-colors">Reset colors</button><button class="primary">Save colors</button></div></form><details class="panel" open data-collapse="layout"><summary>Window & menu</summary><p>Use ☰ to collapse the side menu. Each section with an arrow can fold closed. The window scrolls at smaller sizes.</p><div class="row"><button id="collapse-sections">Collapse sections</button><button id="expand-sections">Expand sections</button><button id="open-popout">Open popout player</button><button id="minimize-window">Minimize window</button></div></details>`}
function customCommands(){return `<section class="panel"><h2>Custom replies</h2><p class="hint">Variables: {user}, {channel}, {args}, {song}, {artist}, {platform}, {queue_count}. Add as many custom commands as you need.</p>${state.settings.custom_commands.map((c,i)=>`<div class="songrow"><div class="songinfo"><b>${esc(c.name)} ${c.enabled?'':'(disabled)'}</b><small>${esc(c.reply)}</small><small>${esc(c.permission)} · ${c.cooldown}s cooldown</small></div><button data-custom-edit="${i}">Edit</button><button data-custom-delete="${i}">Delete</button></div>`).join('')}<form id="custom-form" class="fieldgrid"><input type="hidden" name="index" value="-1">${field('Command','name','!hello')}<label class="custom-replies">Replies — one per line<textarea name="reply" rows="4" placeholder="Hello, {user}!&#10;Good to see you, {user}!">Hello, {user}!</textarea><small>Shuffled without repeats until all replies are used. Your place is saved across restarts.</small></label>${select('Permission','permission','everyone',[['everyone','Everyone'],['vip','VIPs & moderators'],['mod','Moderators']])}${field('Cooldown per viewer (seconds)','cooldown',15,'number')}${toggle('Enabled','enabled',true)}<div class="savebar"><button class="primary">Save custom command</button></div></form></section>`}
function spotifyUsage(){
 const counts=state.spotify_calls||{};
 const labels={playback:'Playback checks',queue:'Queue reads',devices:'Device checks',controls:'Player commands',playlists:'Playlists',catalog:'Search & tracks'};
 return Object.values(counts).reduce((sum,n)=>sum+n,0).toLocaleString()+' attempts since launch · '+Object.entries(labels).map(([k,label])=>label+': '+(counts[k]||0).toLocaleString()).join(' · ');
}
function diagnostics(){return `<div class="panel"><h2>Spotify Web API</h2><p id="spotify-usage">${esc(spotifyUsage())}</p></div><div class="panel"><div class="row between"><h2>Detected issues</h2><button id="export-diagnostics">Export diagnostics</button></div>${state.diagnostics.map(x=>`<details open><summary>${esc(x.code)} · ${x.count} events</summary><p>${esc(x.suggestion)}</p></details>`).join('')||'<p>No recorded service errors in this session.</p>'}</div><div class="panel"><h2>Analyze a log</h2><p>Choose a text log or paste it here. Analysis runs locally using known error patterns; it does not upload logs to an AI service.</p><input id="log-file" type="file" accept=".txt,.log,.jsonl"><form id="analyze-form"><textarea name="text" aria-label="Log text" style="margin-top:16px" placeholder="Paste an error message…"></textarea><button class="primary" style="margin-top:12px">Analyze</button></form><div id="analysis"></div></div><div class="panel"><h2>Recent events</h2><pre>${esc(state.logs.map(x=>x.time+' '+x.code+' '+x.detail).join('\n')||'No events yet.')}</pre></div>`}
function updates(){
 const mode=state.settings.update_mode;
 return `<section class="panel update-panel">
 <div class="row between"><h2>NextUp ${esc(state.version)}</h2><span class="badge">${state.update_configured?'Signed updates':'Not configured'}</span></div>
 <label for="update-mode">Update preference</label>
 <select id="update-mode" ${!state.update_configured?'disabled':''}>
 ${[['notify','Notify me'],['automatic','Automatic · install on next launch'],['manual','Manual checks only']].map(([v,t])=>`<option value="${v}" ${mode===v?'selected':''}>${t}</option>`).join('')}
 </select>
 <p id="update-help" class="hint"></p>
 <div id="update-state" role="status"></div>
 <div class="row"><button id="check-update">Check for updates</button>
 <button id="stage-update" class="primary" hidden>Update now</button>
 <button id="restart-update" class="primary" hidden>Restart now</button></div>
 <p class="hint" id="update-restart-hint"></p>
 <details id="update-details" hidden><summary>What’s new</summary><pre id="release-notes"></pre></details>
 <p class="hint">Your settings, connections, queue and widgets stay in place. To undo an update, use Roll back last update in the Windows Start menu.</p></section>`
}
let updateAction='',laterKey='';
function syncUpdates(){
 const u=state.update;if(!u)return;
 const mode=state.settings.update_mode,auto=mode==='automatic';
 const downloading=u.downloading||updateAction==='stage';
 const checking=u.checking||updateAction==='check';
 const blocked=u.restart_blocker||'';
 const toast=$('#update-toast');
 const id=u.tag+':'+(u.ready?'ready':u.error?'failed':'available');
 const show=location.pathname==='/'&&view!=='updates'&&u.tag&&mode!=='manual'&&laterKey!==id&&!checking;
 const signature=show?[id,downloading,blocked,u.error,updateAction].join('|'):'';
 if(toast.dataset.signature!==signature){
   toast.dataset.signature=signature;toast.hidden=!show;
   const action=u.ready?(blocked?'':'<button class="primary" data-update="restart">Restart now</button>'):downloading?'':'<button class="primary" data-update="stage">Update now</button>';
   const title=u.ready?'Update ready':downloading?'Downloading update':u.error?'Update needs attention':'New version available';
   toast.innerHTML=show?`<div class="update-copy">${uiIcon('updates')}<div><strong>${title}</strong> · ${esc(u.tag)}
    <small>${u.ready?'Installs on your next launch.':downloading?'Checking the signed package…':u.error?esc(u.error):'Keep your settings and widgets.'}</small></div></div>
    <div class="row">${action}<button data-nav="updates">Details</button><button data-update="later">Later</button></div>`:'';
 }
 if(!$('#update-mode'))return;
 if(!updateAction)$('#update-mode').value=mode;
 $('#update-help').textContent=mode==='manual'?'Only check when you ask.':(auto?'Download and verify in the background. Install when you next open NextUp.':'Show a notification before downloading anything.')+' Checks after startup and every six hours. No automatic restarts.';
 $('#update-state').textContent=state.update_configuration_error||
   (u.ready?'NextUp '+u.tag+' is verified. It will install on next launch.':
   downloading?'Downloading and verifying NextUp '+u.tag+'…':
   checking?'Checking for updates…':u.error||
   (u.tag?'NextUp '+u.tag+' is available.':u.checked_at?'You’re up to date. Checked '+new Date(u.checked_at*1000).toLocaleString():'No checks yet this session.'));
 $('#check-update').disabled=!state.update_configured||!!updateAction||u.ready||checking||downloading;
 $('#stage-update').hidden=!u.tag||u.ready;
 $('#stage-update').disabled=!!updateAction||checking||downloading;
 $('#restart-update').hidden=!u.ready;
 $('#restart-update').disabled=!!blocked||!!updateAction;
 $('#update-restart-hint').textContent=u.ready?blocked:'';
 $('#update-details').hidden=!u.notes;
 if($('#release-notes').textContent!==u.notes)$('#release-notes').textContent=u.notes;
}
async function updateClick(action){
 if(updateAction)return;
 if(action==='later'){laterKey=$('#update-toast').dataset.signature.split('|')[0];syncUpdates();return}
 if(action==='restart'){
  if(typeof widgetDirty!=='undefined'&&widgetDirty){notice('Save your widget before restarting.',true);return}
  if(!confirm('Restart NextUp now to install the verified update? Unsaved edits will be lost.'))return;
 }
 updateAction=action;syncUpdates();
 try{
  await api('update-'+action,{});
  if(action==='restart'){notice('Restarting NextUp…');return}
 }finally{
  updateAction='';
  if(action!=='restart')await refresh(false);
  syncUpdates();
 }
}
function youtubePlaylistPanel(){
 const c=state.settings,active=c.fallback_enabled&&c.fallback_provider==='youtube';
 return `<section class="panel"><h2>YouTube playlist</h2>
 <form id="youtube-playlist-form">
 <label>Playlist link or ID<input name="fallback_youtube_playlist" required maxlength="500" placeholder="https://www.youtube.com/playlist?list=…" value="${esc(c.fallback_youtube_playlist)}"></label>
 <div class="fieldgrid">
 ${select('Playback source','provider_mode',c.provider_mode==='youtube'?'youtube':'mixed',[['mixed','Both sources'],['youtube','YouTube only']])}
 ${toggle('Repeat playlist','fallback_repeat',c.fallback_repeat)}
 ${toggle('Shuffle songs','fallback_shuffle',c.fallback_shuffle)}
 </div>
 <p class="hint">Use a public or unlisted playlist. Requests play first. Using this playlist turns off Follow Spotify. Only eligible Music videos play, including unrated ones.</p>
 <div class="row"><button type="submit" value="use" class="primary">Save &amp; use playlist</button>
 <button type="submit" value="save">Save link only</button><button type="button" data-nav="queue">Open queue</button></div>
 <p class="hint">${c.youtube_key_set?'Connect a YouTube player to play videos.':'You can save the link now. Add a YouTube API key in Settings → Integrations to load videos.'}</p>
 <p role="status" id="youtube-playlist-status">${active?'YouTube fallback enabled':c.fallback_youtube_playlist?'YouTube playlist saved':''}</p>
 </form></section>`;
}
function playlists(){return `${youtubePlaylistPanel()}<div class="panel"><h2>Your Spotify playlists</h2><button id="load-playlists">Load my playlists</button><div id="playlist-picker"></div><form id="playlist-form" class="searchbar" style="margin-top:18px"><input name="id" placeholder="Spotify playlist ID (or full URL)" aria-label="Spotify playlist ID" required><button class="primary">Open playlist</button></form><p class="hint">Only playlists accessible to your app/account can be read. Add individual tracks, then reorder or remove them in Queue. This editor controls NextUp’s queue; it does not delete songs from your Spotify playlist.</p><div id="playlist-results">${results(playlistResults)}</div></div>`}
function render(){if(!state)return;$('#view').dataset.view=view;$('#view').innerHTML=(Object.hasOwn(settingsSections,view)?settingsMenu():'')+({home,rewards,queue:queueView,rules,commands,connections,settings:appearance,popout,widgets,diagnostics,updates,playlists}[view])();if(view==='commands')$('#view').insertAdjacentHTML('beforeend',customCommands());preparePanels();restoreSections();applyColors();normalizeSwitches();updateDuration();syncLive();if(view==='widgets'){widgetEditorMount();widgetAudioSync()}}
async function refresh(redraw=true){const previous=state?.connections;state=await api('state');if(!previous&&state.settings.provider_mode==='youtube')songDraft.provider='youtube';syncSetup();syncPlaybackNotice();sidebarStatus();syncRewardStatus();NextUpAudio.connect(state.widgets.now);widgetAudioSync();document.body.dataset.theme=state.settings.theme;syncLayout(state.settings);if(!($("#appearance-form")?.contains(document.activeElement)))applyColors();$('#theme').checked=state.settings.theme==='dark';$('#version').textContent='v'+state.version;$('#bot-status').textContent='Bot: '+state.connections.bot;$('#services').textContent=`Spotify ${state.connections.spotify?'authorized':'not linked'}  ·  Twitch ${state.connections.twitch?'authorized':'not linked'}  ·  YouTube player ${state.connections.youtube_player?'ready':'closed'}`;if(redraw){render()}else {syncConnections();syncLive();}if(previous&&view==='connections'&&['spotify','twitch'].some(p=>!previous[p]&&state.connections[p]))notice('Account connected. Connection status refreshed.');}
function formValues(form){let o={};for(const el of form.elements){if(!el.name)continue;o[el.name]=el.type==='checkbox'?el.checked:el.type==='number'?Number(el.value):el.value}return o}
async function login(provider){const popup=state.desktop?null:window.open('about:blank','_blank');try{const d=await act(provider+'-connect',{});if(state.desktop)notice('Complete sign-in in your browser, then return to NextUp.');else if(popup)popup.location=d.url;else notice('Allow pop-ups, then click Connect again.');if(provider==='twitch'){if($('#login-info'))$('#login-info').textContent='Activation code: '+d.code+' — complete Twitch sign-in in the opened tab.';const timer=setInterval(async()=>{try{let r=await api('twitch-poll',{});if(r.status!=='pending'){clearInterval(timer);await refresh(false);notice('Twitch '+r.status)}}catch(e){clearInterval(timer);notice(e.message,true)}},6000)}}catch(e){popup?.close()}}
function download(name,obj){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}

function privateField(label,name,value){return `<label>${label}<span class="private-field"><input type="password" name="${name}" value="${esc(value)}" autocomplete="off" spellcheck="false"><button type="button" class="small" data-reveal="${name}" aria-label="Show or hide ${label}" aria-pressed="false">Show</button></span></label>`}
function deviceLabel(c){return c.spotify_device?'Saved device: '+(c.spotify_device_name||'Previously selected device'):'Using Spotify’s active device'}
function syncConnections(){if($('#spotify-reauth'))$('#spotify-reauth').hidden=!state.connections.spotify;if($('#youtube-player-status')){const yt=youtubeConnection();$('#youtube-player-status').textContent=yt.label;$('#youtube-player-status').title=yt.detail;}if($('#chrome-status'))$('#chrome-status').textContent=state.connections.chrome_connected?'Browser connected':state.connections.chrome_paired?'Browser paired · offline':'Browser not paired';for(const p of ['spotify','twitch']){const connected=!!state.connections[p],button=$('#'+p+'-connect'),badge=$('[data-account-status='+p+']');if(button){button.textContent=connected?'Connected':'Connect '+(p==='spotify'?'Spotify':'Twitch');button.disabled=connected;button.classList.toggle('connected',connected)}if(badge)badge.textContent=connected?'Connected':'Not linked'}}
function showDevices(devices){const box=$('#devices-result');if(!box)return;const c=state.settings,available=devices.filter(d=>typeof d.id==='string'&&d.id);let options='<option value="">Use Spotify’s active device</option>';if(c.spotify_device&&!available.some(d=>d.id===c.spotify_device))options+=`<option value="${esc(c.spotify_device)}" disabled>${esc(c.spotify_device_name||'Saved device')} (saved, unavailable)</option>`;options+=available.map(d=>`<option value="${esc(d.id)}" data-name="${esc(d.name||'Spotify device')}" ${d.is_restricted?'disabled':''}>${esc(d.name||'Spotify device')}${d.is_active?' (active)':''}${d.is_restricted?' (controls unavailable)':''}</option>`).join('');box.innerHTML=`<label style="margin-top:16px">Select a device<select id="device-select">${options}</select><small>Changes save automatically. Keep Spotify open on the selected device.${available.length?'':' No devices found. Open Spotify, play a song once, then search again.'}</small></label>`;$('#device-select').value=c.spotify_device}
async function saveDevice(picker){const previous=state.settings.spotify_device,patch={spotify_device:picker.value,spotify_device_name:picker.value?(picker.selectedOptions[0].dataset.name||'Spotify device'):''};const form=$('#connections-form'),save=form?.querySelector('.savebar button'),find=$('#devices');picker.disabled=true;if(save)save.disabled=true;if(find)find.disabled=true;notice('Saving playback device…');try{await api('settings',patch);Object.assign(state.settings,patch);const current=$('#connections-form');if(current){for(const [k,v] of Object.entries(patch))current.elements[k].value=v;$('#saved-device').textContent=deviceLabel(state.settings)}notice(patch.spotify_device?'Playback device saved: '+patch.spotify_device_name:'Saved: use Spotify’s active device.')}catch(e){picker.value=previous;throw e}finally{picker.disabled=false;if(save)save.disabled=false;if(find)find.disabled=false}}
function syncLayout(settings){
 const compact=String(settings.compact_mode);
 if(!document.body.dataset.layoutReady || document.body.dataset.compact!==compact || !settings.compact_mode){
   document.body.dataset.layoutReady='true';
   document.body.dataset.compact=compact;
   setSidebar(settings.compact_mode || settings.sidebar_collapsed);
 }
 $('#compact-toggle').setAttribute('aria-pressed',compact);
 $('#full-toggle').setAttribute('aria-pressed',String(!settings.compact_mode));
}
function setSidebar(collapsed){document.body.classList.toggle('sidebar-collapsed',collapsed);const b=$('#menu-toggle');b.setAttribute('aria-expanded',String(!collapsed));b.setAttribute('aria-label',collapsed?'Expand menu':'Collapse menu');b.title=collapsed?'Expand menu':'Collapse menu'}

window.addEventListener('focus',()=>refresh(false).catch(()=>{}));
document.addEventListener('visibilitychange',()=>{if(document.hidden)document.querySelectorAll('[data-reveal]').forEach(b=>{document.querySelector('[name='+b.dataset.reveal+']').type='password';b.textContent='Show';b.setAttribute('aria-pressed','false')});else refresh(false).catch(()=>{})});

document.addEventListener('click',async e=>{const b=e.target.closest('button,[data-nav]');if(!b)return;try{
 if(b.dataset.update){await updateClick(b.dataset.update);return}
 if(await extraClick(b))return;
 if(b.dataset.reveal){const input=document.querySelector('[name='+b.dataset.reveal+']');const show=input.type==='password';input.type=show?'text':'password';b.textContent=show?'Hide':'Show';b.setAttribute('aria-pressed',String(show));return}
 if(b.id==='points-viewer-preset'){for(const r of Object.keys(state.settings.roles))document.querySelector('[name="'+r+'.request_method"]').value=r==='viewer'?'points':'both';notice('Preset selected. Click Save request rules to apply.');return}
 if(b.id==='add-song-toggle'){
   const panel=$('#home-search');
   panel.hidden=!panel.hidden;
   b.setAttribute('aria-expanded',String(!panel.hidden));
   if(!panel.hidden)panel.querySelector('input').focus();
   return
 }
 if(b.id==='compact-toggle'||b.id==='full-toggle'){
   const compact=b.id==='compact-toggle';
   if(compact===state.settings.compact_mode)return;
   await api('settings',{compact_mode:compact});
   await refresh(false);
   return
 }
 if(b.id==='menu-toggle'){const collapsed=!document.body.classList.contains('sidebar-collapsed');if(state.settings.compact_mode){setSidebar(collapsed);return}b.disabled=true;try{await api('settings',{sidebar_collapsed:collapsed});state.settings.sidebar_collapsed=collapsed;setSidebar(collapsed)}finally{b.disabled=false}return}
 if(b.dataset.nav){navigate(b.dataset.nav);if(b.dataset.service==='youtube'){const panel=$('#youtube-integration');if(panel?.classList.contains('panel-minimized'))panel.querySelector('.panel-fold')?.click();panel?.scrollIntoView({block:'start',behavior:'instant'});}return}
 if(b.dataset.play){await runPlayback(b.dataset.play);}
 else if(b.dataset.bot)await act('bot',{action:b.dataset.bot},'Bot '+b.dataset.bot+' requested.');
 else if(b.dataset.remove)await act('queue',{action:'remove',id:b.dataset.remove},'Request removed.');
 else if(b.dataset.approve)await act('queue',{action:'approve',id:b.dataset.approve},'Request approved.');
 else if(b.dataset.move!==undefined){let ids=state.queue.items.map(x=>x.id),i=Number(b.dataset.move),j=i+Number(b.dataset.dir);if(j>=0&&j<ids.length){[ids[i],ids[j]]=[ids[j],ids[i]];await act('queue',{action:'reorder',ids})}}
 else if(b.dataset.addUrl)await addSongResult(b.dataset.addUrl);
 else if(b.dataset.disconnect){if(confirm('Disconnect this account? Spotify requests and playback history for this account will be removed.'))await act('disconnect',{provider:b.dataset.disconnect},'Account disconnected.')}
 else if(b.dataset.copy){await navigator.clipboard.writeText(state.widgets[b.dataset.copy]);notice('Widget URL copied.')}
 else switch(b.id){
 case 'fallback-check':{b.disabled=true;try{const d=await api('fallback-check',{});await refresh(false);notice(d.message)}finally{b.disabled=false;await refresh(false)}break}
 case 'spotify-reauth':case 'spotify-connect':await login('spotify');break;case 'twitch-connect':await login('twitch');break;
 case 'open-player':if(state.settings.youtube_player_mode==='chrome'){await api('chrome-open',{});notice('Browser player opened. Keep the selected YouTube tab open.');break}if(state.desktop)await api('desktop-player',{});else window.open('/player#'+key,'NextUpYouTube');break;
 case 'clear-queue':if(confirm('Remove all upcoming requests? Channel-point requests will be refunded.'))await act('queue',{action:'clear'},'Upcoming queue cleared.');break;
 case 'new-session':if(confirm('Reset all session limits and request cooldowns?'))await act('queue',{action:'new-session'},'New session started.');break;
 case 'chrome-pair':{const d=await api('chrome-pair',{});$('#chrome-pairing').innerHTML=`<label style="margin-top:14px">Pairing code (expires in 3 minutes)<input id="chrome-code" type="password" readonly value="${esc(d.code)}"></label><button type="button" id="copy-chrome-code">Copy pairing code</button><p class="hint">Paste into the NextUp browser extension and click Pair with NextUp. The extension needs no Twitch or Spotify credentials.</p>`;break}
 case 'copy-chrome-code':await navigator.clipboard.writeText($('#chrome-code').value);notice('Pairing code copied. Paste it into the browser extension.');break;
 case 'chrome-revoke':await act('chrome-revoke',{},'Browser pairing removed.');if($('#chrome-pairing'))$('#chrome-pairing').innerHTML='';break;
 case 'devices':{b.disabled=true;try{const d=await api('devices',{});showDevices(d.devices||[])}finally{b.disabled=false}break}
 case 'load-rewards':b.disabled=true;try{await loadTwitchRewards();notice('Twitch rewards refreshed. Choose a reward and save.')}finally{b.disabled=false}break;
 case 'create-reward':{b.disabled=true;try{await act('reward',{title:$('#new-reward-title').value,cost:Number($('#new-reward-cost').value)},'Reward created and selected. Enable channel points, save, then start the bot.');await loadTwitchRewards()}finally{b.disabled=false}break}
 case 'load-playlists':{let d=await act('playlists',{});$('#playlist-picker').innerHTML='<label style="margin-top:16px">Playlist<select id="playlist-select"><option value="">Choose…</option>'+d.items.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')+'</select></label>';break}
 case 'audio-devices':{let d=await act('audio-devices',{});$('#audio-list').innerHTML='<pre>'+esc(JSON.stringify(d,null,2))+'</pre>';break}
 case 'overlay-tunnel':await act('overlay-tunnel',{},'Temporary HTTPS link ready below. Your permanent local OBS links are unchanged.');render();break;
 case 'export-diagnostics':download('nextup-diagnostics.json',await api('diagnostics'));break;
 case 'check-update':await updateClick('check');break;
 case 'stage-update':await updateClick('stage');break;
 case 'restart-update':await updateClick('restart');break;
 }
 syncLive();
 }catch(e){notice(e.message,true)}});
document.addEventListener('submit',async e=>{e.preventDefault();let f=e.target,v=formValues(f);try{switch(f.id){
 case 'rewards-form':await act('settings',v,'Reward settings saved.');return;
 case 'youtube-playlist-form':{
   const use=e.submitter?.value==='use';
   if(!v.fallback_youtube_playlist.trim()){notice('Enter a YouTube playlist link or ID.',true);return}
   const patch=use?{...v,fallback_provider:'youtube',fallback_enabled:true}:{fallback_youtube_playlist:v.fallback_youtube_playlist};
   if(use&&v.provider_mode==='youtube')patch.spotify_native_queue=false;
   await act('settings',patch,use?'YouTube playlist saved. Press Start / resume if stopped.':'YouTube playlist link saved.');
   f.elements.fallback_youtube_playlist.value=state.settings.fallback_youtube_playlist;
   if($('#youtube-playlist-status'))$('#youtube-playlist-status').textContent=use?'YouTube fallback enabled':'Playlist link saved';
   return;
 }
 case 'fallback-form':
   if(v.fallback_enabled&&state.settings.provider_mode!=='mixed'&&state.settings.provider_mode!==v.fallback_provider)
     v.provider_mode='mixed';
   await act('settings',v,'Fallback settings saved. Press Start / resume if playback is stopped.');
   if($('#follow-spotify-playlist'))$('#follow-spotify-playlist').checked=state.settings.spotify_follow_current_playlist;
   return;
 case 'appearance-form':await act('settings',{theme_colors:v},'Theme saved.');return;
 case 'custom-form':{const list=[...state.settings.custom_commands],index=Number(v.index);delete v.index;if(index<0)list.push(v);else list[index]=v;await act('settings',{custom_commands:list},'Custom command saved.');render();return}
 case 'search-form':await submitSong(v);return;
 case 'playlist-form':{let id=v.id.split('/').pop().split('?')[0];const d=await act('playlist',{id});playlistResults=d.tracks;$('#playlist-results').innerHTML=results(playlistResults);return}
 case 'rules-form':{v.block_explicit=!v.allow_explicit;delete v.allow_explicit;const roles={};Object.keys(state.settings.roles).forEach(r=>{roles[r]={};['pending','session','cooldown','skip','request_method'].forEach(k=>{roles[r][k]=v[r+'.'+k];delete v[r+'.'+k]})});v.roles=roles;v.blocked_artists=v.blocked_artists.split('\n');v.blocked_tracks=v.blocked_tracks.split('\n');await act('settings',v,'Request rules saved.');break}
 case 'commands-form':await act('settings',{commands:v},'Command names saved.');break;

  case 'connections-form':await act('settings',v,'Connections saved. Connect the accounts, then start the bot.');break;
 case 'analyze-form':{const d=await act('analyze',v);$('#analysis').innerHTML=d.findings.map(x=>`<p><b>${esc(x.match)}</b> — ${esc(x.suggestion)}</p>`).join('');break}
 }}catch(e){notice(e.message,true)}});
document.addEventListener('change',async e=>{try{switch(e.target.id){case 'spotify-poll-mode':{
  const picker=e.target;
  picker.disabled=true;
  try{await act('settings',{spotify_poll_mode:picker.value},'Spotify playback checks saved.')}
  finally{picker.disabled=false;picker.value=state.settings.spotify_poll_mode}
  break;
 }case 'update-mode':{
  e.target.disabled=true;
  try{await act('settings',{update_mode:e.target.value},'Update preference saved.')}
  finally{e.target.disabled=false;e.target.value=state.settings.update_mode}
  break;
 }case 'settings-page':navigate(e.target.value);break;case 'allow-explicit':try{await act('settings',{block_explicit:!e.target.checked},'Explicit-song setting saved.')}catch(err){e.target.checked=!state.settings.block_explicit;throw err}break;case 'follow-spotify-playlist':await act('settings',{spotify_follow_current_playlist:e.target.checked},'Playlist mode saved.');render();break;case 'spotify-native-queue':try{await act('settings',{spotify_native_queue:e.target.checked},'Queue mode saved.');render()}catch(err){e.target.checked=!!state.spotify_queue?.enabled;throw err}break;case 'hide-playlist':await act('settings',{hide_playlist:e.target.checked});queueSignature='';render();break;case 'quick-requests':await act('settings',{requests_enabled:e.target.checked});break;case 'widget-branding':try{await act('settings',{widget_branding:e.target.checked},'Widget branding saved.')}catch(err){e.target.checked=state.settings.widget_branding;throw err}break;case 'widget-equalizer-style':await act('settings',{widget_equalizer_style:e.target.value});break;case 'widget-equalizer':await act('settings',{widget_equalizer:e.target.checked});break;case 'import-widget':await importWidget(e.target.files[0]);break;case 'theme':await act('settings',{theme:e.target.checked?'dark':'light'});break;case 'provider-mode':await act('settings',{provider_mode:e.target.value},'Source selection saved for the next song.');break;case 'device-select':await saveDevice(e.target);break;case 'playlist-select':document.querySelector('[name=id]').value=e.target.value;$('#playlist-form').requestSubmit();break;case 'log-file':if(e.target.files[0]){if(e.target.files[0].size>1000000)throw Error('Choose a log smaller than 1 MB.');document.querySelector('[name=text]').value=await e.target.files[0].text()}break;case 'tools':if(e.target.value==='exit'){if(confirm('Exit NextUp and stop its bot and playback?')){await api('exit',{});notice('NextUp is stopping. You can close this window.')}}else if(e.target.value)navigate(e.target.value);e.target.value='';break;case 'twitchMenu':if(e.target.value==='connections')navigate('connections');else if(e.target.value)await act('bot',{action:e.target.value});e.target.value='';break}}catch(e){notice(e.message,true)}});


let queueSignature='',dragging=false;
function applyColors(){if(!state)return;for(const k of Object.keys(themeDefaults)){document.body.style.removeProperty('--'+k)}for(const [k,v] of Object.entries(state.settings.theme_colors||{}))document.body.style.setProperty('--'+k,v)}
function syncLive(){if(!state)return;syncUpdates();if($('#spotify-usage'))$('#spotify-usage').textContent=spotifyUsage();const c=state.playback.starting||state.playback.current||state.queue.current;syncLivePlayer();const qsig=JSON.stringify(state.queue.items);if(qsig!==queueSignature&&!dragging){if($('#upcoming-panel'))$('#upcoming-panel').innerHTML=upcoming();if($('#popout-queue'))$('#popout-queue').innerHTML=state.queue.items.map((x,i)=>row(x,i)).join('')||'<p>No upcoming requests.</p>';if(view==='queue'){const panel=$('#queue-items');if(panel)panel.innerHTML=queueRows()}queueSignature=qsig;preparePanels()}syncPlaybackButtons();if($('#spotify-queue-status'))$('#spotify-queue-status').textContent=state.spotify_queue?.error||(state.spotify_queue?.following_playlist?'Following your active Spotify playlist · requests use Spotify’s queue':state.spotify_queue?.enabled?`${state.spotify_queue.sent} requests sent to Spotify · ${state.spotify_queue.uncertain} need checking`:'');if($('#fallback-status'))$('#fallback-status').textContent=state.settings.spotify_follow_current_playlist?(state.playback.following_spotify_playlist?'Following Spotify’s current playlist':'Start a playlist in Spotify to follow it'):state.playback.fallback_note||(state.playback.fallback_active?'Playing from your fallback playlist':state.settings.fallback_enabled?(!['mixed',state.settings.fallback_provider].includes(state.settings.provider_mode)?'Selected fallback platform is disabled by Playback source':'Playlist not checked yet — use Check saved playlist'):'Fallback is off');if($('#queue-count'))$('#queue-count').textContent=queueCounts();if($('#queue-playback-status'))$('#queue-playback-status').textContent=state.playback.status;document.querySelectorAll('.playback-error').forEach(el=>el.textContent=state.playback.error||'');progressSample={seconds:state.playback.starting?0:state.playback.progress,at:performance.now(),playing:state.playback.status==='Playing',duration:c?.track.duration||0};if(view==='widgets')widgetEditorSync()}
let progressSample={seconds:0,at:0,playing:false,duration:0};
function animateProgress(){const p=progressSample,extra=p.playing?Math.min(5,(performance.now()-p.at)/1000):0,seconds=Math.min(p.duration,p.seconds+extra);document.querySelectorAll('[data-progress-fill]').forEach(e=>e.style.width=(p.duration?seconds/p.duration*100:0)+'%');document.querySelectorAll('[data-progress-time]').forEach(e=>e.textContent=time(seconds));requestAnimationFrame(animateProgress)}
function restoreSections(){let saved={};try{saved=JSON.parse(localStorage.getItem('nextup-sections')||'{}')}catch{}document.querySelectorAll('details[data-collapse]').forEach(d=>{if(d.dataset.collapse in saved)d.open=saved[d.dataset.collapse]})}
document.addEventListener('toggle',e=>{if(!e.target.matches('details[data-collapse]'))return;let saved={};try{saved=JSON.parse(localStorage.getItem('nextup-sections')||'{}')}catch{}saved[e.target.dataset.collapse]=e.target.open;localStorage.setItem('nextup-sections',JSON.stringify(saved))},true);
document.addEventListener('input',e=>{if(e.target.dataset.color){const k=e.target.dataset.color;$('[data-hex='+k+']').value=e.target.value;document.body.style.setProperty('--'+k,e.target.value)}if(e.target.dataset.hex&&/^#[0-9a-f]{6}$/i.test(e.target.value)){const k=e.target.dataset.hex;$('[data-color='+k+']').value=e.target.value;document.body.style.setProperty('--'+k,e.target.value)}});
async function extraClick(b){if(await moderatorClick(b))return true;if(await widgetAudioClick(b))return true;if(b.dataset.presetPreview){widgetSavedPreview(b.dataset.presetPreview);return true;}if(await widgetClick(b))return true;if(b.id==='restore-panels'){for(const k of Object.keys(localStorage)){if(k.startsWith('nextup-panel:')||k==='nextup-sections')localStorage.removeItem(k)}render();document.querySelectorAll('details[data-collapse]').forEach(d=>d.open=true);return true}if(b.dataset.forgetSpotify){await act('queue',{action:'forget-spotify',id:b.dataset.forgetSpotify},'Removed from NextUp tracking. Spotify’s queue is unchanged.');return true}if(b.id==='open-popout'){if(state.desktop)await api('desktop-popout',{});else window.open('/popout#'+key,'NextUpPopout','width=960,height=680');return true}if(b.id==='minimize-window'){await api('desktop-minimize',{});return true}if(b.id==='reset-colors'){await act('settings',{theme_colors:{}},'Default theme restored.');render();return true}if(['collapse-sections','expand-sections'].includes(b.id)){document.querySelectorAll('details').forEach(d=>d.open=b.id==='expand-sections');document.querySelectorAll('.panel-fold').forEach(p=>{if((p.getAttribute('aria-expanded')==='true')!==(b.id==='expand-sections'))p.click()});return true}if(b.dataset.customDelete!==undefined){const list=state.settings.custom_commands.filter((_,i)=>i!==Number(b.dataset.customDelete));await act('settings',{custom_commands:list});render();return true}if(b.dataset.customEdit!==undefined){const f=$('#custom-form'),i=Number(b.dataset.customEdit);f.elements.index.value=i;for(const[k,v]of Object.entries(state.settings.custom_commands[i])){if(f.elements[k]){if(typeof v==='boolean')f.elements[k].checked=v;else f.elements[k].value=v}}f.scrollIntoView({block:'center'});return true}if(b.dataset.exportWidget){const k=b.dataset.exportWidget;download('NextUp-'+k+'-widget.json',{format:'nextup-widget-v1',name:'My '+k+' widget',layout:k==='now'?'spectrum':k,equalizer:state.settings.widget_equalizer,equalizer_style:state.settings.widget_equalizer_style,label:(state.settings.widget_branding?'NEXTUP • ':'')+(k==='queue'?'UP NEXT':'NOW PLAYING'),colors:{...themeDefaults,...state.settings.theme_colors}});notice('Preset exported. Share the JSON file or attach it to your project submission.');return true}if(b.dataset.presetCopy!==undefined){const i=Number(b.dataset.presetCopy),p=state.settings.widget_presets[i],base=state.widgets[p.layout==='spectrum'?'now':p.layout];await navigator.clipboard.writeText(base+'&preset_id='+encodeURIComponent(p.id));notice('Widget URL copied.');return true}if(b.dataset.presetRemove!==undefined){await act('settings',{widget_presets:state.settings.widget_presets.filter((_,i)=>i!==Number(b.dataset.presetRemove))});render();return true}return false}
async function importWidget(file){return widgetImport(file)}
let draggedId=null;
document.addEventListener('dragstart',e=>{const row=e.target.closest('[data-queue-id]');if(!row)return;dragging=true;draggedId=row.dataset.queueId;e.dataTransfer.setData('text/plain',draggedId);e.dataTransfer.effectAllowed='move';row.classList.add('dragging')});
document.addEventListener('dragover',e=>{if(draggedId&&e.target.closest('[data-queue-id]')){e.preventDefault();e.dataTransfer.dropEffect='move'}});
document.addEventListener('drop',async e=>{const target=e.target.closest('[data-queue-id]');if(!target||!draggedId)return;e.preventDefault();const ids=state.queue.items.map(x=>x.id),from=ids.indexOf(draggedId),to=ids.indexOf(target.dataset.queueId);dragging=false;draggedId=null;if(from<0||to<0)return;ids.splice(to,0,ids.splice(from,1)[0]);try{await act('queue',{action:'reorder',ids},'Queue order saved.');syncLive()}catch{}});
document.addEventListener('dragend',()=>{dragging=false;draggedId=null;document.querySelectorAll('.dragging').forEach(e=>e.classList.remove('dragging'))});
if(location.pathname==='/popout'){document.body.classList.add('popout-mode')}

renderNav();refresh().catch(e=>notice(e.message,true));setInterval(()=>refresh(false).catch(()=>{}),1000);requestAnimationFrame(animateProgress);

function preparePanels(){document.querySelectorAll('#view .panel:not(details)').forEach((panel,i)=>{if(panel.id==='widget-editor'||panel.closest('.home-add-song'))return;const h=panel.querySelector('h2');if(!h||h.closest('.panel')!==panel||h.querySelector('.panel-fold'))return;const id=view+':'+i,button=document.createElement('button');button.type='button';button.className='panel-fold';button.textContent='−';button.title='Collapse section';button.setAttribute('aria-expanded','true');h.append(button);const saved=localStorage.getItem('nextup-panel:'+id)==='closed';const set=closed=>{panel.classList.toggle('panel-minimized',closed);button.textContent=closed?'+':'−';button.setAttribute('aria-expanded',String(!closed));h.classList.add('panel-heading');for(let node=h;node&&node!==panel;node=node.parentElement)node.classList.add('panel-heading-row');button.title=closed?'Expand section':'Collapse section';button.setAttribute('aria-label',(closed?'Expand ':'Collapse ')+h.textContent.replace(/[+−]/g,'').trim())};set(saved);button.addEventListener('click',e=>{e.stopPropagation();set(!panel.classList.contains('panel-minimized'));localStorage.setItem('nextup-panel:'+id,panel.classList.contains('panel-minimized')?'closed':'open')})})}

function syncPlaybackButtons(){
 if(!state)return;
 const busy=!!(playbackPending||state.playback.busy||state.playback.starting);
 // The click handler runs before the next state poll. Set busy styling in the
 // same synchronous update as disabled, including when the request finishes.
 document.querySelectorAll('.listening-card').forEach(card=>card.setAttribute('aria-busy',String(busy)));
 document.querySelectorAll('[data-play]').forEach(b=>{
  b.disabled=!!busy||(b.dataset.play==='next'&&!state.settings.skip_enabled&&!!(state.playback.current||state.playback.failed_item||state.playback.starting));
  b.setAttribute('aria-busy',String(busy));
 });
}

function normalizeSwitches(){document.querySelectorAll('input[type="checkbox"]').forEach(el=>el.setAttribute('role','switch'))}
function updateDuration(){const input=document.querySelector('[name="max_seconds"]'),out=$('#duration-readout');if(!input||!out)return;const n=Number(input.value);out.textContent=input.value!==''&&Number.isInteger(n)&&n>=0?Math.floor(n/60)+' min '+String(n%60).padStart(2,'0')+' sec':'Choose a limit';}
document.addEventListener('input',e=>{if(e.target.name==='max_seconds')updateDuration()});
function equalizerOptions(value){return [['bars','Bars'],['rounded','Rounded'],['mirror','Mirror wave'],['led','LED segments'],['circle-bars','Circular bars'],['circle-wave','Circular wave'],['orb','Flowing orb'],['circle-dots','Fine spectrum · dotted tips'],['particle-sphere','Particle sphere']].map(([v,label])=>`<option value="${v}" ${v===(value||'bars')?'selected':''}>${label}</option>`).join('')}
function moderatorPanel(){const m=state.moderation;return `<details class="panel" id="moderator-panel" data-collapse="moderators"><summary>Moderators & request approval</summary><div class="control-grid"><label class="check"><input id="moderators-enabled" type="checkbox" ${state.settings.moderators_enabled?'checked':''}>Enable moderator access</label><label class="check"><input id="moderator-review-all" type="checkbox" ${state.settings.require_approval?'checked':''}>Require approval for viewer requests</label></div><div class="row"><button id="moderator-link" ${state.settings.moderators_enabled?'':'disabled'}>Create secure internet link</button><button id="moderator-copy-link">Copy review link</button></div><p class="hint" id="moderator-url">${esc(m.url)}${m.online?'':' · Local PC only. Internet links require cloudflared installed once.'}</p><form id="moderator-form" class="fieldgrid"><label>Moderator name<input name="name" required maxlength="60" placeholder="Twitch username or display name"></label><div class="control-grid">${toggle('Can approve','approve',true)}${toggle('Can reject','reject',true)}</div><button ${state.settings.moderators_enabled?'':'disabled'}>Create pairing code</button></form><div id="moderator-pair-result" role="status"></div><p class="hint">Share the secure link and code privately. Codes expire in 10 minutes and work once. Moderators can view the current song, queue and loaded fallback playlist, and review requests. Temporary links change after restart.</p><div>${m.members.map(x=>`<div class="moderator-row"><span><b>${esc(x.name)}</b><small>${[x.approve?'Approve':'',x.reject?'Reject':''].filter(Boolean).join(' · ')}</small></span><button data-moderator-revoke="${x.id}">Revoke access</button></div>`).join('')}${m.pending.map(x=>`<div class="moderator-row"><span>${esc(x.name)} <small>Awaiting pairing</small></span><button data-moderator-revoke="${x.id}">Cancel code</button></div>`).join('')}</div></details>`}
async function moderatorClick(b){if(b.dataset.moderatorRevoke){await act('moderator-revoke',{id:b.dataset.moderatorRevoke},'Access revoked.');render();return true}if(b.id==='moderator-copy-link'){await navigator.clipboard.writeText(state.moderation.url);notice(state.moderation.online?'Review link copied.':'Local-only link copied. Create a secure internet link for remote moderators.');return true}if(b.id==='moderator-link'){b.disabled=true;try{await api('moderator-link',{});await refresh();notice('Secure review link ready.')}finally{b.disabled=false}return true}return false}
document.addEventListener('change',async e=>{if(!['moderators-enabled','moderator-review-all'].includes(e.target.id))return;try{await act('settings',{[e.target.id==='moderators-enabled'?'moderators_enabled':'require_approval']:e.target.checked});render()}catch(err){e.target.checked=!e.target.checked;notice(err.message,true)}});
document.addEventListener('submit',async e=>{if(e.target.id!=='moderator-form')return;e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{const result=await api('moderator-create',formValues(e.target));await refresh(false);const box=$('#moderator-pair-result');box.replaceChildren();const code=document.createElement('strong');code.className='pair-code';code.textContent=result.code;box.append(code,document.createTextNode(' · Expires in 10 minutes'));}catch(err){notice(err.message,true)}finally{b.disabled=false}});
