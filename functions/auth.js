const allowed = new Set(['https://www.coexistence-walk.de','https://coexistence-walk.de']);
export async function onRequestGet({request,env}) {
  const url = new URL(request.url);
  if (!allowed.has(url.origin) || !env.GITHUB_CLIENT_ID) return new Response('OAuth nicht konfiguriert.',{status:503});
  const state = Array.from(crypto.getRandomValues(new Uint8Array(32)), b=>b.toString(16).padStart(2,'0')).join('');
  const dest = new URL('https://github.com/login/oauth/authorize');
  dest.search = new URLSearchParams({client_id:env.GITHUB_CLIENT_ID,scope:'public_repo',state,redirect_uri:url.origin+'/callback'}).toString();
  return new Response(null,{status:302,headers:{Location:dest.href,'Set-Cookie':`__Host-cw_oauth=${state}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600`,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}
