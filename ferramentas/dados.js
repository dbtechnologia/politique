#!/usr/bin/env node
/* Manutenção dos dados do Globo de Crises (crises.json e entidades.json).
 *
 *   node ferramentas/dados.js validar               confere o esquema; sai com 1 se houver erro
 *   node ferramentas/dados.js fila [n]              o que revisar primeiro (gravidade x idade x fontes)
 *   node ferramentas/dados.js dominios              domínios já citados, dos mais usados aos menos
 *   node ferramentas/dados.js aplicar remendo.json  aplica novidades sem reescrever o resto e valida
 *   node ferramentas/dados.js lista saida.md        gera a lista de monitoramento
 *
 * Remendo:
 *   { "agora": "2026-12-27T18:00:00Z",
 *     "crises":    { "<id>": { campos a trocar, "eventos": [a somar], "fontes": [a somar] } },
 *     "entidades": { "<id>": { idem } },
 *     "novasCrises": [ ... ], "novasEntidades": [ ... ] }
 * Eventos e fontes são somados, nunca trocados; os demais campos substituem o valor anterior.
 */
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const arq = nome => path.join(RAIZ, nome);
const le = nome => JSON.parse(fs.readFileSync(arq(nome), 'utf8'));
// Um registro por linha: o diff do Git mostra só o que mudou.
const grava = (nome, lista) =>
  fs.writeFileSync(arq(nome), '[\n' + lista.map(x => JSON.stringify(x)).join(',\n') + '\n]\n');

const TENDENCIAS = ['escalando', 'estável', 'desescalando'];
const NIVEL = { 4: 'crítica', 3: 'alta', 2: 'moderada', 1: 'baixa' };
const PRAZO_DIAS = { 4: 1, 3: 2, 2: 7, 1: 14 };
const DIA = 864e5;

const dominio = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const chaveFonte = u => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '');
const texto = v => typeof v === 'string' && v.trim() !== '';
const coord = (lat, lng) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
const data = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));

