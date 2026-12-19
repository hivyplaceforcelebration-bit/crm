import makeSocket,{useMultiFileAuthState,fetchLatestBaileysVersion} from '@whiskeysockets/baileys';
import {readFileSync} from 'node:fs';
const {phone,text,pdfBase64,filename}=JSON.parse(readFileSync(0,'utf8'));
if(!/^[1-9]\d{9,14}$/.test(phone)||!text)process.exit(1);
const pdf = typeof pdfBase64 === "string" ? Buffer.from(pdfBase64, "base64") : null;
if (pdf && (pdf.length > 2_000_000 || pdf.subarray(0, 5).toString() !== "%PDF-" ||
    typeof filename !== "string" || !/^[a-zA-Z0-9_-]+\.pdf$/.test(filename))) process.exit(1);
const content = pdf ? { document: pdf, mimetype: "application/pdf", fileName: filename, caption: text } : { text };
const {state,saveCreds}=await useMultiFileAuthState(new URL('./session',import.meta.url).pathname);
if(state.creds.me?.id?.split(':')[0]?.split('@')[0]!=='919727027278')process.exit(1);
const {version}=await fetchLatestBaileysVersion();
const logger={level:'silent',child(){return this},trace(){},debug(){},info(){},warn(){},error(){},fatal(){}};
const sock=makeSocket({auth:state,version,logger,markOnlineOnConnect:false});
let sending=false,saves=Promise.resolve();
setTimeout(()=>process.exit(2),23000);
sock.ev.on('creds.update',()=>{saves=saves.then(saveCreds);});
sock.ev.on('connection.update',async ({connection})=>{
 if(connection==='close'&&!sending)process.exit(1);
 if(connection!=='open'||sending)return;
 sending=true;
 try{
  const message=await sock.sendMessage(phone+'@s.whatsapp.net',content);
  await saves;
  process.exit(message?.key?.id?0:2);
 }catch{process.exit(2);}
});
