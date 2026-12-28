/* Layout and local editing state only. The exported widget stays declarative. */
'use strict';
const studioLocks=new Set();
const studioHistory={past:[],future:[],snapshot:null};
let studioZoom=1,studioObserver,studioTab='design';

// Both the layer selector and its parent scroll independently in Compact.
function studioScroll(){
 const list=$('#we-part'),side=$('.ws-controls');
 if(!list||!side)return null;
 return {layer:list.scrollTop,side:side.scrollTop,inspector:$('.studio-inspector').scrollTop};
}
function restoreStudioScroll(pos){
 const list=$('#we-part'),side=$('.ws-controls');
 if(!pos||!list||!side)return;
 list.scrollTop=pos.layer;
 side.scrollTop=pos.side;
 $('.studio-inspector').scrollTop=pos.inspector;
}
function studioSelectLayer(){
 const list=$('#we-part');
 if(list.value===widgetSelected)return;
 const pos=studioScroll();
 list.value=widgetSelected;
 restoreStudioScroll(pos);
}
function composeStudio(root){
  const find=s=>root.querySelector(s);
  const layout=find('.ws-layout'), side=find('.ws-controls'), work=find('.ws-workspace');
  const advanced=find('.ws-inspector'), fields=find('#we-v3-fields');
  const top=document.createElement('div');
  top.className='studio-bar';
  top.innerHTML='<button data-nav="home" title="Return to Home">← Home</button><strong>Widget Studio</strong><button id="studio-library">Library &amp; OBS</button>';
  top.append(find('#we-name').closest('label'),find('#we-status'),find('#we-export'),find('#we-save'),find('#we-save-new'));
  root.prepend(top);
  find('#we-name').parentElement.firstChild.remove();
  find('#we-name').setAttribute('aria-label','Widget name');
  find('#we-export').textContent='Export JSON';
  find('#we-save').textContent='Save';
  find('#we-save-new').textContent='Save as new';
  find('#we-preview-saved').textContent='Preview saved';
  find('#we-copy').textContent='Copy OBS URL';
  find('#we-live').nextSibling.textContent=' Apply edits live';
  find('#we-live').closest('label').title='Update the saved widget in OBS as you edit';
  const tools=find('.ws-preview-heading');
  tools.querySelector('span').remove();
  tools.insertAdjacentHTML('afterbegin','<button id="studio-undo" title="Undo" aria-label="Undo">↶</button><button id="studio-redo" title="Redo" aria-label="Redo">↷</button><button id="zoom-out" aria-label="Zoom out">−</button><button id="zoom-fit" title="Fit widget to view">Fit</button><button id="zoom-in" aria-label="Zoom in">+</button>');
  find('#ws-animate').textContent='Preview swap';
  const plane=document.createElement('div');
  plane.className='studio-plane';
  tools.after(plane);
  plane.append(find('#we-preview'));
  work.querySelector('.hint').textContent='Drag to move · Shift keeps proportions · Alt bypasses snapping';
  work.querySelector('.savebar').prepend(find('#we-canvas-size'));
  side.querySelector('.hint').remove();
  side.querySelector('.ws-import').before(find('#we-new'));
  const importLabel=find('.ws-import');
  importLabel.firstChild.textContent='Import JSON';
  const stack=find('#we-part');
  stack.size=8;
  stack.parentElement.insertAdjacentHTML('afterend','<button id="studio-lock" aria-pressed="false" title="Prevent dragging, resizing and nudging the selected layer">Lock position</button>');
  stack.parentElement.after(find('#we-visible').closest('label'));
  side.append(find('#we-upgrade-row'),find('#wv-kind').closest('.row'));
  for(const [id,label] of Object.entries({'wv-duplicate':'Duplicate','wv-delete':'Delete','wv-front':'Forward','wv-back':'Backward'}))find('#'+id).textContent=label;
  find('#wv-demo').remove();
  const inspector=document.createElement('div');
  inspector.className='studio-inspector';
  inspector.innerHTML='<div class="studio-tabs"><button data-inspect="design">Design</button><button data-inspect="motion">Motion</button><button data-inspect="canvas">Canvas</button></div><strong id="studio-selection"></strong>';
  const effects=[...side.querySelectorAll('.ws-effects')];
  const geometry=advanced.querySelector('.fieldgrid'), fonts=find('#we-font').closest('details');
  const canvas=[find('.ws-naming'),find('#we-image').closest('details'),find('[data-we-color]').closest('details')];
  layout.append(inspector);
  inspector.append(geometry,find('#we-scale-text').closest('label'),fonts,fields,...effects,...canvas);
  const mark=(el,tab)=>{el.dataset.section=tab};
  for(const el of [geometry,fonts,find('#we-scale-text').closest('label'),find('[data-wv]').closest('.fieldgrid'),find('#wv-layer-fields .hint'),effects[0],effects[2]])mark(el,'design');
  for(const el of canvas)mark(el,'canvas');
  for(const el of [find('[data-wv-motion]').closest('.fieldgrid'),find('#wv-keyframes').closest('details'),effects[1]])mark(el,'motion');
  for(const el of fields.firstElementChild.children)mark(el,el.querySelector('[id^="wv-transition"]')?'motion':'canvas');
  advanced.remove();
  root.querySelector(':scope > h2').remove();
  root.querySelector(':scope > p').remove();
}

