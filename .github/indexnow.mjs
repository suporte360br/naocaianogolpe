// Avisa o Bing (IndexNow) sobre páginas novas ou atualizadas.
// Compara o sitemap.xml do commit anterior com o atual: vai só o que é novo ou mudou de data.
// Uso local, sem enviar: node .github/indexnow.mjs --seco [commit-anterior | tudo]
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';

const HOST = 'naocaianogolpe.com.br', SITE = `https://${HOST}/`;
const args = process.argv.slice(2), seco = args.includes('--seco');
const antes = args.find(a => !a.startsWith('--')) || process.env.ANTES || 'HEAD~1';
const ler = xml => new Map([...xml.matchAll(/<loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)].map(m => [m[1], m[2] || '']));
const chave = readdirSync('.').find(f => /^[a-f0-9]{32}\.txt$/.test(f))?.slice(0, 32);
if (!chave) throw new Error('arquivo da chave do IndexNow não encontrado');

const agora = ler(readFileSync('sitemap.xml', 'utf8'));
if (!agora.size) throw new Error('sitemap.xml sem páginas');
let velho = new Map();
if (antes !== 'tudo') {
  if (!/^[\w~^./-]+$/.test(antes) || antes.startsWith('-')) throw new Error('commit inválido');
  if (/^0+$/.test(antes)) { console.log('Sem commit anterior para comparar.'); process.exit(0); }
  velho = ler(execFileSync('git', ['show', `${antes}:sitemap.xml`], { encoding: 'utf8' }));
}
const urls = [...agora].filter(([u, d]) => u.startsWith(SITE) && velho.get(u) !== d).map(([u]) => u);
console.log(urls.length ? `${urls.length} página(s):\n${urls.join('\n')}` : 'Nenhuma página nova ou atualizada.');
if (seco || !urls.length) process.exit(0);

// Espera o GitHub Pages publicar: a chave e o sitemap novo precisam estar no ar.
const pega = async u => { try { const r = await fetch(`${u}?utm_source=indexnow`, { signal: AbortSignal.timeout(15000) }); return r.ok ? await r.text() : ''; } catch { return ''; } };
let pronto = false;
for (let i = 0; i < 40 && !pronto; i++) {
  if (i) await new Promise(r => setTimeout(r, 15000));
  const [k, s] = await Promise.all([pega(`${SITE}${chave}.txt`), pega(`${SITE}sitemap.xml`)]);
  const ar = ler(s);
  pronto = k.trim() === chave && urls.every(u => ar.get(u) === agora.get(u));
}
if (!pronto) throw new Error('a publicação não apareceu no ar em 10 minutos; nada foi enviado');

const r = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: chave, keyLocation: `${SITE}${chave}.txt`, urlList: urls }),
  signal: AbortSignal.timeout(30000),
});
console.log(`Resposta do IndexNow: ${r.status}`); // 200 = recebido; 202 = recebido, chave em validação
if (!r.ok) throw new Error(await r.text());
