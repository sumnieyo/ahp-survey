/* AHP 계산 함수 (브라우저와 Node 테스트에서 함께 사용) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AHP = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Saaty 무작위 지수(RI), 인덱스 = 행렬 크기 n
  var RI = [0, 0, 0, 0.58, 0.90, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49];

  /* 화면 값(signed)과 행렬 값(a_ij)의 변환
     signed: 양수 k = 왼쪽(A)이 k만큼 더 중요, 음수 -k = 오른쪽(B)이 k만큼 더 중요, 1 = 같음 */
  function signedToRatio(s) {
    if (s === null || s === undefined || s === "") return null;
    s = Number(s);
    if (s === 1 || s === -1) return 1;
    return s > 0 ? s : 1 / Math.abs(s);
  }
  function ratioToSigned(r) {
    if (r >= 1) return Math.round(r);
    return -Math.round(1 / r);
  }

  // 모든 i<j 쌍을 문항 순서대로 생성
  function pairsOf(n) {
    var out = [];
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) out.push([i, j]);
    return out;
  }

  // ratios: pairsOf(n) 순서의 a_ij 배열
  function buildMatrix(n, ratios) {
    var M = [], p = pairsOf(n), i, j;
    for (i = 0; i < n; i++) { M.push([]); for (j = 0; j < n; j++) M[i].push(i === j ? 1 : null); }
    p.forEach(function (ij, k) {
      var a = ratios[k];
      M[ij[0]][ij[1]] = a;
      M[ij[1]][ij[0]] = 1 / a;
    });
    return M;
  }

  // 주 고유벡터(거듭제곱법)
  function eigen(M) {
    var n = M.length, w = [], i, j, it;
    for (i = 0; i < n; i++) w.push(1 / n);
    for (it = 0; it < 1000; it++) {
      var nw = [], sum = 0, diff = 0;
      for (i = 0; i < n; i++) {
        var s = 0;
        for (j = 0; j < n; j++) s += M[i][j] * w[j];
        nw.push(s); sum += s;
      }
      for (i = 0; i < n; i++) { nw[i] /= sum; diff = Math.max(diff, Math.abs(nw[i] - w[i])); }
      w = nw;
      if (diff < 1e-12) break;
    }
    var lambda = 0;
    for (i = 0; i < n; i++) {
      var r = 0;
      for (j = 0; j < n; j++) r += M[i][j] * w[j];
      lambda += r / w[i];
    }
    lambda /= n;
    return { w: w, lambda: lambda };
  }

  function consistency(M) {
    var n = M.length, e = eigen(M);
    if (n <= 2) return { w: e.w, lambda: n, CI: 0, CR: 0 };
    var CI = Math.max(0, (e.lambda - n) / (n - 1));
    return { w: e.w, lambda: e.lambda, CI: CI, CR: CI / RI[n] };
  }

  // 가장 모순이 큰 비교 쌍: a_ij 와 w_i/w_j 의 차이(로그) 순
  var SCALE = [1 / 9, 1 / 8, 1 / 7, 1 / 6, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  function nearestScale(r) {
    var best = 1, bd = Infinity;
    SCALE.forEach(function (s) { var d = Math.abs(Math.log(s) - Math.log(r)); if (d < bd) { bd = d; best = s; } });
    return best;
  }
  function inconsistentPairs(M, w) {
    var n = M.length, out = [];
    pairsOf(n).forEach(function (ij, k) {
      var i = ij[0], j = ij[1], a = M[i][j];
      // 제안값: 다른 항목을 거친 간접 비교(a_ik × a_kj)의 기하평균. 이 쌍 자체의 응답에 끌려가지 않음
      var s = 0, m = 0;
      for (var q = 0; q < n; q++) if (q !== i && q !== j) { s += Math.log(M[i][q] * M[q][j]); m++; }
      var implied = m ? Math.exp(s / m) : w[i] / w[j];
      out.push({ k: k, i: i, j: j, dev: Math.abs(Math.log(a * w[j] / w[i])),
                 current: ratioToSigned(a), suggested: ratioToSigned(nearestScale(implied)) });
    });
    out.sort(function (x, y) { return y.dev - x.dev; });
    return out;
  }

  // 응답 한 묶음 평가: signedValues 는 pairsOf(n) 순서의 화면 값
  function evaluate(n, signedValues) {
    var ratios = signedValues.map(signedToRatio);
    var complete = ratios.every(function (r) { return r !== null; });
    if (!complete) return { complete: false };
    var M = buildMatrix(n, ratios), c = consistency(M);
    return { complete: true, ratios: ratios, w: c.w, lambda: c.lambda, CI: c.CI, CR: c.CR,
             worst: n > 2 ? inconsistentPairs(M, c.w) : [] };
  }

  // 여러 응답자의 기하평균 통합(AIJ)
  function aggregateAIJ(listOfRatios) {
    var m = listOfRatios[0].length, out = [];
    for (var k = 0; k < m; k++) {
      var s = 0;
      listOfRatios.forEach(function (r) { s += Math.log(r[k]); });
      out.push(Math.exp(s / listOfRatios.length));
    }
    return out;
  }

  return { RI: RI, signedToRatio: signedToRatio, ratioToSigned: ratioToSigned, pairsOf: pairsOf,
           buildMatrix: buildMatrix, eigen: eigen, consistency: consistency,
           inconsistentPairs: inconsistentPairs, evaluate: evaluate, aggregateAIJ: aggregateAIJ };
});