function resetStudio(){
  studioLocks.clear();
  studioZoom=1;
  studioTab='design';
  Object.assign(studioHistory,{past:[],future:[],snapshot:null});
  document.body.classList.remove('studio-library');
}
function studioSnapshot(){
  // Asset strings are immutable. Keep them separate from the copy of editable geometry.
  const {background_data,font_data,...data}=widgetDraft;
  return {draft:{...structuredClone(data),background_data,font_data:{...font_data}},selected:widgetSelected};
}
function recordStudioChange(){
  const h=studioHistory;
  if(h.snapshot)h.past.push(h.snapshot);
  if(h.past.length>25)h.past.shift();
  h.future.length=0;
  h.snapshot=studioSnapshot();
  studioButtons();
}
function studioButtons(){
  if(!$('#studio-undo'))return;
  $('#studio-undo').disabled=!studioHistory.past.length;
  $('#studio-redo').disabled=!studioHistory.future.length;
}
function studioRestore(redo){
  const h=studioHistory,from=redo?h.future:h.past;
  if(!from.length||widgetDrag)return;
  (redo?h.past:h.future).push(studioSnapshot());
  const prev=from.pop(),id=widgetDraft.id;
  widgetDraft=prev.draft;
  widgetDraft.id=id;
  widgetSelected=prev.selected;
  widgetDirty=true;
  widgetLive=false;
  clearTimeout(widgetSaveTimer);
  widgetEditorMount();
  widgetStatus();
}
function syncStudioSelection(){
  const lock=$('#studio-lock');
  if(!lock)return;
  const locked=studioLocks.has(widgetSelected);
  lock.disabled=!widgetPart();
  lock.setAttribute('aria-pressed',String(locked));
  lock.textContent=locked?'Unlock position':'Lock position';
  $('#studio-selection').textContent=widgetSelected==='background'?'Background image':widgetLayerLabel(widgetSelected)||'No layer';
  if(widgetSelected==='background')widgetAdvancedControls();
}
function studioInspect(tab){
  studioTab=tab;
  const inspector=$('.studio-inspector');
  inspector.dataset.tab=tab;
  inspector.querySelectorAll('[data-inspect]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.inspect===tab)));
  if(inspector.dataset.lastTab!==tab)inspector.scrollTop=0;
  inspector.dataset.lastTab=tab;
}
function studioFit(){
  const host=$('#we-preview'),plane=$('.studio-plane');
  if(!host||!plane?.clientWidth)return;
  const c=widgetDraft.canvas;
  const width=Math.min(plane.clientWidth-32,(plane.clientHeight-32)*c.width/c.height);
  host.style.width=Math.max(1,width*studioZoom)+'px';
  $('#zoom-fit').textContent=studioZoom===1?'Fit':Math.round(studioZoom*100)+'%';
}
function studioSnap(p,drag,bypass){
  for(const [axis,size,span] of [['x','w','width'],['y','h','height']]){
    const center=(widgetDraft.canvas[span]-p[size])/2;
    const snap=!bypass&&Math.abs(center-p[axis])*drag.scale<4;
    if(snap)p[axis]=center;
    drag.host.classList.toggle('snap-'+axis,snap);
  }
}
function mountStudio(){
  const plane=$('.studio-plane');
  if(!plane)return;
  studioHistory.snapshot=studioSnapshot();
  studioButtons();
  syncStudioSelection();
  studioInspect(studioTab);
  $('#wv-kind').closest('.row').hidden=widgetDraft.format!=='nextup-widget-v3';
  studioObserver?.disconnect();
  studioObserver=new ResizeObserver(studioFit);
  studioObserver.observe(plane);
  studioFit();
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b||!$('#widget-editor'))return;
  if(b.dataset.inspect)studioInspect(b.dataset.inspect);
  switch(b.id){
    case 'studio-library':case 'studio-return':
      notice('');
      document.body.classList.toggle('studio-library',b.id==='studio-library');
      window.scrollTo(0,0);break;
    case 'studio-lock':
      if(!studioLocks.delete(widgetSelected))studioLocks.add(widgetSelected);
      widgetControls();break;
    case 'studio-undo':case 'studio-redo':studioRestore(b.id==='studio-redo');break;
    case 'zoom-fit':case 'zoom-in':case 'zoom-out':
      studioZoom=b.id==='zoom-fit'?1:widgetLimit(studioZoom+(b.id==='zoom-in'?.25:-.25),.25,4);
      studioFit();break;
  }
});
document.addEventListener('keydown',e=>{
  if(!e.target.closest('#widget-editor')||e.target.closest('input,select,textarea')||!(e.ctrlKey||e.metaKey))return;
  if(['z','y'].includes(e.key.toLowerCase())){
    e.preventDefault();
    studioRestore(e.shiftKey||e.key.toLowerCase()==='y');
  }
});
