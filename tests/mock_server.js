/* 로컬 테스트 서버: 설문 사이트를 띄우고, /exec 로 들어온 응답을 Code.gs 로직으로
   가짜 시트에 쌓은 뒤 tests/out/*.csv 로 저장합니다.
   실행: node tests/mock_server.js [포트]  →  http://localhost:8787/?api=/exec */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadGas, toCSV } = require('./mock_gas');

const PORT = Number(process.argv[2] || process.env.PORT || 8787);
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const gas = loadGas();
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

function dump() {
  fs.mkdirSync(OUT, { recursive: true }); // 실행 중에 폴더가 지워져도 다시 만듦
  for (const [name, sh] of Object.entries(gas.sheets)) fs.writeFileSync(path.join(OUT, name + '.csv'), toCSV(sh));
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/exec' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const out = gas.ctx.doPost({ postData: { contents: body } });
      dump();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(out.text);
    });
    return;
  }
  if (url.pathname === '/sheets') {
    const o = {};
    for (const [n, sh] of Object.entries(gas.sheets)) o[n] = sh.data;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(o));
  }
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
  if (!p) p = 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, () => console.log('AHP 테스트 서버: http://localhost:' + PORT + '/?api=/exec'));
