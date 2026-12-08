/* Code.gs 를 Node에서 실행하기 위한 가짜 구글 시트 환경 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function makeSheet(name) {
  const data = []; // 2차원 배열
  const sheet = {
    name, data,
    getLastRow: () => data.length,
    getLastColumn: () => data.reduce((m, r) => Math.max(m, r.length), 0),
    setFrozenRows: () => sheet,
    getRange: (r, c, nr = 1, nc = 1) => {
      const range = {
        setValues: (vals) => {
          if (vals.length !== nr || vals.some((row) => row.length !== nc)) throw new Error('size mismatch');
          for (let i = 0; i < nr; i++) {
            while (data.length < r + i) data.push([]);
            const row = data[r + i - 1];
            for (let j = 0; j < nc; j++) row[c + j - 1] = vals[i][j];
          }
          return range;
        },
        getValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = data[r + i - 1] || [];
            const o = [];
            for (let j = 0; j < nc; j++) o.push(row[c + j - 1] === undefined ? '' : row[c + j - 1]);
            out.push(o);
          }
          return out;
        },
        setFontWeight: () => range,
      };
      return range;
    },
  };
  return sheet;
}

function loadGas() {
  const sheets = {};
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = makeSheet(n)),
  };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, openById: () => ss },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ text: s, setMimeType() { return this; } }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps_script', 'Code.gs'), 'utf8'), ctx);
  return { ctx, sheets };
}

function toCSV(sheet) {
  const w = sheet.getLastColumn();
  const q = (v) => { v = v === undefined || v === null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '﻿' + sheet.data.map((r) => Array.from({ length: w }, (_, i) => q(r[i])).join(',')).join('\n') + '\n';
}

module.exports = { loadGas, toCSV };
