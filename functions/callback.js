const allowed = new Set(['https://www.coexistence-walk.de','https://coexistence-walk.de']);
const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Set-Cookie':'__Host-cw_oauth=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0','X-Content-Type-Options':'nosniff'};
const fail=(status)=>new Response('Anmeldung fehlgeschlagen. Bitte erneut versuchen.',{status,headers});
export async function onRequestGet({request,env}){
 const url=new URL(request.url), code=url.searchParams.get('code'),state=url.searchParams.get('state');
 const cookie=(request.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-cw_oauth=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!allowed.has(url.origin)||!code||!state||!cookie||state!==cookie)return fail(400);
 if(!env.GITHUB_CLIENT_ID||!env.GITHUB_CLIENT_SECRET)return fail(503);
 try{
 const res=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json','User-Agent':'Coexistence-Walk'},body:JSON.stringify({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,code,redirect_uri:url.origin+'/callback'})});
 const data=await res.json(); if(!res.ok||typeof data.access_token!=='string')return fail(401);
 const token=JSON.stringify(data.access_token).replace(/</g,'\\u003c');
 const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 const origin=JSON.stringify(url.origin);
 return new Response(`<!doctype html><html lang="de"><meta charset="utf-8"><title>Anmeldung</title><p>Anmeldung wird abgeschlossen.</p><script nonce="${nonce}">(()=>{const origin=${origin};const opener=window.opener;if(!opener)return;const receive=e=>{if(e.origin!==origin||e.source!==opener||e.data!=='authorizing:github')return;window.removeEventListener('message',receive);opener.postMessage('authorization:github:success:'+JSON.stringify({token:${token},provider:'github'}),origin);};window.addEventListener('message',receive);opener.postMessage('authorizing:github',origin);})();</script></html>`,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`}});
 }catch{return fail(502);}
}
