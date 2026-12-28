/* NextUp v3: declarative layers, continuous motion and an articulated record changer. */
'use strict';
window.NextUpWidgetV3=(()=>{
 const models=new WeakMap(),fonts=new Map(),reduced=matchMedia('(prefers-reduced-motion: reduce)');let serial=0;
 const esc=NextUpWidget.esc,clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),ease=x=>{x=clamp(x);return x<.5?16*x**5:1-(-2*x+2)**5/2},mix=(a,b,t)=>({x:a.x+(b.x-a.x)*ease(t),y:a.y+(b.y-a.y)*ease(t)});
 const stacks={system:'Segoe UI,system-ui,sans-serif',sans:'Arial,sans-serif',serif:'Georgia,serif',mono:'Consolas,monospace'};
 const key=d=>d.current?JSON.stringify([d.current.id,d.current.track.provider,d.current.track.id||d.current.track.title]):'';
 const css=`.wv-stage{border:0}.wv-neon .fill,.wv-neon .wv-wave,.wd-bars[data-eq-color-source=neon]{filter:drop-shadow(0 0 3px #59dfff80) drop-shadow(0 0 5px #ff38f945)}.wv-stage .wd-part{display:block;background:none;overflow:visible}.wv-visual{width:100%;height:100%;position:relative;overflow:hidden;border-radius:inherit;box-sizing:border-box;transform-origin:center}.wv-text{white-space:nowrap}.wv-disc{background:radial-gradient(circle,#263441,#080b0f);box-shadow:inset 0 0 0 1px #b8c5df55}.wv-disc img{position:absolute;inset:14%;width:72%;height:72%;border-radius:50%}.wv-disc:before{content:'';position:absolute;inset:1%;border-radius:50%;background:repeating-radial-gradient(circle,transparent 0 3px,#ffffff09 3.4px 4px);pointer-events:none;z-index:2}.wv-disc:after{content:'';position:absolute;left:48%;top:48%;width:4%;height:4%;border-radius:50%;background:#141e2b;border:1px solid #c7d6de99;box-shadow:0 0 0 5px #ffffff22;z-index:3}.wv-fallback{display:grid;place-items:center;width:100%;height:100%;font-size:4em;color:var(--accent)}.wv-time{display:flex;justify-content:space-between;height:100%}.wv-queue{display:flex;height:100%;overflow:hidden}.wv-queue-row{display:flex;align-items:center;gap:.6em;flex-shrink:0;padding:.35em .8em;border:1px solid #ffffff10;border-radius:99px;background:#ffffff12;overflow:hidden;max-width:100%;white-space:nowrap}.wv-queue-row img{width:1.65em;height:1.65em;flex-shrink:0;border-radius:50%;object-fit:cover}.wv-queue-row span{overflow:hidden;text-overflow:ellipsis}.wv-arm{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:10001;overflow:visible}.wv-wave{position:absolute;inset:0;width:100%;height:100%;overflow:visible}.wv-stage .wd-part[data-kind=progress]{overflow:visible}.wv-stage .wd-edit{outline:none}.wv-stage .wd-part[data-kind=art]{overflow:visible}.wv-stage .fill{height:100%;border-radius:inherit}.wv-stage .wd-gizmo{z-index:20000}`;
 const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
 const hex=c=>'#'+c.map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
 function spread(colors,count=8){return Array.from({length:count},(_,i)=>{const x=i*(colors.length-1)/(count-1),a=rgb(colors[Math.floor(x)]),b=rgb(colors[Math.ceil(x)]);return hex(a.map((v,j)=>v+(b[j]-v)*(x%1)))})}
 function artworkPalette(art){return window.NextUpAudio?.artworkPalette(art)||Promise.resolve([])}
 function choosePalette(s,art){if(s.p.progress_color_source!=='artwork')return;const key=art||'';if(s.paletteArt===key)return;s.paletteArt=key;const fallback=spread(s.p.progress_colors||[s.p.colors.accent,s.p.colors.accent2]);s.paletteCurrent??=fallback;s.paletteFrom=s.paletteCurrent;s.paletteTo=fallback;s.paletteAt=performance.now();artworkPalette(key).then(colors=>{if(s.disposed||s.paletteArt!==key)return;s.paletteFrom=s.paletteCurrent;s.paletteTo=colors.length?spread(colors):fallback;s.paletteAt=performance.now()})}
 function paintPalette(s,now){
  if(s.p.progress_color_source==='neon')return paintStops(s,NextUpAudio.neon(now));
  if(!s.paletteTo)return;const u=reduced.matches?1:clamp((now-s.paletteAt)/650),t=u*u*(3-2*u),colors=s.paletteFrom.map((c,i)=>{const a=rgb(c),b=rgb(s.paletteTo[i]);return hex(a.map((v,j)=>v+(b[j]-v)*t))});s.paletteCurrent=colors;paintStops(s,colors)}
 function paintStops(s,colors){const signature=colors.join(',');if(signature===s.palettePainted)return;s.palettePainted=signature;s.stage.querySelectorAll('.fill').forEach(el=>el.style.background=`linear-gradient(90deg,${signature})`);s.stage.querySelectorAll('.wv-gradient').forEach(el=>el.querySelectorAll('stop').forEach((stop,i)=>stop.setAttribute('stop-color',colors[Math.min(7,i)])));s.stage.querySelectorAll('.wv-knob').forEach(el=>el.setAttribute('fill',colors.at(-1)))}

 function style(){NextUpWidget.style();if(document.getElementById('wv-styles'))return;const n=document.createElement('style');n.id='wv-styles';n.textContent=css;document.head.append(n)}
 function asset(p,id,imageUrl){if(typeof imageUrl==='function')return imageUrl(id);if(id===p.background?.image&&imageUrl)return imageUrl;const base=new URL(imageUrl||location.href,location.href);return base.origin+'/widget-assets/'+id+'.png'+base.search}
 function picture(url,alt=''){if(!url||!(/^(https:\/\/|data:image\/(png|gif);base64,|\/widget-assets\/|https?:\/\/(127\.0\.0\.1|localhost):\d+\/widget-assets\/)/.test(url)))return '';return `<img src="${esc(url)}" alt="${esc(alt)}" referrerpolicy="no-referrer">`}
 function content(s,part,d){const t=d.current?.track||{title:'Nothing playing',artists:[],duration:0},p=s.p;
  const values={song:t.title,artist:(t.artists||[]).join(', '),requester:d.current?.requester||'—',platform:t.provider||'NextUp',duration:NextUpWidget.time(t.duration)};
  const waveId=s.id+'-'+s.layerId;const baseColors=p.progress_colors||[p.colors.accent,p.colors.accent2],stops=p.progress_color_source==='neon'?NextUpAudio.neon(0):p.progress_color_source==='artwork'?spread(baseColors):baseColors;const stopMarkup=stops.map((c,i)=>`<stop offset="${i/(stops.length-1)}" stop-color="${esc(c)}"/>`).join('');const text=(part.text||'').replace(/\{(song|artist|requester|platform|duration)\}/g,(_,k)=>values[k]);
  switch(part.kind){
   case'art':return picture(t.art,'Album artwork')||'<div class="wv-fallback">♫</div>';
   case'image':return picture(part.image_data||(part.asset?asset(p,part.asset,s.imageUrl):''));
   case'brand':return esc(part.text?text:p.label||'Now Playing');
   case'title':return esc(t.title);case'artist':return esc(values.artist);case'requester':return esc(part.text?text:'Requested by '+values.requester);case'text':return esc(text);
   case'progress':return part.progress_style==='wave'?`<svg class="wv-wave" viewBox="0 0 500 24" preserveAspectRatio="none"><defs><linearGradient id="wave-${waveId}" class="wv-gradient" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="500" y2="0">${stopMarkup}</linearGradient><clipPath id="clip-${waveId}"><rect class="wv-progress-clip" width="0" height="24"/></clipPath></defs><path d="M0 12H500" stroke="${esc(p.colors.line)}" stroke-width="3"/><path class="wv-wave-path" fill="none" stroke="url(#wave-${waveId})" stroke-width="4" clip-path="url(#clip-${waveId})"/><circle class="wv-knob" cy="12" r="8" fill="${esc(stops[stops.length-1])}"/></svg>`:`<div class="fill" style="width:0;background:linear-gradient(90deg,${stops.map(esc).join(',')})"></div>`;
   case'time':return '<div class="wv-time"><span class="wv-elapsed">0:00</span><span>'+values.duration+'</span></div>';
   case'equalizer':return `<div class="wd-bars" data-eq-style="${esc(p.equalizer_style||'bars')}" data-eq-response="${esc(JSON.stringify(p.equalizer_response||{}))}" data-eq-color-source="${esc(p.equalizer_color_source||'custom')}" data-eq-art="${esc(t.art||'')}">`+Array.from({length:24},(_,i)=>`<i style="height:${30+i*17%70}%;animation-delay:-${i*.16}s"></i>`).join('')+'</div>';
   case'queue':return `<div class="wv-queue" style="flex-direction:${part.queue_direction==='horizontal'?'row':'column'};gap:${part.queue_gap??10}px">`+(d.items||[]).slice(0,part.queue_count||3).map(row=>`<div class="wv-queue-row">${picture(row.track.art)}<span>${esc(row.track.title)} · ${esc((row.track.artists||[]).join(', '))}</span></div>`.replace('undefined','')).join('')+'</div>';
   default:return '';
  }
 }
 function draw(host,p,current,items,imageUrl,edit=false,fontUrl=null){
  dispose(host);style();host._titleCleanup?.();host._widgetObserver?.disconnect();host.replaceChildren();host.style.aspectRatio=p.canvas.width+'/'+p.canvas.height;
  const stage=document.createElement('div');stage.className='wd-stage wv-stage'+(edit?' wd-edit':'')+(p.background.stars?' wd-space':'');Object.assign(stage.style,{width:p.canvas.width+'px',height:p.canvas.height+'px',borderRadius:(p.surface?.radius??24)+'px',background:p.surface?.transparent?'transparent':'linear-gradient(130deg,var(--panel),var(--bg))'});for(const[k,v]of Object.entries(p.colors))stage.style.setProperty('--'+k,v);host.append(stage);
  stage.classList.toggle('wv-neon',p.progress_color_source==='neon');
  const s={id:++serial,host,stage,p,imageUrl,fontUrl,edit,nodes:new Map(),clean:[],animations:[],shown:null,desired:null,at:performance.now(),sample:0,status:'Paused',swap:null,raf:0,disposed:false};models.set(host,s);
  const resize=()=>stage.style.transform=`scale(${host.clientWidth/p.canvas.width})`;s.observer=new ResizeObserver(resize);s.observer.observe(host);resize();
  if(p.background_data||p.background.image){const img=document.createElement('img'),r=p.background.rect;img.className='wd-background';img.alt='';img.src=p.background_data||asset(p,p.background.image,imageUrl);Object.assign(img.style,{inset:'auto',left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px',opacity:p.background.opacity,objectFit:p.background.fit==='stretch'?'fill':p.background.fit});stage.append(img)}
  NextUpWidget.backgroundEffects(stage,p);
  for(const f of p.fonts||[]){if(fonts.has(f.id))continue;const url=p.font_data?.[f.id]||fontUrl?.(f);if(url){const face=new FontFace('NextUpFont_'+f.id,'url('+JSON.stringify(url)+')');fonts.set(f.id,face);face.load().then(()=>document.fonts.add(face)).catch(()=>{fonts.delete(f.id);host.dispatchEvent(new CustomEvent('widget-font-error',{bubbles:true,detail:'A custom font could not load.'}))})}}
  const d={current,items,status:edit?'Playing':'Paused',progress:0};
  for(const[id,part]of Object.entries(p.elements)){
   if(!part.visible||(part.kind==='equalizer'&&!p.equalizer))continue;
   const el=document.createElement('div'),visual=document.createElement('div');el.className='wd-part';el.dataset.part=id;el.dataset.kind=part.kind;
   Object.assign(el.style,{left:part.x+'px',top:part.y+'px',width:part.w+'px',height:part.h+'px',fontSize:part.size+'px',fontWeight:part.weight||400,letterSpacing:(part.spacing||0)+'px',fontFamily:stacks[part.font]||'NextUpFont_'+part.font+',sans-serif',textAlign:part.align||'left',color:part.color&&part.color!=='transparent'?part.color:part.kind==='artist'?'var(--accent2)':part.kind==='requester'||part.kind==='time'?'var(--muted)':'var(--text)',opacity:part.opacity??1,borderRadius:(part.radius||0)+'px',transform:`rotate(${part.rotation||0}deg)`,zIndex:part.z||0});
   visual.className='wv-visual'+(part.kind==='art'&&part.vinyl?' wv-disc':'')+(['title','artist','brand','requester','text'].includes(part.kind)?' wv-text':'');
   Object.assign(visual.style,{background:part.gradient&&part.gradient!=='transparent'?`linear-gradient(135deg,${part.fill||'transparent'},${part.gradient})`:part.fill&&part.fill!=='transparent'?part.fill:part.kind==='progress'&&part.progress_style!=='wave'?'var(--line)':'',border:part.border?`${part.border}px solid ${part.border_color}`:'',overflow:part.kind==='progress'?'visible':'hidden'});
   if(edit){el.tabIndex=0;el.setAttribute('aria-label','Move '+part.name)}el.append(visual);stage.append(el);s.nodes.set(id,{el,visual,part,signature:'',cleanup:null,motion:null});
  }
  setData(s,d);buildArm(s);buildBorder(s);s.raf=requestAnimationFrame(t=>tick(s,t));return stage;
 }
 function motion(s,n){n.motion?.cancel();n.motion=null;const m=n.part.motion||{};if((s.edit&&!s.previewMotion)||reduced.matches||!m.type||m.type==='none')return;let frames;
  if(m.type==='spin')frames=[{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}];
  if(m.type==='float')frames=[{transform:'translateY(0)'},{transform:`translateY(-${m.amplitude||8}px)`},{transform:'translateY(0)'}];
  if(m.type==='pulse')frames=[{transform:'scale(1)',opacity:1},{transform:`scale(${1+(m.amplitude??8)/100})`,opacity:.65},{transform:'scale(1)',opacity:1}];
  if(m.type==='custom')frames=m.frames.map(f=>({offset:f.offset,transform:`translate(${f.x}px,${f.y}px) rotate(${f.rotate}deg) scale(${f.scale})`,opacity:f.opacity}));
  if(frames)n.motion=n.visual.animate(frames,{duration:(m.seconds||18)*1000,iterations:Infinity,direction:m.direction||'normal',easing:m.type==='spin'?'linear':'ease-in-out'});
 }
 function setData(s,d){choosePalette(s,d.current?.track.art);s.palettePainted='';s.shown=d;s.shownKey=key(d);s.sample=d.progress||0;s.at=performance.now();s.status=d.status;s.host.dataset.songTitle=d.current?.track.title||'';
  for(const[id,n]of s.nodes){s.layerId=id;const html=content(s,n.part,d);if(html!==n.signature){n.cleanup?.();n.visual.innerHTML=html;n.signature=html;n.visual.querySelectorAll('img').forEach(img=>img.style.objectFit=n.part.fit||'cover');if(n.part.kind==='title'&&n.part.scroll!==false)n.cleanup=NextUpWidget.scrollTitle(n.visual)}if(!n.motion)motion(s,n)}
 }
 function buildArm(s){if(s.p.transition!=='robot'||!s.p.robot?.target)return;const rb=s.p.robot,id='wv'+s.id;const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('wv-arm');svg.setAttribute('viewBox',`0 0 ${s.p.canvas.width} ${s.p.canvas.height}`);svg.setAttribute('aria-hidden','true');svg.innerHTML=ARM_TEMPLATE.replaceAll('url(#metal)',`url(#${id}metal)`).replaceAll('url(#joint)',`url(#${id}joint)`).replace('id="metal"',`id="${id}metal"`).replace('id="joint"',`id="${id}joint"`).replaceAll('#a6b5c4',esc(rb.metal)).replaceAll('#252d39',esc(rb.grip));s.stage.append(svg);s.arm=svg;s.armQuery=name=>svg.querySelector('[data-arm="'+name+'"]');
  if(rb.mount){const circle=document.createElementNS(svg.namespaceURI,'circle');for(const[k,v]of Object.entries({cx:rb.base_x,cy:rb.base_y,r:28*s.p.canvas.width/1080,fill:rb.accent,stroke:'#ffffff55','stroke-width':2}))circle.setAttribute(k,v);svg.prepend(circle)}
 }
 function armAt(s,wrist,grip,opacity){if(!s.arm)return;s.armQuery('armGroup').setAttribute('opacity',opacity);if(!opacity)return;const r=s.p.robot,part=s.p.elements[r.target],base={x:r.base_x,y:r.base_y},points=[{x:r.rest_x,y:r.rest_y},{x:r.lift_x,y:r.lift_y},{x:part.x+part.w/2,y:part.y+part.h/2-143*part.w/290}],reach=Math.max(...points.map(p=>Math.hypot(p.x-base.x,p.y-base.y)))*1.025,l1=reach*.51,l2=reach*.49,dx=wrist.x-base.x,dy=wrist.y-base.y,d=clamp(Math.hypot(dx,dy),Math.abs(l1-l2)+.01,l1+l2-.01),a=Math.atan2(dy,dx)+Math.acos(clamp((l1*l1+d*d-l2*l2)/(2*l1*d),-1,1)),elbow={x:base.x+l1*Math.cos(a),y:base.y+l1*Math.sin(a)};
  for(const[name,a,b,width]of [['upper',base,elbow,28],['fore',elbow,wrist,22]]){const el=s.armQuery(name),len=Math.hypot(b.x-a.x,b.y-a.y),w=width*s.p.canvas.width/1080;el.setAttribute('transform',`translate(${a.x} ${a.y}) rotate(${Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI})`);el.innerHTML=`<rect y="${-w/2}" width="${len}" height="${w}" rx="${w/2}" fill="url(#wv${s.id}metal)" stroke="#172331" stroke-width="2"/><path d="M20 0H${Math.max(20,len-20)}" stroke="${esc(s.p.robot.grip)}" stroke-width="${w*.25}"/><path d="M20 ${-w*.3}H${Math.max(20,len-20)}" stroke="#ffffff70"/>`}
  for(const[name,p]of [['elbow',elbow],['wristJoint',wrist]]){s.armQuery(name).setAttribute('cx',p.x);s.armQuery(name).setAttribute('cy',p.y)}
  s.armQuery('hand').setAttribute('transform',`translate(${wrist.x} ${wrist.y}) scale(${part.w/290})`);s.armQuery('jawLeft').setAttribute('transform',`translate(${-15*(1-grip)} 0)`);s.armQuery('jawRight').setAttribute('transform',`translate(${15*(1-grip)} 0)`);
 }
 function tick(s,now){if(s.disposed||!s.host.isConnected){dispose(s.host);return}const playing=!!s.previewMotion||(s.status==='Playing'&&(s.edit||now-s.at<6000));s.host.classList.toggle('playing',playing);
  paintPalette(s,now);paintBorder(s,now);const swap=s.swap;let carry={x:0,y:0},contentOpacity=1;
  if(swap){const robot=s.p.transition==='robot'&&!reduced.matches&&s.arm,duration=(robot?s.p.robot.seconds:s.p.transition_seconds||.6)*1000,u=clamp((now-swap.start)/duration);s.host.dataset.transitionPhase=u<.5?'out':'in';
   if(robot){const p=s.p.elements[s.p.robot.target],r=s.p.robot,offset=143*p.w/290,pick={x:p.x+p.w/2,y:p.y+p.h/2-offset},rest={x:r.rest_x,y:r.rest_y},lift={x:r.lift_x,y:r.lift_y},age=u*4.7;let wrist=pick,grip=0;
    if(age<1.1)wrist=mix(rest,pick,age/1.1);else if(age<1.4)grip=ease((age-1.1)/.3);else if(age<2.35){wrist=mix(pick,lift,(age-1.4)/.95);grip=1;carry={x:wrist.x-pick.x,y:wrist.y-pick.y}}else if(age<3.4){wrist=mix(lift,pick,(age-2.35)/1.05);grip=1;carry={x:wrist.x-pick.x,y:wrist.y-pick.y}}else if(age<3.75)grip=1-ease((age-3.4)/.35);else wrist=mix(pick,rest,(age-3.75)/.95);
    armAt(s,wrist,grip,clamp(Math.min(age/.2,(4.7-age)/.3)));contentOpacity=age<2.35?1-ease((age-1.5)/.6):ease((age-2.45)/.75);
   }else{contentOpacity=u<.5?1-ease(u*2):ease((u-.5)*2);if(s.p.transition==='slide')s.stage.style.translate=`${(u<.5?-1:1)*(1-contentOpacity)*40}px 0`;if(s.p.transition==='fold')s.stage.style.clipPath=`inset(${(1-contentOpacity)*49}% ${(1-contentOpacity)*49}% round 24px)`;}
   if(u>=.5&&!swap.committed){setData(s,s.desired);swap.committed=true;if(s.desired.status==='Playing')s.at=s.receivedAt}
   if(u>=1){s.swap=null;contentOpacity=1;carry={x:0,y:0};s.stage.style.translate='';s.stage.style.clipPath='';s.host.dataset.transitionPhase='idle';if(key(s.desired)!==s.shownKey)request(s.host,s.desired)}
  }
  for(const[id,n]of s.nodes){const isRecord=id===s.p.robot?.target&&s.p.transition==='robot';n.el.style.translate=isRecord?`${carry.x}px ${carry.y}px`:'';n.el.style.opacity=(n.part.opacity??1)*(s.swap&&!isRecord&&n.part.kind!=='shape'&&n.part.kind!=='image'?contentOpacity:1);
   if(n.motion){const run=(!n.part.motion.playing_only||playing)&&!(s.swap&&isRecord)&&!reduced.matches;if(run&&n.motion.playState!=='running')n.motion.play();if(!run&&n.motion.playState==='running')n.motion.pause()}
  }
  const duration=s.shown?.current?.track.duration||0,pos=Math.min(duration,s.sample+(playing?Math.min(5,(now-s.at)/1000):0)),fraction=duration?pos/duration:0;s.stage.querySelectorAll('.fill').forEach(el=>el.style.width=fraction*100+'%');s.stage.querySelectorAll('.wv-elapsed').forEach(el=>el.textContent=NextUpWidget.time(pos));s.stage.querySelectorAll('.wv-progress-clip').forEach(el=>el.setAttribute('width',fraction*500));s.stage.querySelectorAll('.wv-knob').forEach(el=>el.setAttribute('cx',fraction*500));s.stage.querySelectorAll('.wv-gradient').forEach(el=>el.setAttribute('x2',Math.max(1,fraction*500)));
  if(s.stage.querySelector('.wv-wave-path')){let path='';for(let x=0;x<=500;x+=3)path+=(x?'L':'M')+x+' '+(12+Math.sin(x/8+(playing&&!reduced.matches?now/800:0))*3).toFixed(2);s.stage.querySelectorAll('.wv-wave-path').forEach(el=>el.setAttribute('d',path))}
  s.raf=requestAnimationFrame(t=>tick(s,t));
 }

 function borderPoint(t,p){const x=p.x,y=p.y,w=p.w,h=p.h,r=Math.max(.001,Math.min(p.radius||0,w/2,h/2)),ls=[w-2*r,Math.PI*r/2,h-2*r,Math.PI*r/2,w-2*r,Math.PI*r/2,h-2*r,Math.PI*r/2];let v=((t%1+1)%1)*ls.reduce((a,b)=>a+b,0),i=0;while(i<7&&v>ls[i])v-=ls[i++];const u=v/ls[i];switch(i){case 0:return[x+r+v,y];case 1:{const a=-Math.PI/2+u*Math.PI/2;return[x+w-r+r*Math.cos(a),y+r+r*Math.sin(a)]}case 2:return[x+w,y+r+v];case 3:{const a=u*Math.PI/2;return[x+w-r+r*Math.cos(a),y+h-r+r*Math.sin(a)]}case 4:return[x+w-r-v,y+h];case 5:{const a=Math.PI/2+u*Math.PI/2;return[x+r+r*Math.cos(a),y+h-r+r*Math.sin(a)]}case 6:return[x,y+h-r-v];default:{const a=Math.PI+u*Math.PI/2;return[x+r+r*Math.cos(a),y+r+r*Math.sin(a)]}}}
 function buildBorder(s){const b=s.p.border_motion,p=s.p.elements[b?.target];if(!b||b.enabled===false||!p||p.kind!=='shape'||!p.visible)return;const c=document.createElement('canvas'),w=s.p.canvas.width,h=s.p.canvas.height,scale=Math.min(devicePixelRatio||1,2,Math.sqrt(4000000/(w*h)));c.width=Math.ceil(w*scale);c.height=Math.ceil(h*scale);c.setAttribute('aria-hidden','true');Object.assign(c.style,{position:'absolute',inset:0,width:w+'px',height:h+'px',pointerEvents:'none',zIndex:p.z||0});s.stage.append(c);s.border=c.getContext('2d');s.border.scale(scale,scale);s.border.lineCap='round';}
 // Store past light positions in canvas coordinates. Moving the shape must not
 // rotate or translate the already-emitted tail with the current frame.
 function paintBorder(s,now){if(!s.border)return;const g=s.border,b=s.p.border_motion,p=s.p.elements[b.target],w=s.p.canvas.width,h=s.p.canvas.height;g.clearRect(0,0,w,h);if(!p?.visible)return;
  const visual=s.nodes.get(b.target)?.visual,style=visual?getComputedStyle(visual):null,local=style&&style.transform!=='none'?new DOMMatrix(style.transform):new DOMMatrix(),opacity=(p.opacity??1)*(style?Number(style.opacity):1),cx=p.x+p.w/2,cy=p.y+p.h/2;
  const world=new DOMMatrix().translate(cx,cy).rotate(p.rotation||0).multiply(local).translate(-cx,-cy),matrix=[world.a,world.b,world.c,world.d,world.e,world.f],phase=reduced.matches?.19:now/(b.seconds*1000),r=Math.min(p.radius||0,p.w/2,p.h/2),circumference=2*(p.w+p.h-4*r)+2*Math.PI*r,length=Math.max(8,circumference*(b.trail??.1));
  const point=(phase,m)=>{const [x,y]=borderPoint(phase,p);return {x:m[0]*x+m[2]*y+m[4],y:m[1]*x+m[3]*y+m[5]}};
  const old=s.borderPose,delta=old?now-old.at:0; s.borderTrails??=[[],[]];
  if(!old||delta>250||delta<0||old.reduced!==reduced.matches)s.borderTrails=[[],[]];
  for(let n=0;n<2;n++){const trail=s.borderTrails[n];
   if(reduced.matches){trail.length=0;for(let i=0;i<=64;i++)trail.push({...point(phase+n*.5-(b.trail??.1)*(1-i/64),matrix),at:now})}
   else{const steps=old&&delta>0&&delta<=250?Math.min(30,Math.ceil(delta/(1000/120))):1;for(let i=1;i<=steps;i++){const t=i/steps,m=old&&delta<=250?matrix.map((v,j)=>old.matrix[j]+(v-old.matrix[j])*t):matrix,ph=old&&delta<=250?old.phase+(phase-old.phase)*t:phase;trail.push({...point(ph+n*.5,m),at:now-delta*(1-t)})}}
   while(trail.length>512||trail.length>2&&now-trail[0].at>3000)trail.shift();
   // Trim by travelled distance, not frame count, to keep the tail consistent.
   let distance=0,cut=0;for(let i=trail.length-1;i>0;i--){const a=trail[i-1],z=trail[i],d=Math.hypot(z.x-a.x,z.y-a.y);if(distance+d>length){const t=(length-distance)/(d||1);trail[i-1]={x:z.x+(a.x-z.x)*t,y:z.y+(a.y-z.y)*t,at:a.at};cut=i-1;break}distance+=d}if(cut)trail.splice(0,cut);
   drawTrail(g,trail,b.colors[n],b,opacity,length);
  }
  s.borderPose={at:now,matrix,phase,reduced:reduced.matches};
 }
 function drawTrail(g,history,color,b,opacity,targetLength){if(history.length<2)return;
  const distances=[0];for(let i=1;i<history.length;i++)distances.push(distances[i-1]+Math.hypot(history[i].x-history[i-1].x,history[i].y-history[i-1].y));const length=distances.at(-1);if(length<.01)return;
  const count=Math.min(96,Math.max(3,Math.ceil(length/3))),points=[];let cursor=1;
  for(let i=0;i<=count;i++){const d=length*i/count;while(cursor<distances.length-1&&distances[cursor]<d)cursor++;const a=history[cursor-1],z=history[cursor],t=(d-distances[cursor-1])/(distances[cursor]-distances[cursor-1]||1);points.push({x:a.x+(z.x-a.x)*t,y:a.y+(z.y-a.y)*t})}
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)).join(','),width=b.width??1.65,mid=(a,z)=>({x:(a.x+z.x)/2,y:(a.y+z.y)/2});
  g.save();g.lineCap='round';g.lineJoin='round';
  for(let pass=0;pass<2;pass++){let from=points[0];for(let i=1;i<points.length;i++){const control=points[i],to=i===points.length-1?control:mid(control,points[i+1]),u=(i-1)/(points.length-1),v=i/(points.length-1),gradient=g.createLinearGradient(from.x,from.y,to.x+.0001,to.y);gradient.addColorStop(0,`rgba(${rgb},${Math.pow(u,1.6)})`);gradient.addColorStop(1,`rgba(${rgb},${Math.pow(v,1.6)})`);g.strokeStyle=gradient;g.globalAlpha=opacity*(pass?.88:.22);g.lineWidth=width*(.12+.88*Math.pow(v,.7))*(pass?1:3);g.shadowColor=color;g.shadowBlur=pass?0:(b.glow??5);g.beginPath();g.moveTo(from.x,from.y);g.quadraticCurveTo(control.x,control.y,to.x,to.y);g.stroke();from=to}}
  const head=points.at(-1);g.globalAlpha=opacity*.8*Math.min(1,length/8);g.shadowBlur=b.glow??5;g.shadowColor=color;g.fillStyle='#f7f9ff';g.beginPath();g.arc(head.x,head.y,width*.42,0,Math.PI*2);g.fill();g.restore();
 }
 function previewMotion(host,enabled){const s=models.get(host);if(!s||!s.edit)return;s.previewMotion=enabled;for(const n of s.nodes.values())motion(s,n)}
 function sample(host,status,progress){const s=models.get(host);if(s){s.sample=progress;s.status=status;s.at=performance.now()}}
 function request(host,d){
  let s=models.get(host);if(!s||s.edit||JSON.stringify(s.p)!==JSON.stringify(d.p)){draw(host,d.p,d.current,d.items,d.imageUrl,false,d.fontUrl);s=models.get(host);setData(s,d)}
  // A player handoff can take several overlay polls. Do not swap the
  // outgoing disc for an empty player or commit a blank frame mid-lift.
  const now=performance.now(),next=key(d);
  if(s.arm&&!next){
   if(s.swap)return;
   if(s.shownKey){
    s.lastDisc=s.shownKey;
    s.gapAt??=now;
    s.status='Paused';
    if(now-s.gapAt<6000)return;
   }
  }
  const previous=s.shownKey||(s.arm&&s.lastDisc);
  if(next){s.gapAt=null;s.lastDisc=next}
  s.desired=d;s.receivedAt=now;
  if(s.swap){
   if(s.swap.committed&&s.shownKey===next)setData(s,d);
   return;
  }
  if(previous&&next&&previous!==next&&s.p.transition!=='none'){
   s.swap={start:now,committed:false};
   return;
  }
  setData(s,d);
 }
 function present(host,p,current,items,imageUrl,fontUrl,status,progress){request(host,{p,current,items,imageUrl,fontUrl,status,progress})}
 function dispose(host){const s=models.get(host);if(!s)return;s.disposed=true;cancelAnimationFrame(s.raf);s.observer.disconnect();for(const n of s.nodes.values()){n.cleanup?.();n.motion?.cancel()}models.delete(host)}
 function hide(host){const s=models.get(host);if(s){s.status='Paused';s.at=0;s.desired={...s.desired,status:'Paused'};s.host.classList.remove('playing')}}
 const ARM_TEMPLATE="<defs><linearGradient id=\"metal\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop stop-color=\"#eff4f8\"/><stop offset=\".17\" stop-color=\"#6f7e8d\"/><stop offset=\".35\" stop-color=\"#d7e0e9\"/><stop offset=\".5\" stop-color=\"#a6b5c4\"/><stop offset=\".74\" stop-color=\"#344454\"/><stop offset=\".88\" stop-color=\"#9faebc\"/><stop offset=\"1\" stop-color=\"#d7e2ed\"/></linearGradient><radialGradient id=\"joint\"><stop stop-color=\"#293641\"/><stop offset=\".42\" stop-color=\"#b9c8d7\"/><stop offset=\".57\" stop-color=\"#475966\"/><stop offset=\".74\" stop-color=\"#d4e0ed\"/><stop offset=\"1\" stop-color=\"#2e3c4d\"/></radialGradient></defs><g data-arm=\"armGroup\" class=\"arm-group\" opacity=\"0\"><g data-arm=\"upper\"></g><g data-arm=\"fore\"></g><circle data-arm=\"elbow\" r=\"18\" fill=\"url(#joint)\" stroke=\"#18222e\" stroke-width=\"2\"/><circle data-arm=\"wristJoint\" r=\"13\" fill=\"url(#joint)\" stroke=\"#192630\" stroke-width=\"2\"/><g data-arm=\"hand\"><path d=\"M-18 0H18V12H-18Z\" fill=\"url(#metal)\" stroke=\"#203042\"/><path d=\"M-18 10H-106M18 10H106\" fill=\"none\" stroke=\"#142333\" stroke-width=\"17\" stroke-linecap=\"round\"/><path d=\"M-18 10H-106M18 10H106\" fill=\"none\" stroke=\"url(#metal)\" stroke-width=\"12\" stroke-linecap=\"round\"/><path d=\"M-92 10H-34M34 10H92\" stroke=\"#253644\" stroke-width=\"3\"/><g data-arm=\"jawLeft\"><path d=\"M-106 10L-143 39V129L-133 145\" fill=\"none\" stroke=\"#1b2834\" stroke-width=\"17\" stroke-linejoin=\"round\"/><path d=\"M-106 10L-143 39V129L-133 145\" fill=\"none\" stroke=\"url(#metal)\" stroke-width=\"11\" stroke-linejoin=\"round\"/><rect x=\"-140\" y=\"128\" width=\"10\" height=\"23\" rx=\"4\" fill=\"#252d39\" stroke=\"#7b8ea4\"/><circle cx=\"-107\" cy=\"10\" r=\"6\" fill=\"url(#joint)\"/></g><g data-arm=\"jawRight\"><path d=\"M106 10L143 39V129L133 145\" fill=\"none\" stroke=\"#1b2834\" stroke-width=\"17\" stroke-linejoin=\"round\"/><path d=\"M106 10L143 39V129L133 145\" fill=\"none\" stroke=\"url(#metal)\" stroke-width=\"11\" stroke-linejoin=\"round\"/><rect x=\"130\" y=\"128\" width=\"10\" height=\"23\" rx=\"4\" fill=\"#252d39\" stroke=\"#7b8ea4\"/><circle cx=\"107\" cy=\"10\" r=\"6\" fill=\"url(#joint)\"/></g><circle cy=\"9\" r=\"3\" fill=\"#abf3e3\"/></g></g>";
 return {render:draw,present,dispose,hide,sample,previewMotion};
})();
