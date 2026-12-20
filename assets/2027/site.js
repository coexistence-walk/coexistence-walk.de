'use strict';
const menu = document.querySelector('.menu'), nav = document.querySelector('.nav');
function closeMenu(focus=false){if(!menu||!nav)return;nav.classList.remove('open');menu.setAttribute('aria-expanded','false');nav.querySelectorAll('details').forEach(d=>d.open=false);if(focus)menu.focus();}
if(menu&&nav){menu.addEventListener('click',()=>{const open=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(open));});nav.addEventListener('click',e=>{if(e.target.closest('a'))closeMenu();});document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(nav.classList.contains('open'))closeMenu(true);else nav.querySelectorAll('details[open]').forEach(d=>{d.open=false;d.querySelector('summary').focus();});}});document.addEventListener('click',e=>{if(!nav.contains(e.target)&&!menu.contains(e.target))closeMenu();});matchMedia('(max-width:1100px)').addEventListener('change',()=>closeMenu());}
const cd=document.querySelector('[data-countdown]');
if(cd){const start=Date.parse(cd.dataset.start),end=Date.parse(cd.dataset.end);const tick=()=>{let left=Math.floor((start-Date.now())/1000);if(left<=0){cd.hidden=true;document.querySelector('#countdown-status').textContent=Date.now()<end?'Der Veranstaltungszeitraum läuft.':'Der Veranstaltungszeitraum ist beendet.';return;}const units=[Math.floor(left/86400),Math.floor(left/3600)%24,Math.floor(left/60)%60,left%60];cd.querySelectorAll('b').forEach((el,i)=>el.textContent=String(units[i]).padStart(2,'0'));};tick();setInterval(tick,1000);}
const search=document.querySelector('[data-search]'),category=document.querySelector('[data-category]'),cards=[...document.querySelectorAll('[data-filter-item]')],result=document.querySelector('[data-results]');
function filter(){let count=0;const q=(search?.value||'').trim().toLocaleLowerCase('de');cards.forEach(card=>{const show=(!category||!category.value||card.dataset.category===category.value)&&(!q||card.textContent.toLocaleLowerCase('de').includes(q));card.hidden=!show;if(show)count++;});if(result)result.textContent=`${count} ${count===1?'Eintrag':'Einträge'}`;}
search?.addEventListener('input',filter);category?.addEventListener('change',filter);if(search||category)filter();
// Shared, accessible image viewer. Explicit download links keep their native behaviour.
const imageDialog = document.getElementById('image-dialog');
if (imageDialog && typeof imageDialog.showModal === 'function') {
  const picture = imageDialog.querySelector('.image-dialog-picture');
  const caption = imageDialog.querySelector('.image-dialog-caption');
  const error = imageDialog.querySelector('.image-dialog-error');
  const close = imageDialog.querySelector('.image-dialog-close');
  let opener = null;
  // Blog images without another link can also be viewed. Leave navigation and logos alone.
  document.querySelectorAll('main .prose img, main .article-list img').forEach(img => {
    if (img.closest('a,button') || !img.getAttribute('src')) return;
    const link = document.createElement('a');
    link.className = 'image-zoom'; link.dataset.imageOpen = '';
    link.href = img.getAttribute('src');
    link.setAttribute('aria-label', (img.alt || 'Beitragsbild') + ' – vergrößern');
    img.before(link); link.append(img);
  });
  document.addEventListener('click', event => {
    const trigger = event.target.closest('a[data-image-open]');
    if (!trigger || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || trigger.hasAttribute('download')) return;
    event.preventDefault();
    if (imageDialog.open) return;
    opener = trigger;
    const thumb = trigger.querySelector('img');
    picture.alt = thumb?.alt || trigger.dataset.imageCaption || 'Bild in Großansicht';
    caption.textContent = trigger.dataset.imageCaption || thumb?.alt || '';
    error.hidden = true;
    picture.hidden = false;
    picture.src = trigger.href;
    imageDialog.showModal();
    document.body.classList.add('image-dialog-open');
    close.focus({preventScroll:true});
  });
  picture.addEventListener('error', () => { if (imageDialog.open) { error.hidden = false; picture.hidden = true; } });
  close.addEventListener('click', () => imageDialog.close());
  imageDialog.addEventListener('click', event => { if (event.target === imageDialog) imageDialog.close(); });
  imageDialog.addEventListener('close', () => {
    document.body.classList.remove('image-dialog-open');
    picture.removeAttribute('src');
    if (opener?.isConnected) opener.focus({preventScroll:true});
    opener = null;
  });
}
document.querySelectorAll('[data-share]').forEach(button=>button.addEventListener('click',async()=>{const note=document.querySelector('.share-note');try{if(navigator.share){await navigator.share({title:document.title,url:location.href});}else if(navigator.clipboard){await navigator.clipboard.writeText(location.href);note.textContent='Link kopiert.';}else{note.textContent='Link: '+location.href;}}catch(e){if(e.name!=='AbortError')note.textContent='Link: '+location.href;}}));

