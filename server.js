require('dotenv').config();
const express = require('express');
const path = require('path');
const Database = require('better-sqlite3');
const webpush = require('web-push');
const app = express();
const port = Number(process.env.PORT || 3000);
const publicKey = process.env.VAPID_PUBLIC_KEY || '';
const privateKey = process.env.VAPID_PRIVATE_KEY || '';
const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';
if (publicKey && privateKey) webpush.setVapidDetails(subject, publicKey, privateKey);
const db = new Database(process.env.DB_PATH || path.join(__dirname, 'mihrab.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS subscriptions (endpoint TEXT PRIMARY KEY, subscription TEXT NOT NULL, times TEXT NOT NULL, timezone TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1, last_sent TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL)`);
app.use(express.json({limit:'64kb'}));
app.get('/api/health', (_req,res)=>res.json({ok:true,pushConfigured:!!(publicKey&&privateKey)}));
app.get('/api/config', (_req,res)=>{ if(!publicKey||!privateKey)return res.status(503).json({error:'Push keys are not configured'}); res.set('Cache-Control','no-store'); res.json({vapidPublicKey:publicKey}); });
function validTimes(times){return Array.isArray(times)&&times.length===5&&times.every(t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t));}
function saveSubscription(subscription,times,timezone,enabled){
 if(!subscription||typeof subscription.endpoint!=='string'||!subscription.keys?.p256dh||!subscription.keys?.auth)throw Error('Invalid push subscription');
 if(!validTimes(times))throw Error('Five valid prayer times are required');
 if(typeof timezone!=='string'||timezone.length>80)throw Error('Invalid timezone');
 db.prepare(`INSERT INTO subscriptions(endpoint,subscription,times,timezone,enabled,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET subscription=excluded.subscription,times=excluded.times,timezone=excluded.timezone,enabled=excluded.enabled,updated_at=excluded.updated_at`).run(subscription.endpoint,JSON.stringify(subscription),JSON.stringify(times),timezone,enabled?1:0,new Date().toISOString());
}
app.post('/api/subscribe',(req,res)=>{try{if(!publicKey||!privateKey)return res.status(503).json({error:'Push is not configured'});const {subscription,times,timezone,enabled=true}=req.body||{};saveSubscription(subscription,times,timezone,enabled);res.status(201).json({ok:true})}catch(e){res.status(400).json({error:e.message})}});
app.post('/api/schedule',(req,res)=>{try{const {endpoint,times,timezone,enabled=true}=req.body||{};if(typeof endpoint!=='string')throw Error('Invalid endpoint');const row=db.prepare('SELECT subscription FROM subscriptions WHERE endpoint=?').get(endpoint);if(!row)return res.status(404).json({error:'Device is not registered'});saveSubscription(JSON.parse(row.subscription),times,timezone,enabled);res.json({ok:true})}catch(e){res.status(400).json({error:e.message})}});
app.post('/api/unsubscribe',(req,res)=>{const endpoint=req.body?.endpoint;if(typeof endpoint!=='string')return res.status(400).json({error:'Invalid endpoint'});db.prepare('DELETE FROM subscriptions WHERE endpoint=?').run(endpoint);res.json({ok:true})});
function localClock(timezone){const parts=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,hour:'2-digit',minute:'2-digit',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=t=>parts.find(p=>p.type===t)?.value;return {hm:get('hour')+':'+get('minute'),day:get('year')+'-'+get('month')+'-'+get('day')};}
async function tick(){if(!publicKey||!privateKey)return;const rows=db.prepare('SELECT * FROM subscriptions WHERE enabled=1').all();for(const row of rows){try{const now=localClock(row.timezone);const times=JSON.parse(row.times);const index=times.indexOf(now.hm);if(index<0)continue;const sent=JSON.parse(row.last_sent||'{}');const key=now.day+'-'+index;if(sent[key])continue;const names=['الفجر','الظهر','العصر','المغرب','العشاء'];const payload=JSON.stringify({title:'حان وقت صلاة '+names[index],body:'مِحراب · '+now.hm,tag:'mihrab-'+key,url:'/'});await webpush.sendNotification(JSON.parse(row.subscription),payload,{TTL:3600});sent[key]=true;const keys=Object.keys(sent);if(keys.length>20)for(const k of keys.slice(0,keys.length-20))delete sent[k];db.prepare('UPDATE subscriptions SET last_sent=? WHERE endpoint=?').run(JSON.stringify(sent),row.endpoint);}catch(e){if(e.statusCode===404||e.statusCode===410)db.prepare('DELETE FROM subscriptions WHERE endpoint=?').run(row.endpoint);else console.error('Push delivery failed:',e.message);}}}
setInterval(()=>tick().catch(e=>console.error('Scheduler error:',e.message)),15000);
app.use(express.static(__dirname,{extensions:['html']}));
app.listen(port,()=>console.log(`Mihrab server listening on ${port}`));
