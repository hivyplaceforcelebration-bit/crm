const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const code=ts.transpileModule(fs.readFileSync('lib/whatsapp-hostinger.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function bridge(files={}) {
  const spawned=[];
  const fakeFs={
    existsSync:p=>p.endsWith('crm-worker.mjs')||p.includes('alt-nodejs22'),
    readFileSync:p=>{if(!(p in files))throw Error('missing');return files[p]},
    mkdirSync(){},writeFileSync(p,v){files[p]=v},renameSync(a,b){files[b]=files[a];delete files[a]},
  };
  const module={exports:{}};
  vm.runInNewContext(code,{exports:module.exports,require:n=>{
    if(n==='server-only')return {};
    if(n==='node:fs')return fakeFs;
    if(n==='node:os')return {homedir:()=>'/home/test'};
    if(n==='node:child_process')return {spawn:(cmd,args,opts)=>{spawned.push({cmd,args,opts});const c=new EventEmitter();c.unref=()=>{};c.stdin=new EventEmitter();c.stdin.end=(v)=>{spawned.at(-1).payload=JSON.parse(v);queueMicrotask(()=>c.emit('close',0))};return c}};
    return require(n);
  },process:{env:{}},Date});
  return {api:module.exports,spawned,files};
}
test('rejects missing, unknown and path-like outlets',()=>{
  const {api}=bridge();for(const x of [undefined,'','Mumbai','../hivy'])assert.throws(()=>api.whatsappOutlet(x));
});
test('expires old QR and does not return its QR content',()=>{
  const {api}=bridge({'/home/test/.cafe-wa-test/vadodara/pairing.json':JSON.stringify({status:'QR',qr:'old-qr',expiresAt:Date.now()-1})});
  const state=api.hostingerSession('Vadodara');assert.equal(state.status,'EXPIRED');assert.equal(state.qr,null);
});
test('uses separate locks and clears a previous successful state before pairing',()=>{
  const b=bridge({'/home/test/.cafe-wa-test/hivy/pairing.json':JSON.stringify({status:'CONNECTED',phoneNumber:'123'})});
  b.api.startHostingerPairing('Surat');b.api.startHostingerPairing('Vadodara');
  assert(b.spawned[0].args.includes('/home/test/.cafe-wa-test/hivy/send.mjs.lock'));
  assert(b.spawned[1].args.includes('/home/test/.cafe-wa-test/vadodara/send.mjs.lock'));
  assert.equal(JSON.parse(b.files['/home/test/.cafe-wa-test/hivy/pairing.json']).status,'STARTING');
});
test('repeated connect reuses an in-progress attempt',()=>{
  const b=bridge();b.api.startHostingerPairing('Vadodara');b.api.startHostingerPairing('Vadodara');assert.equal(b.spawned.length,1);
});
test('routes text and PDF to the requested outlet with no shared-number fallback',async()=>{
  const b=bridge();assert.equal(await b.api.sendFromHostinger('9876543210','test',undefined,'Vadodara'),true);
  assert.equal(b.spawned[0].args.at(-1),'Vadodara');assert.equal(b.spawned[0].payload.phone,'919876543210');
  await b.api.sendInvoicePdf('9876543210','FFC/1',Buffer.from('%PDF-test'),'Vadodara');
  assert.equal(b.spawned[1].args.at(-1),'Vadodara');assert.equal(b.spawned[1].payload.filename,'FFC-1.pdf');
  assert.equal(await b.api.sendFromHostinger('invalid','test',undefined,'Surat'),false);assert.equal(b.spawned.length,2);
});
