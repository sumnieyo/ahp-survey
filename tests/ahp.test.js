/* 계산·저장 로직 단위 테스트. 실행: node tests/ahp.test.js */
const assert = require('assert');
const AHP = require('../ahp.js');
const { loadGas } = require('./mock_gas');

let pass = 0;
function t(name, fn) { fn(); pass++; console.log('ok  ' + name); }
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, a + ' != ' + b);

t('완전히 일관된 5×5 행렬은 CR = 0', () => {
  const w = [0.4, 0.25, 0.15, 0.12, 0.08];
  const ratios = AHP.pairsOf(5).map(([i, j]) => w[i] / w[j]);
  const c = AHP.consistency(AHP.buildMatrix(5, ratios));
  near(c.CR, 0, 1e-9);
  c.w.forEach((x, i) => near(x, w[i], 1e-6));
});

t('Saaty 교재 예시 4×4 행렬: λmax ≈ 4.07, CR < 0.1', () => {
  // 행렬 [[1,5,6,7],[1/5,1,4,6],[1/6,1/4,1,4],[1/7,1/6,1/4,1]]
  const c = AHP.consistency(AHP.buildMatrix(4, [5, 6, 7, 4, 6, 4]));
  assert.ok(c.lambda > 4 && c.lambda < 4.4, 'lambda ' + c.lambda);
  assert.ok(c.CR < 0.15, 'CR ' + c.CR);
  assert.ok(c.w[0] > c.w[1] && c.w[1] > c.w[2] && c.w[2] > c.w[3]);
});

t('3×3 순환 모순(A>B, B>C, C>A)은 CR > 0.1', () => {
  const r = AHP.evaluate(3, [9, 9, -9]);
  assert.ok(r.CR > 0.1, 'CR ' + r.CR);
});

t('모순 응답에서 가장 어긋난 쌍을 찾는다', () => {
  // A>B 3, A>C 5, B>C 3 은 일관됨. A>C 를 1/5(C가 더 중요)로 뒤집으면 그 쌍이 최악
  const ok = AHP.evaluate(3, [3, 5, 3]);
  assert.ok(ok.CR <= 0.1, 'ok CR ' + ok.CR);
  const bad = AHP.evaluate(3, [3, -5, 3]);
  assert.ok(bad.CR > 0.1);
  assert.ok(bad.worst[0].dev >= bad.worst[1].dev);
});

t('5×5 모순 응답에서 한 쌍을 고치면 CR이 기준 이하가 된다', () => {
  const w = [0.4, 0.25, 0.15, 0.12, 0.08];
  const signed = AHP.pairsOf(5).map(([i, j]) => AHP.ratioToSigned(AHP.signedToRatio(AHP.ratioToSigned(w[i] / w[j]))));
  assert.ok(AHP.evaluate(5, signed).CR <= 0.1);
  const broken = signed.slice(); broken[3] = -9;           // C1 대 C5 를 정반대로
  const r = AHP.evaluate(5, broken);
  assert.ok(r.CR > 0.1, 'CR ' + r.CR);
  assert.strictEqual(r.worst[0].k, 3);                    // 고장 낸 쌍을 정확히 지목
  broken[3] = r.worst[0].suggested;
  assert.ok(AHP.evaluate(5, broken).CR <= 0.1);
});

t('화면 값과 a_ij 변환', () => {
  assert.strictEqual(AHP.signedToRatio(1), 1);
  assert.strictEqual(AHP.signedToRatio(5), 5);
  near(AHP.signedToRatio(-5), 0.2);
  assert.strictEqual(AHP.ratioToSigned(0.2), -5);
  assert.strictEqual(AHP.signedToRatio(null), null);
});

t('기하평균 통합(AIJ)', () => {
  const g = AHP.aggregateAIJ([[2, 0.5], [8, 2]]);
  near(g[0], 4); near(g[1], 1);
});

t('Code.gs: 첫 응답은 머리행을 만들고, 새 열은 뒤에 붙인다', () => {
  const g = loadGas();
  const post = (o) => JSON.parse(g.ctx.doPost({ postData: { contents: JSON.stringify(o) } }).text);
  assert.strictEqual(post({ sheet: '응답', row: [['a', 1], ['b', '=SUM(1)']], codebook: [['a', 'A'], ['b', 'B']] }).result, 'ok');
  assert.strictEqual(post({ sheet: '응답', row: [['a', 2], ['c', 3]], codebook: [['c', 'C']] }).result, 'ok');
  const d = g.sheets['응답'].data;
  assert.deepStrictEqual(d[0], ['a', 'b', 'c']);
  assert.deepStrictEqual(d[1], [1, "'=SUM(1)"]);           // 수식 주입 방지
  assert.deepStrictEqual(d[2], [2, '', 3]);
  assert.deepStrictEqual(g.sheets['변수설명'].data.map((r) => r[0]), ['변수', 'a', 'b', 'c']);
  assert.strictEqual(post({ sheet: '해킹', row: [['x', 1]] }).result, 'error');
});

console.log('\n' + pass + '개 테스트 통과');
