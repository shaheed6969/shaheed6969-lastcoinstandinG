const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export default {
 async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname==='/api/state'){
 const {results}=await env.DB.prepare('SELECT *, (eliminated_at IS NULL) AS active FROM coins ORDER BY id').all();
 return json({coins:results.map(c=>({...c,active:!!c.active})),champion:results.filter(c=>!c.eliminated_at).length===1?results.find(c=>!c.eliminated_at):null});
 }
 if(url.pathname!=='/api/vote'||request.method!=='POST')return json({error:'Not found'},404);
 if(request.headers.get('Origin')!==url.origin)return json({error:'Invalid origin'},403);
 if(!env.TURNSTILE_SECRET_KEY||!env.VOTER_SALT)return json({error:'Voting is not configured yet.'},503);
 let body;try{body=await request.json()}catch{return json({error:'Invalid request'},400)}
 if(!Number.isInteger(body.coinId)||typeof body.token!=='string')return json({error:'Invalid vote'},400);
 const ip=request.headers.get('CF-Connecting-IP');if(!ip)return json({error:'Unable to verify voter'},403);
 const challenge=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:body.token,remoteip:ip})}).then(r=>r.json());
 if(!challenge.success||challenge.hostname!==url.hostname)return json({error:'Please complete the anti-bot check.'},403);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.VOTER_SALT+ip));const voter=Array.from(new Uint8Array(digest)).map(n=>n.toString(16).padStart(2,'0')).join('');
 const date=new Date().toISOString().slice(0,10);
 try{
 const result=await env.DB.prepare(`INSERT INTO votes(day,voter,coin_id) SELECT ?,?,id FROM coins WHERE id=? AND eliminated_at IS NULL AND (SELECT COUNT(*) FROM coins WHERE eliminated_at IS NULL)>1 AND NOT EXISTS (SELECT 1 FROM rounds WHERE day=?)`).bind(date,voter,body.coinId,date).run();
 if(!result.meta.changes)return json({error:'This coin or round is no longer available.'},409);
 return json({ok:true});
 }catch(e){if(String(e).includes('UNIQUE'))return json({error:'A vote has already been cast from this network today.'},409);throw e}
 },
 async scheduled(event,env){
 // Atomic D1 batch; rounds.day makes retries idempotent. Resolve the round that just ended.
 const cutoff=new Date(event.scheduledTime);const round=new Date(cutoff.getTime()-86400000).toISOString().slice(0,10);
 await env.DB.batch([
 env.DB.prepare(`INSERT OR IGNORE INTO rounds(day,coin_id,elimination_votes) SELECT ?,id,(SELECT COUNT(*) FROM votes WHERE day=? AND coin_id=coins.id) FROM coins WHERE eliminated_at IS NULL AND (SELECT COUNT(*) FROM coins WHERE eliminated_at IS NULL)>1 ORDER BY (SELECT COUNT(*) FROM votes WHERE day=? AND coin_id=coins.id) DESC,id ASC LIMIT 1`).bind(round,round,round),
 env.DB.prepare(`UPDATE coins SET eliminated_at=? WHERE id=(SELECT coin_id FROM rounds WHERE day=?) AND eliminated_at IS NULL`).bind(cutoff.toISOString(),round),
 env.DB.prepare(`UPDATE coins SET votes=(SELECT COUNT(*) FROM votes WHERE coin_id=coins.id AND day=?)`).bind(cutoff.toISOString().slice(0,10)),
 env.DB.prepare(`DELETE FROM votes WHERE day < ?`).bind(new Date(cutoff.getTime()-7*86400000).toISOString().slice(0,10))
 ]);
 }
};
