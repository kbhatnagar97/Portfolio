import profileJson from '../content/profile.json';

// Build time only: shared by vite.config.ts and the case page emitter, never shipped to a browser.

export const SITE = 'https://kshitijbhatnagar.com';
export const HOME = `${SITE}/`;
export const ABOUT = `${SITE}/about/`;
export const PERSON_ID = `${SITE}/#person`;
export const WEBSITE_ID = `${SITE}/#website`;
export const PORTRAIT = `${SITE}/images/kshitij-bhatnagar-portrait.jpg`;
/** The picture a shared link shows, and the words for who cannot see it. A new picture gets a new name, because other sites keep the old one by its address. */
export const SHARE_PICTURE = '/share.jpg';
export const OG = SITE + SHARE_PICTURE;
export const OG_ALT = 'Kshitij Bhatnagar, I turn ideas into live products. The words stand in the dark of a black hole, in a disc of gold and blue light.';

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const abs = (u: string) => (u.startsWith('/') ? SITE + u : u);
export const ld = (data: object) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

// the short Person node a page carries when the full one lives on /about/
export const personRef = () => ({
  '@type': 'Person',
  '@id': PERSON_ID,
  name: profileJson.name,
  url: HOME,
  sameAs: profileJson.links.map((l) => l.href),
});

// #region Google Analytics 4
// the G- ID from GA Admin; while it is empty no page carries the tag or the consent banner
export const GA_MEASUREMENT_ID: string = '';
// the vercel.app alias and local previews must never send data
const GA_HOST = 'kshitijbhatnagar.com';
// Google requires consent before measuring in the EEA, the UK and Switzerland
const CONSENT_REGIONS = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH'.split(' ');
// European places whose time zone name does not start with Europe/
const EUROPE_ZONES = ['Atlantic/Reykjavik', 'Atlantic/Canary', 'Atlantic/Madeira', 'Atlantic/Azores', 'Atlantic/Faroe', 'Arctic/Longyearbyen', 'Asia/Nicosia', 'Asia/Famagusta', 'Africa/Ceuta'];

// the home names its fonts --font-sans and --font-mono, the static pages --sans and --mono
const CONSENT_CSS = `.ga-consent{position:fixed;z-index:70;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px;max-width:460px;padding:12px 16px;border:1px solid var(--line-strong,rgba(255,240,225,.22));border-radius:16px;background:var(--bg-raise,#141210);color:var(--text,#f2ebe1);font:400 14px/1.5 var(--sans,var(--font-sans,system-ui,sans-serif))}
.ga-consent p{flex:1 1 220px;max-width:none;margin:0;color:inherit}
.ga-consent a{color:inherit}
.ga-consent div{display:flex;gap:8px}
.ga-consent button{min-height:40px;padding:0 16px;border:1px solid var(--line-strong,rgba(255,240,225,.22));border-radius:999px;background:none;color:inherit;font:500 12px/1 var(--mono,var(--font-mono,ui-monospace,monospace));cursor:pointer}
.ga-consent button:hover{border-color:var(--gold,#f0b44c);color:var(--gold,#f0b44c)}
.ga-consent :focus-visible{outline:2px solid var(--gold,#f0b44c);outline-offset:3px}`;

const CONSENT_HTML = `<style>${CONSENT_CSS.replace(/\n/g, '')}</style><p>We use Google Analytics cookies to understand which pages help people. <a href="/privacy/">Privacy</a></p><div><button type="button" data-consent="granted">Accept</button><button type="button" data-consent="denied">Reject</button></div>`;

// every statement ends with a semicolon because the line breaks are stripped
// the site runs no ads, so the ad signals stay denied for everyone and only analytics_storage follows the choice
const analyticsScript = (id: string) => `(function(){
var w=window,d=document,L=location;
if(L.hostname!==${JSON.stringify(GA_HOST)})return;
var get=function(k){try{return localStorage.getItem(k);}catch(e){return null;}};
var set=function(k,v){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch(e){}};
var q=new URLSearchParams(L.search),flag=q.get('ga_internal');
if(flag!==null){
if(flag==='1')set('ga_internal','1');
if(flag==='0')set('ga_internal',null);
q.delete('ga_internal');
var rest=q.toString();
history.replaceState(history.state,'',L.pathname+(rest?'?'+rest:'')+L.hash);
}
w.dataLayer=w.dataLayer||[];
function gtag(){w.dataLayer.push(arguments);}
w.gtag=gtag;
var analytics=function(v,extra){return Object.assign({ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:v},extra);};
gtag('consent','default',analytics('denied',{region:${JSON.stringify(CONSENT_REGIONS)},wait_for_update:500}));
gtag('consent','default',analytics('granted'));
var choice=get('ga_consent');
if(choice!=='granted'&&choice!=='denied')choice='';
if(choice)gtag('consent','update',analytics(choice));
gtag('js',new Date());
gtag('config',${JSON.stringify(id)},get('ga_internal')==='1'?{traffic_type:'internal'}:{});
var tag=d.createElement('script');
tag.async=true;
tag.src='https://www.googletagmanager.com/gtag/js?id='+${JSON.stringify(id)};
d.head.appendChild(tag);
var banner;
var mark=function(v){d.querySelectorAll('[data-consent]').forEach(function(b){b.setAttribute('aria-pressed',String(b.getAttribute('data-consent')===v));});};
d.addEventListener('click',function(e){
var t=e.target&&e.target.closest?e.target.closest('[data-consent],[data-contact],[data-track],a[href^="mailto:"]'):null;
if(!t)return;
var v=t.getAttribute('data-consent');
if(v==='granted'||v==='denied'){
set('ga_consent',v);
gtag('consent','update',analytics(v));
mark(v);
if(banner)banner.remove();
}
else if(t.hasAttribute('data-contact')||t.matches('a[href^="mailto:"]'))gtag('event','contact_click',{method:t.getAttribute('data-contact')||'email'});
else gtag('event','select_content',{content_type:t.getAttribute('data-track-type')||'cta',content_id:t.getAttribute('data-track')});
});
d.addEventListener('play',function(e){
var v=e.target;
if(!v.controls||v.loop||v.gaPlayed)return;
v.gaPlayed=true;
gtag('event','film_play',{film:(v.currentSrc||v.src||'').split('/').pop().split('.')[0]});
},true);
var tz='';
try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';}catch(e){}
var european=tz.indexOf('Europe/')===0||${JSON.stringify(EUROPE_ZONES)}.indexOf(tz)>-1;
var ready=function(){
if(choice){mark(choice);return;}
if(!european)return;
banner=d.createElement('aside');
banner.className='ga-consent';
banner.setAttribute('aria-label','Cookie choice');
banner.innerHTML=${JSON.stringify(CONSENT_HTML)};
d.body.prepend(banner);
};
if(d.body)ready();else d.addEventListener('DOMContentLoaded',ready);
})();`;

export const analyticsHead = () => (GA_MEASUREMENT_ID ? `<script>${analyticsScript(GA_MEASUREMENT_ID).replace(/\n/g, '')}</script>` : '');
// #endregion
