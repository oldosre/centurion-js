const fs=require('fs'),path=require('path'),C=require('../src/formats.js');
const dir=process.argv[2],files={};for(const f of fs.readdirSync(dir))files[f.toUpperCase()]=new Uint8Array(fs.readFileSync(path.join(dir,f)));
const D=new C.Data(files);module.exports=D;
if(require.main===module)for(const a of Object.values(D.arc)){console.log('=='+a.name);for(const [n,e] of a.entries){
 if(e.flags&0x40){const i=a.image(n);console.log(n,i.w+'x'+i.h,'stride',i.stride,'xy',i.xo,i.yo,'key',i.key,'pal',i.pal,'len',i.packed.length)}
 else if(/HDR/.test(n)){const s=a.sheet(n.slice(0,-7));console.log(n,s.length,'imgs',s.slice(0,4).map(i=>`${i.w}x${i.h}/${i.stride} @${i.offset} xy${i.xo},${i.yo} k${i.key} p${i.pal}`).join(' | '),'pals',[...new Set(s.map(i=>i.pal))].join())}
 else if(!/DAT/.test(n)){const r=a.read(n);console.log(n,r.length,Buffer.from(r.slice(0,24)).toString('hex'))}
}}
