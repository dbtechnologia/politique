// Mede quadros por segundo sem placa de vídeo: node ferramentas/medir.js <pasta> <lo|hi> <captura.png> [largura altura]
// PLAYWRIGHT e CHROME funcionam como em testar.js. Rode um modo de cada vez; em paralelo os números saem piores.
const {chromium}=require(process.env.PLAYWRIGHT||'playwright');const http=require('http'),fs=require('fs'),path=require('path');
const [,,dir,q,out,w=1366,h=768]=process.argv;
const T={html:'text/html',json:'application/json',js:'text/javascript',jpg:'image/jpeg',png:'image/png',css:'text/css'};
const s=http.createServer((r,a)=>{const f=path.join(dir,decodeURIComponent(r.url.split('?')[0]).replace(/\/$/,'/index.html'));fs.readFile(f,(e,b)=>{if(e){a.writeHead(404);return a.end()}a.writeHead(200,{'content-type':T[f.split('.').pop()]||'application/octet-stream'});a.end(b)})}).listen(0,async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']});
 const p=await b.newPage({viewport:{width:+w,height:+h}});p.on('pageerror',e=>console.log('ERR',e.message.slice(0,300)));p.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.type(),m.text().slice(0,300))});
 await p.route(/fonts\.g/,r=>r.abort());
 await p.addInitScript(q=>localStorage.setItem('gc-q',q),q);
 const t0=Date.now();await p.goto(`http://localhost:${s.address().port}/`);await p.waitForFunction(()=>document.body.classList.contains('go'),null,{timeout:120000});console.log('pronto ms',Date.now()-t0);
 await p.waitForTimeout(5500);
 await p.evaluate(()=>{window.__f=[];let l=performance.now();(function f(t){window.__f.push(t-l);l=t;requestAnimationFrame(f)})(l)});
 const cdp=await p.context().newCDPSession(p);await cdp.send('Performance.enable');const M=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
 const stat=async(n,fn,ms)=>{await p.evaluate(()=>{window.__f.length=0});const a=await M(),t=Date.now();await fn();const z=await M(),dt=(Date.now()-t)/1000;const f=await p.evaluate(()=>window.__f.slice(1));f.sort((x,y)=>x-y);
  console.log(n.padEnd(10),'fps',(f.length/dt).toFixed(1),'p95 ms',(f[Math.floor(f.length*.95)]||0).toFixed(0),'script%',((z.ScriptDuration-a.ScriptDuration)/dt*100).toFixed(0),'layout+style%',((z.LayoutDuration-a.LayoutDuration+z.RecalcStyleDuration-a.RecalcStyleDuration)/dt*100).toFixed(0),'nós',z.Nodes)};
 await stat('parado',()=>p.waitForTimeout(3000));
 await stat('arrastar',async()=>{await p.mouse.move(500,400);await p.mouse.down();const t=Date.now();let i=0;while(Date.now()-t<3500){i++;await p.mouse.move(500+Math.sin(i/12)*180,400+Math.cos(i/15)*60);await p.waitForTimeout(16)}await p.mouse.up()});
 await p.screenshot({path:out});
 await stat('zoom',async()=>{for(let i=0;i<30;i++){await p.mouse.wheel(0,i<15?-120:120);await p.waitForTimeout(80)}});
 await b.close();s.close()});
