'use strict';
// Local admin window only. Never send setup data to overlays or store it in the browser.
const syncSetup = (() => {
  const redirect = 'http://127.0.0.1:8888/callback/spotify';
  let opened = false, dialog, step = 'source', busy = false, verified = false, polling = false;
  let spotifyStatus = '', twitchStatus = '';
  const get = selector => dialog.querySelector(selector);
  const button = (action,label) => `<button type="button" data-go="${action}">${label}</button>`;
  const field = (label,key,type='password') =>
    `<label>${label}<input id="setup-${key}" type="${type}" maxlength="200" autocomplete="off"
     value="${esc(state.settings[key] || '')}" spellcheck="false"></label>`;
  const link = (label,url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`;
  const pages = () => ['source', ...({spotify:['spotify'],youtube:['youtube'],mixed:['spotify','youtube']}[state.settings.provider_mode]), 'twitch','requests'];
  function limitText(limit) {
    if (!limit) return '';
    const n = limit.seconds;
    const time = [Math.floor(n/3600), Math.floor(n/60)%60, n%60].map(v=>String(v).padStart(2,'0')).join(':');
    const reason = limit.quota ? 'Spotify API quota reached' : 'Spotify rate limit reached';
    const action = limit.manual ? (n ? 'Manual check available in '+time : 'Automatic retries paused. Check again when ready.')
                                : 'Automatic checks resume in '+time;
    return reason+' (HTTP 429). '+action+' · Your queue is saved.';
  }
  async function check() {
    verified = true;
    spotifyStatus = 'Checking playback devices…';
    try {
      const result = await api('devices',{});
      const active = result.devices?.find(d=>d.is_active && !d.is_restricted);
      spotifyStatus = active ? 'Spotify connected · Active player: '+active.name :
        'Spotify responded. Play a song on your preferred device, then check again.';
    } catch (e) { spotifyStatus = e.message; }
    await refresh(false);
  }
  function update() {
    if (!dialog?.open) return;
    const account = get('[data-go="connect"]');
    if (account) {
      const linked = state.connections[step];
      account.textContent = linked ? 'Connected' : 'Connect '+(step==='spotify'?'Spotify':'Twitch');
      account.disabled = linked || busy || (step==='twitch' && polling);
      get('#setup-'+step+'_client_id').disabled = linked || (step==='twitch' && polling);
    }
    if (step==='spotify') {
      const limit = state.spotify_limit;
      const test = get('[data-go="test"]');
      test.hidden = !state.connections.spotify;
      test.disabled = busy || !!limit?.seconds;
      get('output').textContent = limitText(limit) || spotifyStatus;
      if (state.connections.spotify && !verified && !limit) check().catch(e=>spotifyStatus=e.message);
    } else if (step==='twitch') {
      get('output').textContent = state.connections.twitch?'Connected to Twitch.':twitchStatus;
    } else if (step==='youtube') {
      get('output').textContent = state.connections.youtube_player?'YouTube player connected.':
        (state.settings.youtube_key_set?'API key saved. Open the player to check the connection.':'');
    }
  }
  function draw() {
    const settings = state.settings;
    const steps = pages(), index = steps.indexOf(step);
    const panels = {
      source: `<h2>Where do you play music?</h2>
        <p>Choose a source for your request queue. This guide appears only once. You can change your connections later in Settings → Integrations.</p>
        <label>Music source<select id="setup-mode"><option value="mixed">Spotify + YouTube</option><option value="spotify">Spotify only</option><option value="youtube">YouTube only</option></select></label>`,
      spotify: `<h2>Connect your Spotify player</h2>
        <p>Use your own Spotify Premium account. Open the ${link('Spotify dashboard','https://developer.spotify.com/dashboard')}, create a Web API app, and save this exact redirect URI:</p>
        <code>${redirect}</code> ${button('copy','Copy URI')}
        ${field('Spotify Client ID · never enter a client secret','spotify_client_id')}
        ${button('connect','Connect Spotify')} ${button('test','Check playback devices')}`,
      youtube: `<h2>Set up YouTube</h2>
        <p>Enable ${link('YouTube Data API v3','https://console.cloud.google.com/apis/library/youtube.googleapis.com')} in Google Cloud and create an API key in Credentials. Keep the YouTube player open while streaming.</p>
        ${field('YouTube API key'+(settings.youtube_key_set?' · saved, leave blank to keep':''),'youtube_api_key')}
        ${button('youtube','Save & open player')}`,
      twitch: `<h2>Link your Twitch chat</h2>
        <p>Register a Public client in the ${link('Twitch developer console','https://dev.twitch.tv/console/apps')}. Enter <code>https://localhost:3000</code> as the redirect URL. For channel points, sign in as the broadcaster.</p>
        ${field('Channel login','channel','text') + field('Public Twitch Client ID','twitch_client_id')}
        ${button('connect','Connect Twitch')}`,
      requests: `<h2>Set up song requests</h2>
        <label>Accept requests<select id="setup-requests"><option value="on">Enabled</option><option value="off">Disabled</option></select></label>
        ${field('Chat command','command','text')}
        <p>Use Twitch → Start bot when ready. Try your command in chat followed by a song link. Adjust limits and permissions in Settings → Requests.</p>`
    };
    dialog.innerHTML = `<div class="setup-head"><img alt="" src="/static/nextup-icon.png"><strong>NextUp setup</strong><small>Step ${index+1} of ${steps.length}</small></div>
      <div class="setup-body">${panels[step]}<output></output><div role="alert"></div></div>
      <div class="setup-foot">${button('skip','Skip setup')}${index?button('back','Back'):''}
      <button type="button" class="primary" data-go="next">${step==='requests'?'Finish':'Continue'}</button></div>`;
    if (step==='source') get('#setup-mode').value = settings.provider_mode;
    if (step==='requests') {
      get('#setup-requests').value = settings.requests_enabled?'on':'off';
      get('#setup-command').value = settings.commands.request;
    }
    update();
  }
  async function save() {
    const value = name => get('#setup-'+name).value.trim();
    const changes = {
      source: () => ({provider_mode:value('mode')}),
      spotify: () => ({spotify_client_id:value('spotify_client_id')}),
      youtube: () => ({youtube_api_key:value('youtube_api_key')}),
      twitch: () => ({channel:value('channel'), twitch_client_id:value('twitch_client_id')}),
      requests: () => ({requests_enabled:value('requests')==='on',commands:{...state.settings.commands,request:value('command')}})
    };
    const patch = changes[step]();
    await api('settings', patch);
    if (step==='source') songDraft.provider = patch.provider_mode==='youtube'?'youtube':'spotify';
    await refresh(step==='source');
  }
  async function connect(provider) {
    const result = await api(provider+'-connect',{});
    if (!state.desktop) window.open(result.url,'_blank','noopener');
    if (provider==='spotify') {
      spotifyStatus = 'Complete sign-in in your browser and return here.';
      return;
    }
    twitchStatus = 'Enter code '+result.code+' in your browser.';
    polling = true;
    const poll = async () => {
      try {
        const result = await api('twitch-poll',{});
        if (result.status==='pending') return setTimeout(poll,6000);
        twitchStatus = result.status;
        await refresh(false);
      } catch(e) {
        twitchStatus = e.message;
        if (!dialog.open || step!=='twitch') notice(e.message,true);
      }
      polling = false;
      update();
    };
    setTimeout(poll,6000);
  }
  function close() {
    dialog.close();
    dialog.replaceChildren();
  }
  async function click(event) {
    event.stopPropagation();
    const target = event.target.closest('[data-go]');
    if (!target || busy) return;
    const action = target.dataset.go;
    if (action==='skip') return close();
    get('[role=alert]').textContent = '';
    busy = true;
    target.disabled = true;
    try {
      if (action==='copy') {
        await navigator.clipboard.writeText(redirect);
        target.textContent = 'Copied';
      } else if (action==='back') {
        step = pages()[pages().indexOf(step)-1];
        draw();
      } else if (action==='test') {
        await check();
      } else {
        await save();
        if (action==='connect') await connect(step);
        if (action==='youtube') await api('desktop-player',{});
        if (action==='next') {
          if (step==='requests') {
            close();
            notice('Setup saved. Open Settings to make changes anytime.');
          } else {
            step = pages()[pages().indexOf(step)+1];
            draw();
          }
        }
      }
    } catch(e) {
      if (dialog.open) get('[role=alert]').textContent = e.message;
    } finally {
      busy = false;
      target.disabled = false;
      update();
    }
  }
  return function syncSetup() {
    if (location.pathname!=='/') return;
    const limit = state.spotify_limit;
    const banner = $('#spotify-wait'), retry = banner.querySelector('button');
    if (!limit && !banner.hidden) {
      // A search/device action may also have raised a persistent 429 notice.
      const isLimit = msg => /^Spotify (rate limit reached|quota exceeded) \(HTTP 429\)/.test(msg);
      if (isLimit(songMessage)) {
        songMessage = '';
        songError = false;
        if ($('#song-status')) $('#song-status').textContent = '';
      }
      if (isLimit($('#notice').textContent)) notice('');
    }
    banner.hidden = !limit;
    banner.querySelector('span').textContent = limitText(limit);
    retry.hidden = !limit?.manual || !!limit.seconds;
    retry.onclick = async e => {
      e.stopPropagation();
      retry.disabled = true;
      try {
        await api('devices',{});
        notice('Spotify is responding again.');
      } catch(e) { notice(e.message,true); }
      finally { retry.disabled = false; await refresh(false); }
    };
    if (!opened && state.show_setup) {
      opened = true;
      dialog = document.createElement('dialog');
      dialog.id = 'setup';
      dialog.setAttribute('aria-label','NextUp setup');
      dialog.addEventListener('click',click);
      dialog.addEventListener('cancel',e=>{e.preventDefault(); if(!busy) close();});
      document.body.append(dialog);
      draw();
      dialog.showModal();
      api('setup-seen',{}).catch(e=>notice(e.message,true));
    }
    update();
  };
})();