// 2026 header behaviour: transparent over hero, light on scroll.
const homeHeader = document.querySelector('.home-header');
if(homeHeader){const updateHeader=()=>homeHeader.classList.toggle('scrolled',window.scrollY>60);window.addEventListener('scroll',updateHeader,{passive:true});updateHeader();}
// Share the existing archive preference without adding trackers or remote media.
const consentDialog=document.getElementById('cookie-banner');
if(consentDialog){
  const key='cmp_consent_v2', choice=document.getElementById('cb-marketing');
  let preference=null, returnFocus=null;
  function readPreference(){try{const value=JSON.parse(localStorage.getItem(key));return value&&value.necessary===true&&typeof value.marketing==='boolean'?value:null;}catch{return null;}}
  preference=readPreference();
  function openSettings(){if(consentDialog.open)return;returnFocus=document.activeElement;preference=readPreference()||preference;choice.checked=preference?.marketing===true;consentDialog.showModal();document.body.classList.add('cookie-open');}
  function savePreference(marketing){preference={necessary:true,analytics:false,marketing,timestamp:new Date().toISOString(),version:'2'};try{localStorage.setItem(key,JSON.stringify(preference));}catch{/* Storage blocked: preference applies for this page only. */}consentDialog.close();}
  document.getElementById('cb-reject-btn').addEventListener('click',()=>savePreference(false));
  document.getElementById('cb-save-btn').addEventListener('click',()=>savePreference(choice.checked));
  document.getElementById('cb-accept-btn').addEventListener('click',()=>savePreference(true));
  consentDialog.addEventListener('cancel',e=>{e.preventDefault();savePreference(preference?.marketing===true);});
  consentDialog.addEventListener('close',()=>{document.body.classList.remove('cookie-open');if(returnFocus&&returnFocus!==document.body)returnFocus.focus({preventScroll:true});});
  document.querySelectorAll('[data-cookie-settings]').forEach(button=>button.addEventListener('click',openSettings));
  if(!preference)openSettings();
}

// Reading progress indicator from the 2026 event header.
const progressBar=document.getElementById('progressBar');
if(progressBar){const updateProgress=()=>{const max=document.documentElement.scrollHeight-innerHeight;progressBar.style.width=(max>0?Math.max(0,Math.min(100,scrollY/max*100)):0)+'%';};window.addEventListener('scroll',updateProgress,{passive:true});window.addEventListener('resize',updateProgress,{passive:true});window.addEventListener('load',updateProgress,{once:true});updateProgress();}

// Copy only the displayed, approved IBAN. Report success only when the clipboard confirms it.
const copyIban=document.querySelector('[data-copy-iban]');
if(copyIban){
  const iban=document.getElementById('donation-iban'), feedback=document.querySelector('.copy-feedback');
  if(iban&&feedback){copyIban.hidden=false;copyIban.addEventListener('click',async()=>{
    try{if(!navigator.clipboard?.writeText)throw new Error('Clipboard unavailable');await navigator.clipboard.writeText(iban.textContent.replace(/\s/g,''));feedback.textContent='IBAN kopiert.';}
    catch{const selection=window.getSelection();if(selection){const range=document.createRange();range.selectNodeContents(iban);selection.removeAllRanges();selection.addRange(range);}feedback.textContent='Bitte die IBAN manuell kopieren.';}
  });}
}
