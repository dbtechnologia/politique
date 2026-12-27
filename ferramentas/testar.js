// Teste de fumaça da página, com Chrome sem placa de vídeo: node ferramentas/testar.js [pasta] [pasta das capturas]
// Precisa de playwright; use PLAYWRIGHT=/caminho/do/modulo e CHROME=/caminho/do/chrome se não estiverem no padrão.
const {chromium}=require(process.env.PLAYWRIGHT||'playwright'),http=require('http'),fs=require('fs'),path=require('path');
const dir=path.resolve(process.argv[2]||path.join(__dirname,'..')),cap=process.argv[3];
const T={html:'text/html',json:'application/json',js:'text/javascript',jpg:'image/jpeg',png:'image/png'};
const s=http.createServer((r,a)=>{const f=path.join(dir,decodeURIComponent(r.url.split('?')[0]).replace(/\/$/,'/index.html'));fs.readFile(f,(e,b)=>{if(e||!f.startsWith(dir)){a.writeHead(404);return a.end()}a.writeHead(200,{'content-type':T[f.split('.').pop()]||'application/octet-stream'});a.end(b)})}).listen(0,async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--no-sandbox']});
  const p=await b.newPage({viewport:{width:1366,height:768}}),erros=[];let falhas=0;
  p.on('pageerror',e=>erros.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/ERR_|Failed to load/.test(m.text()))erros.push(m.text())});p.on('response',r=>{if(r.status()>=400&&r.url().includes('localhost'))erros.push('404 '+r.url())});
  await p.route(/fonts\.g/,r=>r.abort());await p.addInitScript(()=>localStorage.setItem('gc-q','lo'));
  const ok=(n,v)=>{console.log(v?'ok   ':'FALHA',n);if(!v)falhas++};let i=0;const foto=async n=>{if(cap)await p.screenshot({path:path.join(cap,`${i++}-${n}.png`)})};
  const aberto=()=>p.evaluate(()=>document.querySelector('#balloon.open h2')?.textContent||''),esp=ms=>p.waitForTimeout(ms);
  await p.goto(`http://localhost:${s.address().port}/`);await p.waitForFunction(()=>document.body.classList.contains('go')&&document.querySelectorAll('#paneC li').length>1,null,{timeout:30000});await esp(4500);
  const nc=JSON.parse(fs.readFileSync(path.join(dir,'crises.json'))).length,ne=JSON.parse(fs.readFileSync(path.join(dir,'entidades.json'))).length;
  ok('todas as crises e atores na lista',await p.evaluate(([a,b])=>+document.querySelector('#nC').textContent===a&&+document.querySelector('#nE').textContent===b,[nc,ne]));
  await p.click('#paneC .item');await esp(2200);ok('abrir crise pela lista',!!await aberto());await foto('crise');
  // clicar no marcador: o alvo do balão está sob a ponta da seta
  await p.keyboard.press('Escape');await esp(300);ok('Esc fecha',!await aberto());
  const alvo=await p.evaluate(()=>{const c=document.querySelector('#cv').getBoundingClientRect(),s=document.querySelector('#side').getBoundingClientRect();return{x:(c.width-316)/2,y:c.height/2,s:s.left}});
  let achou='';for(const [dx,dy] of [[0,0],[0,-8],[0,8],[10,0],[-10,0],[0,-20],[0,20],[20,0],[-20,0]]){await p.mouse.click(alvo.x+dx,alvo.y+dy);await esp(120);achou=await aberto();if(achou)break}
  ok('clicar no globo abre uma ficha: '+achou,!!achou);await esp(1200);await foto('clique');
  await p.keyboard.press('Escape');await p.mouse.move(500,380);await p.mouse.down();for(let k=0;k<12;k++){await p.mouse.move(500-k*14,380+k*3);await esp(16)}await p.mouse.up();await esp(700);ok('arrastar não abre ficha',!await aberto());await foto('arrasto');
  await p.keyboard.press('/');await p.keyboard.type('Haiti');await p.keyboard.press('Enter');await esp(1700);ok('busca abre '+await aberto(),/Haiti/.test(await aberto()));await foto('busca');
  await p.keyboard.press('Escape');await p.fill('#q','');await esp(250);await p.click('#tabS');await p.evaluate(()=>[...document.querySelectorAll('#paneS .item')].find(x=>x.textContent.startsWith('Brasil')).click());await esp(1700);ok('ficha de Estado: '+await aberto(),await aberto()==='Brasil');await foto('estado');
  await p.keyboard.press('q');await esp(5200);ok('troca para Cinema sem recarregar',await p.evaluate(()=>document.querySelector('#bqt').textContent==='Cinema'&&!!document.querySelector('#balloon.open')));await foto('cinema');
  await p.click('#bmin');await esp(300);ok('recolher painel',await p.evaluate(()=>document.querySelector('#side').classList.contains('min')));
  await p.keyboard.press('t');await esp(2500);ok('tour abre crise',!!await aberto());await foto('tour');
  ok('sem erros na página'+(erros.length?': '+erros.slice(0,4).join(' | '):''),!erros.length);
  await b.close();s.close();process.exit(falhas?1:0)});
