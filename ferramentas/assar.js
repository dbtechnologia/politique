// Gera dados/fronteiras-{leve,cinema}.json a partir do world-atlas (npm i world-atlas topojson-client topojson-simplify).
// Formato: {nomes:[...], arcos:[[idA,idB,x0,y0,dx,dy,...]]} com graus x100; id 0 = mar.
const fs=require('fs'),path=require('path');
const topo=require('topojson-client'),simp=require('topojson-simplify');
const dst=process.argv[2]||path.join(__dirname,'..','dados');fs.mkdirSync(dst,{recursive:true});
const ler=q=>JSON.parse(fs.readFileSync(require.resolve(`world-atlas/countries-${q}.json`)));
const t50=ler('50m'),t110=ler('110m');
const nomes=['',...new Set([...t50.objects.countries.geometries,...t110.objects.countries.geometries].map(g=>g.properties.name))];
const id=new Map(nomes.map((n,i)=>[n,i]));
function arcos(t){
  const dono=new Map(),pos=(a,g)=>{const k=a<0?~a:a;const l=dono.get(k)||[];if(!l.includes(g))l.push(g);dono.set(k,l)};
  for(const g of t.objects.countries.geometries){const n=id.get(g.properties.name);const v=x=>Array.isArray(x)?x.forEach(v):pos(x,n);v(g.arcs||[])}
  const out=[];
  for(const [k,l] of dono){const c=topo.feature(t,{type:'LineString',arcs:[k]}).geometry.coordinates;const r=[l[0]||0,l[1]||0];let px=0,py=0,n=0;
    for(const [x,y] of c){const X=Math.round(x*100),Y=Math.round(y*100);if(n&&X===px&&Y===py)continue;r.push(X-px,Y-py);px=X;py=Y;n++}
    if(n>1)out.push(r)}
  return out}
const pre=simp.presimplify(t50);
for(const [q,lim] of [['cinema',0.0035],['leve',0.03]]){const a=arcos(simp.simplify(pre,lim));
  fs.writeFileSync(path.join(dst,`fronteiras-${q}.json`),JSON.stringify({nomes,arcos:a}));
  console.log(q,'arcos',a.length,'segmentos',a.reduce((m,r)=>m+(r.length-2)/2-1,0),'nomes',nomes.length-1)}
// polígonos completos para rasterizar o mapa de identificação (assar.py)
fs.writeFileSync('/tmp/poligonos.json',JSON.stringify(topo.feature(t50,t50.objects.countries).features.map(f=>[id.get(f.properties.name),f.geometry&&(f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates)])));
