// Installed outside the public website at ~/.cafe-wa-test/crm-worker.mjs.
// Each operation is bounded; there is no always-running background bot.
import makeSocket, { useMultiFileAuthState, fetchLatestBaileysVersion, DisconnectReason } from '@whiskeysockets/baileys';
import { readFileSync, writeFileSync, renameSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

process.umask(0o077);
const root = dirname(fileURLToPath(import.meta.url));
const [mode, outlet] = process.argv.slice(2);
if (!['pair','send','disconnect'].includes(mode) || !['Surat','Vadodara'].includes(outlet)) process.exit(1);
const folder = outlet === 'Surat' ? 'hivy' : 'vadodara';
const otherFolder = outlet === 'Surat' ? 'vadodara' : 'hivy';
const dir = join(root, folder), authDir = join(dir, 'session'), statusFile = join(dir, 'pairing.json');
mkdirSync(dir, { recursive:true, mode:0o700 });
let socket, finished=false, saves=Promise.resolve(), retries=0, opened=false;
const expiresAt=Date.now()+(mode==='pair'?95000:30000);
const logger={level:'silent',child(){return this},trace(){},debug(){},info(){},warn(){},error(){},fatal(){}};
function status(value) {
  const temp=statusFile+'.'+process.pid+'.tmp';
  writeFileSync(temp,JSON.stringify({qr:null,...value,expiresAt,updatedAt:Date.now()}),{mode:0o600});
  renameSync(temp,statusFile);
}
function archiveSession() {
  if(existsSync(authDir)) renameSync(authDir, join(dir,'session-disconnected-'+Date.now()));
  status({status:'DISCONNECTED'});
}
function phoneOf(creds) { return creds.me?.id?.split(':')[0]?.split('@')[0] || null; }
async function finish(code) {
  if(finished)return;
  finished=true;
  try { await saves; socket?.end(undefined); } catch {}
  setTimeout(()=>process.exit(code),150);
}
const timer=setTimeout(()=>{
  if(mode==='pair')status({status:'EXPIRED',error:'QR pairing expired. Try again.'});
  void finish(2);
},Math.max(1,expiresAt-Date.now()));
process.on('SIGTERM',()=>{ if(mode==='pair')status({status:'ERROR',error:'Pairing stopped. Try again.'});void finish(2); });
process.on('uncaughtException',()=>{ status({status:'ERROR',error:'WhatsApp connection could not start.'});void finish(1); });
process.on('unhandledRejection',()=>{ status({status:'ERROR',error:'WhatsApp connection failed. Try again.'});void finish(1); });
let payload={};
if(mode==='send') {
  try { const input=readFileSync(0,'utf8');if(input.length>3000000)throw Error();payload=JSON.parse(input); } catch { process.exit(1); }
  if(!/^[1-9]\d{9,14}$/.test(payload.phone)||typeof payload.text!=='string'||!payload.text||payload.text.length>20000)process.exit(1);
}
if(mode!=='pair'&&!existsSync(join(authDir,'creds.json')))process.exit(1);
if(mode==='pair')status({status:'STARTING'});
const {state,saveCreds}=await useMultiFileAuthState(authDir);
function distinctIdentity() {
  try { return !phoneOf(state.creds)||phoneOf(state.creds)!==phoneOf(JSON.parse(readFileSync(join(root,otherFolder,'session/creds.json'),'utf8'))); }
  catch { return true; }
}
async function connect() {
  if(finished||Date.now()>expiresAt)return;
  const {version}=await fetchLatestBaileysVersion();
  if(finished)return;
  const sock=makeSocket({auth:state,version,logger,markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false,connectTimeoutMs:20000});
  socket=sock;
  sock.ev.on('creds.update',()=>{ saves=saves.then(saveCreds); });
  sock.ev.on('connection.update',async ({connection,lastDisconnect,qr})=>{
    if(finished||socket!==sock)return;
    if(qr&&mode==='pair')status({status:'QR',qr:await QRCode.toDataURL(qr,{width:300,margin:2})});
    if(connection==='close'&&!opened) {
      const reason=lastDisconnect?.error?.output?.statusCode;
      if(reason===DisconnectReason.loggedOut&&mode==='disconnect') {await saves;archiveSession();return finish(0);}
      if(reason===DisconnectReason.loggedOut) {status({status:'LOGGED_OUT',error:'This linked device expired. Disconnect this outlet, then scan a new QR.'});return finish(1);}
      if(mode==='pair'&&retries++<3&&Date.now()+3000<expiresAt) {setTimeout(()=>void connect(),1500);return;}
      if(mode==='pair')status({status:'ERROR',error:'Could not connect to WhatsApp. Try again shortly.'});return finish(1);
    }
    if(connection!=='open')return;
    opened=true;
    if(!distinctIdentity()) {status({status:'ERROR',error:'This number is already paired to the other outlet. Use a separate number.'});return finish(1);}
    if(mode==='pair') { await saves; status({status:'CONNECTED',phoneNumber:phoneOf(state.creds)});return finish(0); }
    if(mode==='disconnect') {
      try { await sock.logout();await saves;archiveSession();return finish(0); }
      catch {return finish(1);}
    }
    try {
      let content={text:payload.text};
      if(payload.pdfBase64) {
        const pdf=Buffer.from(payload.pdfBase64,'base64');
        if(pdf.length>2000000||pdf.subarray(0,5).toString()!=='%PDF-'||!/^[a-zA-Z0-9_-]+\.pdf$/.test(payload.filename||''))return finish(1);
        content={document:pdf,mimetype:'application/pdf',fileName:payload.filename,caption:payload.text};
      }
      const result=await sock.sendMessage(payload.phone+'@s.whatsapp.net',content);
      await saves;
      return finish(result?.key?.id?0:2);
    } catch { return finish(1); }
  });
}
await connect();