function validar(crises, entidades) {
  const erros = [], avisos = [];
  const paises = new Set(nomesDePaises());
  const idsCrise = new Set(crises.map(c => c.id));

  const comum = (x, onde) => {
    if (!/^[a-z0-9-]+$/.test(x.id || '')) erros.push(`${onde}: id inválido`);
    if (!coord(x.lat, x.lng)) erros.push(`${onde}: coordenada inválida`);
    if (!texto(x.resumo)) erros.push(`${onde}: sem resumo`);
    if (isNaN(Date.parse(x.atualizado))) erros.push(`${onde}: "atualizado" inválido`);
    for (const e of x.eventos || []) {
      if (!data(e.data) || !texto(e.texto)) erros.push(`${onde}: evento sem data ou texto (${e.data})`);
      if ((e.lat !== undefined || e.lng !== undefined) && !coord(e.lat, e.lng))
        erros.push(`${onde}: evento de ${e.data} com coordenada inválida`);
    }
    if (!(x.fontes || []).length) erros.push(`${onde}: sem fonte`);
    const vistas = new Set();
    for (const f of x.fontes || []) {
      if (!texto(f.n) || !/^https?:\/\//.test(f.u || '') || !dominio(f.u)) erros.push(`${onde}: fonte inválida (${f.u})`);
      else if (vistas.has(chaveFonte(f.u))) avisos.push(`${onde}: fonte repetida (${f.u})`);
      else vistas.add(chaveFonte(f.u));
    }
  };

  const repetidos = lista => lista.map(x => x.id).filter((id, i, a) => a.indexOf(id) !== i);
  for (const id of repetidos(crises)) erros.push(`crise repetida: ${id}`);
  for (const id of repetidos(entidades)) erros.push(`ator repetido: ${id}`);

  for (const c of crises) {
    const onde = `crise ${c.id}`;
    comum(c, onde);
    for (const k of ['titulo', 'pais', 'regiao', 'categoria', 'local', 'contexto'])
      if (!texto(c[k])) erros.push(`${onde}: sem ${k}`);
    if (!NIVEL[c.severidade]) erros.push(`${onde}: severidade fora de 1 a 4`);
    if (!TENDENCIAS.includes(c.tendencia)) erros.push(`${onde}: tendência desconhecida (${c.tendencia})`);
    for (const p of c.paises || []) if (!paises.has(p)) erros.push(`${onde}: país fora do paises.json (${p})`);
    for (const a of c.arcos || [])
      if (!coord(...(a.de || [])) || !coord(...(a.para || []))) erros.push(`${onde}: arco inválido (${a.r})`);
    if (c.severidade >= 3 && new Set((c.fontes || []).map(f => dominio(f.u))).size < 3)
      avisos.push(`${onde}: menos de 3 veículos diferentes`);
  }
  for (const e of entidades) {
    const onde = `ator ${e.id}`;
    comum(e, onde);
    for (const k of ['sigla', 'nome', 'tipo', 'papel']) if (!texto(e[k])) erros.push(`${onde}: sem ${k}`);
    for (const id of e.crises || []) if (!idsCrise.has(id)) erros.push(`${onde}: cita crise inexistente (${id})`);
  }
  return { erros, avisos };
}

function nomesDePaises() {
  const p = le('paises.json');
  const lista = Array.isArray(p) ? p : Object.values(p).find(Array.isArray) || Object.entries(p);
  const nomes = [];
  for (const x of lista) {
    if (Array.isArray(x)) nomes.push(x[0]);
    else for (const v of Object.values(x)) if (typeof v === 'string') nomes.push(v);
  }
  return nomes;
}

function somar(alvo, novo, agora) {
  const { eventos = [], fontes = [], ...campos } = novo;
  if ('id' in campos) throw new Error(`o remendo não pode trocar o id (${alvo.id})`);
  Object.assign(alvo, campos);
  const eventosJa = new Set((alvo.eventos || []).map(e => e.data + e.texto));
  alvo.eventos = [...(alvo.eventos || []), ...eventos.filter(e => !eventosJa.has(e.data + e.texto))]
    .sort((a, b) => b.data.localeCompare(a.data));
  const fontesJa = new Set((alvo.fontes || []).map(f => chaveFonte(f.u)));
  alvo.fontes = [...fontes.filter(f => !fontesJa.has(chaveFonte(f.u))), ...(alvo.fontes || [])];
  alvo.atualizado = agora;
}

function aplicar(caminho) {
  const r = JSON.parse(fs.readFileSync(caminho, 'utf8'));
  const agora = r.agora || new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const crises = le('crises.json'), entidades = le('entidades.json');
  for (const [lista, mudancas, novos] of [
    [crises, r.crises, r.novasCrises], [entidades, r.entidades, r.novasEntidades]]) {
    for (const [id, novo] of Object.entries(mudancas || {})) {
      const alvo = lista.find(x => x.id === id);
      if (!alvo) throw new Error(`id não encontrado: ${id}`);
      somar(alvo, novo, agora);
    }
    for (const n of novos || []) lista.push({ ...n, atualizado: agora });
  }
  const { erros, avisos } = validar(crises, entidades);
  if (erros.length) return relata(erros, avisos, 'Nada foi gravado.');
  grava('crises.json', crises);
  grava('entidades.json', entidades);
  relata(erros, avisos, `${crises.length} crises e ${entidades.length} atores gravados.`);
}

function relata(erros, avisos, fim) {
  for (const a of avisos) console.log('aviso: ' + a);
  for (const e of erros) console.error('ERRO: ' + e);
  console.log(`${erros.length} erros, ${avisos.length} avisos. ${fim}`);
  if (erros.length) process.exitCode = 1;
}

function fila(n) {
  const agora = Date.now();
  const itens = le('crises.json').map(c => {
    const idade = (agora - Date.parse(c.atualizado)) / DIA;
    const fontes = new Set(c.fontes.map(f => dominio(f.u))).size;
    return { c, idade, fontes, peso: idade / PRAZO_DIAS[c.severidade] + (fontes < 3 ? 1 : 0) + c.severidade / 10 };
  }).sort((a, b) => b.peso - a.peso);
  for (const { c, idade, fontes, peso } of itens.slice(0, n))
    console.log(`${peso.toFixed(1).padStart(5)}  ${NIVEL[c.severidade].padEnd(9)} ${idade.toFixed(1).padStart(5)} d  ${fontes} veículos  ${c.id}: ${c.titulo}`);
}

function dominios() {
  const n = {};
  for (const x of [...le('crises.json'), ...le('entidades.json')])
    for (const f of x.fontes) n[dominio(f.u)] = (n[dominio(f.u)] || 0) + 1;
  for (const [d, q] of Object.entries(n).sort((a, b) => b[1] - a[1])) console.log(`${String(q).padStart(4)}  ${d}`);
}

function lista(saida) {
  const crises = le('crises.json'), entidades = le('entidades.json');
  const grupos = (l, k) => [...new Set(l.map(x => x[k]))].sort((a, b) => a.localeCompare(b, 'pt'));
  const ultima = [...crises, ...entidades].map(x => x.atualizado).sort().pop().slice(0, 10);
  const t = ['# Globo de Crises: lista de monitoramento', '',
    'Gerada por `node ferramentas/dados.js lista` a partir de crises.json e entidades.json. Não edite à mão.',
    'As regras de atualização estão em REGRAS-DE-ATUALIZACAO.md.', '',
    `Última atualização dos dados: ${ultima}.`, '', `## Crises monitoradas (${crises.length})`];
  for (const g of grupos(crises, 'regiao')) {
    t.push('', `### ${g}`, '');
    for (const c of crises.filter(x => x.regiao === g).sort((a, b) => b.severidade - a.severidade || a.titulo.localeCompare(b.titulo, 'pt')))
      t.push(`- ${c.titulo} (\`${c.id}\`): ${NIVEL[c.severidade]}, ${c.tendencia}; ${c.fontes.length} fontes; atualizada em ${c.atualizado.slice(0, 10)}`);
  }
  t.push('', `## Atores monitorados (${entidades.length})`);
  for (const g of grupos(entidades, 'tipo')) {
    t.push('', `### ${g}`, '');
    for (const e of entidades.filter(x => x.tipo === g).sort((a, b) => a.nome.localeCompare(b.nome, 'pt')))
      t.push(`- ${e.nome} (\`${e.id}\`): ${e.fontes.length} fontes; atualizado em ${e.atualizado.slice(0, 10)}`);
  }
  fs.writeFileSync(saida, t.join('\n') + '\n');
}

const [cmd, arg] = process.argv.slice(2);
if (cmd === 'validar') { const v = validar(le('crises.json'), le('entidades.json')); relata(v.erros, v.avisos, ''); }
else if (cmd === 'fila') fila(Number(arg) || 40);
else if (cmd === 'dominios') dominios();
else if (cmd === 'aplicar' && arg) aplicar(arg);
else if (cmd === 'lista' && arg) lista(arg);
else { console.error('uso: node ferramentas/dados.js validar | fila [n] | dominios | aplicar remendo.json | lista saida.md'); process.exitCode = 2; }
