/* AHP 설문 화면 로직. 내용은 config.js, 계산은 ahp.js 에 있습니다. */
(function () {
  "use strict";
  var C = window.SURVEY_CONFIG, A = window.AHP;
  var KEY = "ahp_survey_" + C.VERSION;
  var TEST_KEY = KEY + "_test_submissions";
  var app = document.getElementById("app");

  /* ---------- 저장 주소 ---------- */
  function endpoint() {
    var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.protocol === "file:";
    var api = new URLSearchParams(location.search).get("api");
    if (local && api) return api;              // 로컬 테스트에서만 주소를 바꿀 수 있음
    return C.SCRIPT_URL || "";
  }
  var ENDPOINT = endpoint();
  var IS_TEST = new URLSearchParams(location.search).get("test") === "1";   // 배포 후 시험 응답 표시용
  if (!ENDPOINT) document.getElementById("testmode").hidden = false;

  /* ---------- 상태 ---------- */
  function rid() {
    var a = new Uint8Array(6); (window.crypto || window.msCrypto).getRandomValues(a);
    return "R" + Array.prototype.map.call(a, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }
  function fresh() {
    return { rid: rid(), startedAt: Date.now(), step: "intro", consent: null, scr: {}, prof: {}, p6other: "",
             A: {}, B: {}, log: {}, e1: "", sent: null };
  }
  if (new URLSearchParams(location.search).get("reset") === "1") {
    localStorage.removeItem(KEY);
    history.replaceState(null, "", location.pathname + location.search.replace(/[?&]reset=1/, "").replace(/^&/, "?"));
  }
  var S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch (e) { S = fresh(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 저장 공간 부족 등 */ } }

  /* ---------- 비교 묶음 ---------- */
  var BLOCKS = [{ id: "B1", title: "평가기준 간 비교", items: C.criteria }].concat(
    C.criteria.map(function (c, i) {
      return { id: "B" + (i + 2), parent: c, title: c.id + " " + c.name + "의 하위기준 간 비교", items: c.subs };
    }));
  if (!S.log) S.log = {};
  BLOCKS.forEach(function (b) {
    b.n = b.items.length; b.pairs = A.pairsOf(b.n);
    if (!S.B[b.id] || S.B[b.id].length !== b.pairs.length) S.B[b.id] = b.pairs.map(function () { return null; });
    // CR 수정 이력: cr0 = 묶음을 처음 다 채웠을 때의 CR, warn = CR 경고가 뜬 횟수,
    // edits = 처음 다 채운 뒤 응답을 바꾼 횟수, bad = 지금 경고 상태인지
    if (!S.log[b.id]) S.log[b.id] = { cr0: null, warn: 0, edits: 0, bad: false };
  });

  // 응답자가 쌍대비교 값을 바꿀 때만 부른다(화면을 다시 그릴 때는 세지 않음)
  function logChange(b) {
    var L = S.log[b.id], r = blockState(b);
    if (L.cr0 !== null) L.edits++;
    if (!r.complete) return;
    if (L.cr0 === null) L.cr0 = b.n >= 3 ? r.CR : 0;
    var bad = b.n >= 3 && r.CR > C.CR_LIMIT;
    if (bad && !L.bad) L.warn++;   // 기준 이하 → 초과로 바뀔 때마다 경고 1회
    L.bad = bad;
  }
  var SUBS = []; C.criteria.forEach(function (c) { c.subs.forEach(function (s) { SUBS.push(s); }); });
  var NPAIRS = BLOCKS.reduce(function (s, b) { return s + b.pairs.length; }, 0);

  var STEPS = ["intro", "screen", "partA"]
    .concat(BLOCKS.map(function (b) { return b.id; })).concat(["closing"]);
  // 예전 버전에서 저장된 단계 이름을 새 단계로 옮김
  var OLD = { profile: "screen", terms: "partA", partB: "B1" };
  if (OLD[S.step]) S.step = OLD[S.step];

  /* ---------- 공통 ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  // 받침에 따라 조사 고르기 (숫자로 끝나면 읽는 소리 기준: 0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔은 받침 있음)
  function josa(word, withB, withoutB) {
    var ch = String(word).slice(-1), code = ch.charCodeAt(0), has;
    if (/[0-9]/.test(ch)) has = "013678".indexOf(ch) >= 0;
    else if (code >= 0xAC00 && code <= 0xD7A3) has = (code - 0xAC00) % 28 !== 0;
    else has = false;
    return word + (has ? withB : withoutB);
  }
  function key(id) { return String(id).replace(/-/g, "_"); }
  var WORDS = { 1: "똑같이 중요", 2: "조금 더 중요", 3: "약간 더 중요", 4: "약간~꽤 사이로 더 중요", 5: "꽤 더 중요",
                6: "꽤~매우 사이로 더 중요", 7: "매우 더 중요", 8: "매우~절대적 사이로 더 중요", 9: "절대적으로 더 중요" };
  function readSigned(b, k, s) {
    var p = b.pairs[k], L = b.items[p[0]], R = b.items[p[1]];
    if (s === null || s === undefined) return "";
    if (s === 1) return josa(L.id, "과", "와") + " " + josa(R.id, "이", "가") + " 똑같이 중요(1)";
    var big = s > 0 ? L : R, small = s > 0 ? R : L, v = Math.abs(s);
    return josa(big.id, "이", "가") + " " + small.id + "보다 " + WORDS[v] + "(" + v + ")";
  }

  document.getElementById("hKicker").textContent = C.subtitle;
  document.getElementById("hTitle").textContent = C.title;
  document.getElementById("hMeta").textContent = "회신 기한 " + C.deadline + " · 문의 " + C.researcher.name + " (" + C.researcher.email + ", " + C.researcher.phone + ")";

  function progress() {
    var i = STEPS.indexOf(S.step), done = S.step === "done";
    var pct = done ? 100 : Math.max(0, Math.round(i / STEPS.length * 100));
    document.getElementById("pbar").style.width = pct + "%";
    var b = BLOCKS.filter(function (x) { return x.id === S.step; })[0];
    document.getElementById("ptext").textContent = done ? "완료" : (b ? "쌍대비교 " + b.id.slice(1) + " / " + BLOCKS.length : pct + "%");
  }

  function go(step) { S.step = step; save(); render(); window.scrollTo(0, 0); }
  function next() { go(STEPS[STEPS.indexOf(S.step) + 1]); }
  function prev() { go(STEPS[STEPS.indexOf(S.step) - 1]); }
  function nav(prevOk, nextLabel) {
    return '<div class="nav">' + (prevOk ? '<button class="secondary" data-act="prev">이전</button>' : "<span></span>") +
      '<button class="primary" data-act="next" id="btnNext">' + (nextLabel || "다음") + "</button></div>" +
      '<div id="msg" role="alert"></div>';
  }
  function showMsg(html, ok) {
    var m = document.getElementById("msg");
    if (m) m.innerHTML = html ? '<div class="alert ' + (ok ? "ok" : "bad") + '">' + html + "</div>" : "";
  }
  function radio(name, attrs, value, label, checked, type) {
    return '<label class="opt' + (checked ? " on" : "") + '"><input type="' + (type || "radio") + '" name="' + name + '" value="' + esc(value) + '" ' +
      attrs + (checked ? " checked" : "") + "> " + esc(label) + "</label>";
  }

  /* ---------- 화면 ---------- */
  var VIEWS = {};

  VIEWS.intro = function () {
    var R = C.researcher;
    return '<div class="card intro">' +
      "<p>안녕하십니까? 한림대학교 MICE기획경영전공 석사과정 " + esc(R.name) + "입니다.</p>" +
      "<p>본 조사는 B2B 전시회 운영 데이터 가운데 <b>어떤 영역을 먼저 체계화해야 하는지</b> 전문가 판단으로 우선순위를 도출하기 위한 것입니다. " +
      "델파이 조사로 확정된 <b>" + C.criteria.length + "개 데이터 영역·" + SUBS.length + "개 세부항목</b>을 두 개씩 놓고 " +
      "<b>「어느 쪽을 먼저 체계화해야 하는가」</b>를 비교해 주시면 됩니다.</p>" +
      "<p>응답 내용은 연구 목적으로만 활용됩니다. 성함은 응답 여부와 중복 응답 확인에만 사용하고 분석 전에 삭제하며, 결과는 통계로만 발표합니다. 참여는 자유이며 언제든 그만두실 수 있습니다.</p>" +
      '<div class="callout">약 10~15분 · 현재 관리 수준 ' + SUBS.length + "문항, 중요도 비교 " + NPAIRS + "문항. " +
      "비교 묶음마다 <b>응답의 일관성(CR)이 자동으로 확인</b>되며, 기준을 넘으면 다시 볼 문항을 알려 드립니다. " +
      "응답은 이 브라우저에 자동 저장되므로 중간에 닫았다가 이어서 하셔도 됩니다.</div>" +
      '<p class="muted">문의 ' + esc(R.name) + " (" + esc(R.phone) + ", " + esc(R.email) + ")</p>" +
      '<div class="q"><div class="qt">위 내용을 확인하였으며, 조사 참여에 동의하십니까?</div><div class="opts">' +
      radio("consent", 'data-f="consent"', "yes", "동의합니다", S.consent === "yes") +
      radio("consent", 'data-f="consent"', "no", "동의하지 않습니다", S.consent === "no") +
      "</div></div>" + nav(false, "시작하기") + "</div>";
  };

  VIEWS.screen = function () {
    return '<div class="card"><h2>' + (C.screening.length ? "Ⅰ. 응답 자격 확인과 응답자 정보" : "Ⅰ. 응답자 정보") + "</h2>" + C.screening.map(function (q) {
      var v = S.scr[q.id];
      return '<div class="q"><div class="qt">' + esc(q.id) + ". " + esc(q.text) + "</div>" + (q.hint ? '<div class="qh">' + esc(q.hint) + "</div>" : "") +
        '<div class="opts">' + radio(q.id, 'data-f="scr" data-id="' + q.id + '"', 1, "예", v === 1) +
        radio(q.id, 'data-f="scr" data-id="' + q.id + '"', 2, "아니오", v === 2) + "</div></div>";
    }).join("") + (C.screening.length ? '<hr class="sep">' : "") + C.profile.map(function (q) {
      var v = S.prof[q.id];
      if (q.type === "text") {
        return '<div class="q" id="q_' + q.id + '"><div class="qt">' + esc(q.id) + ". " + esc(q.text) + "</div>" +
          (q.hint ? '<div class="qh">' + esc(q.hint) + "</div>" : "") +
          '<input type="text" data-f="proft" data-id="' + q.id + '" maxlength="30" autocomplete="name" placeholder="' + esc(q.placeholder || "") + '" value="' + esc(v || "") + '"></div>';
      }
      var body = q.options.map(function (o, i) {
        if (q.type === "single") return radio(q.id, 'data-f="prof" data-id="' + q.id + '"', i + 1, o, v === i + 1);
        var on = v && v[i] === 1;
        return radio(q.id + "_" + i, 'data-f="profm" data-id="' + q.id + '" data-i="' + i + '"', 1, o, on, "checkbox");
      }).join("");
      var other = (q.otherIndex !== undefined) ? '<div style="margin-top:8px"><input type="text" data-f="p6other" placeholder="기타를 고르신 경우 적어 주십시오" value="' + esc(S.p6other) + '"></div>' : "";
      return '<div class="q" id="q_' + q.id + '"><div class="qt">' + esc(q.id) + ". " + esc(q.text) + '</div><div class="opts">' + body + "</div>" + other + "</div>";
    }).join("") + nav(true) + "</div>";
  };

  VIEWS.partA = function () {
    var head = "<tr><th>하위기준</th>" + [1, 2, 3, 4, 5, 6, 7].map(function (i) { return "<th>" + i + "</th>"; }).join("") + "</tr>";
    var rows = SUBS.map(function (s) {
      var v = S.A[s.id];
      return '<tr id="a_' + key(s.id) + '"><td><span class="code">' + esc(s.id) + "</span>" + esc(s.name) + '<span class="d">' + esc(s.desc) + "</span></td>" +
        [1, 2, 3, 4, 5, 6, 7].map(function (i) {
          return '<td><label><input type="radio" name="A_' + key(s.id) + '" value="' + i + '" data-f="A" data-id="' + s.id + '"' + (v === i ? " checked" : "") +
            ' aria-label="' + esc(s.id) + " " + i + '점"></label></td>';
        }).join("") + "</tr>";
    }).join("");
    var terms = '<div class="callout terms">' + C.terms.map(function (t) { return "<div><b>" + esc(t[0]) + "</b> " + esc(t[1]) + "</div>"; }).join("") + "</div>";
    return '<div class="card"><h2>Ⅱ. ' + esc(C.partA.title) + "</h2>" + terms + "<p>" + esc(C.partA.question) + '</p><div class="anchors">' +
      C.partA.anchors.map(function (a) { return "<span>" + esc(a) + "</span>"; }).join("") + "</div>" +
      '<table class="likert"><thead>' + head + "</thead><tbody>" + rows + "</tbody></table>" + nav(true) + "</div>";
  };

  // 평가 계층구조 그림: config의 criteria로 그리므로 계층을 고치면 그림도 같이 바뀜
  function hierarchy() {
    return '<figure class="hier" aria-label="평가 계층구조"><figcaption>평가 계층구조</figcaption>' +
      '<div class="hier-goal"><span class="lv">목표</span>' + esc(C.goal) + "</div>" +
      '<div class="hier-cols">' + C.criteria.map(function (c) {
        return '<div class="hier-col"><div class="hier-c"><b>' + esc(c.id) + "</b>" + esc(c.name) + "</div><ul>" +
          c.subs.map(function (s) { return "<li><b>" + esc(s.id) + "</b>" + esc(s.name) + "</li>"; }).join("") + "</ul></div>";
      }).join("") + "</div></figure>";
  }

  // Part B 안내: 첫 비교 묶음(B1) 위에 함께 보여 줌
  function partBIntro() {
    return '<h2>Ⅲ. Part B — 상대적 중요도 비교</h2><p>' + esc(C.partB.intro) + "</p>" + hierarchy() +
      '<table class="scale-table"><tr><th>점수</th><th>의미</th></tr>' + C.partB.scale.map(function (r) { return "<tr><td>" + esc(r[0]) + "</td><td>" + esc(r[1]) + "</td></tr>"; }).join("") + "</table>" +
      '<p class="muted">예) "C1이 C2보다 꽤 더 중요하다"고 보시면 왼쪽(C1 쪽)의 5를 고릅니다. 고르면 버튼 아래에 판단이 문장으로 표시되니 방향이 맞는지 확인해 주십시오. ' +
      "비교는 " + BLOCKS.length + "개 묶음, 모두 " + NPAIRS + "문항이며, 묶음마다 CR이 " + C.CR_LIMIT + "을 넘으면 어긋나는 비교를 노란색으로 표시해 드립니다.</p>" +
      '<hr class="sep">';
  }

  function pairRow(b, k) {
    var p = b.pairs[k], L = b.items[p[0]], R = b.items[p[1]], v = S.B[b.id][k];
    var vals = [9, 8, 7, 6, 5, 4, 3, 2, 1, -2, -3, -4, -5, -6, -7, -8, -9];
    var name = b.id + "_" + k;
    var btns = vals.map(function (s) {
      return '<label class="' + (s === 1 ? "mid" : "") + '"><input type="radio" name="' + name + '" value="' + s + '" data-f="B" data-b="' + b.id + '" data-k="' + k + '"' +
        (v === s ? " checked" : "") + ' aria-label="' + esc(s === 1 ? "같음" : (s > 0 ? L.id : R.id) + " 쪽 " + Math.abs(s)) + '"><span>' + Math.abs(s) + "</span></label>";
    }).join("");
    return '<div class="pw" id="pw_' + b.id + "_" + k + '"><div class="names"><span>' + esc(L.id) + " " + esc(L.name) + "<small>" + esc(L.desc) + "</small></span><span>" +
      esc(R.id) + " " + esc(R.name) + "<small>" + esc(R.desc) + '</small></span></div><div class="scale" role="radiogroup" aria-label="' + esc(L.id + " 대 " + R.id) + '">' + btns +
      '</div><div class="dir"><span>← ' + esc(josa(L.id, "이", "가")) + " 더 중요</span><span>같음</span><span>" + esc(josa(R.id, "이", "가")) + ' 더 중요 →</span></div><div class="read">' + esc(readSigned(b, k, v)) +
      '</div><div class="tip" hidden></div></div>';
  }

  function blockView(b) {
    var idx = BLOCKS.indexOf(b) + 1;
    var lead = b.parent ? "<p>" + esc(b.parent.id + " " + b.parent.name) + "에 속한 하위기준끼리 비교합니다. 이 영역 안에서 먼저 체계화해야 할 항목은 무엇입니까?</p>"
                        : "<p>" + C.criteria.length + "개 평가기준(데이터 영역)끼리 비교합니다. 어느 영역을 먼저 체계화해야 합니까?</p>";
    return '<div class="card">' + (idx === 1 ? partBIntro() : "") + "<" + (idx === 1 ? "h3" : "h2") + ">B" + idx + ". " + esc(b.title) + " (" + b.pairs.length + "문항)</" + (idx === 1 ? "h3" : "h2") + ">" + lead +
      b.pairs.map(function (_, k) { return pairRow(b, k); }).join("") +
      '<div class="crbox" id="crbox" aria-live="polite"></div>' + nav(true, idx === BLOCKS.length ? "다음" : "다음 묶음") + "</div>";
  }

  function blockState(b) { return A.evaluate(b.n, S.B[b.id]); }

  function updateBlock(b) {
    var r = blockState(b), box = document.getElementById("crbox");
    var answered = S.B[b.id].filter(function (x) { return x !== null; }).length;
    var nb = document.getElementById("btnNext");
    if (nb) { if (r.complete && (b.n < 3 || r.CR <= C.CR_LIMIT)) nb.removeAttribute("aria-disabled"); else nb.setAttribute("aria-disabled", "true"); }
    b.pairs.forEach(function (_, k) {
      var el = document.getElementById("pw_" + b.id + "_" + k);
      el.classList.remove("flag"); el.querySelector(".tip").hidden = true;
      el.querySelector(".read").textContent = readSigned(b, k, S.B[b.id][k]);
    });
    if (!r.complete) {
      box.className = "crbox"; box.textContent = "응답 " + answered + " / " + b.pairs.length + " · 모두 응답하면 일관성 비율(CR)을 계산합니다.";
      return r;
    }
    if (b.n < 3 || r.CR <= C.CR_LIMIT) {
      box.className = "crbox ok";
      box.textContent = b.n < 3 ? "응답 완료" : "일관성 비율(CR) " + r.CR.toFixed(3) + " — 기준(" + C.CR_LIMIT + " 이하)을 충족합니다.";
      showMsg("");
      return r;
    }
    box.className = "crbox bad";
    box.textContent = "일관성 비율(CR) " + r.CR.toFixed(3) + " — 기준(" + C.CR_LIMIT + ")을 넘습니다. 노란색으로 표시된 비교를 다시 확인해 주십시오.";
    var w = r.worst.filter(function (x) { return x.suggested !== x.current; });
    if (!w.length) w = r.worst;
    var top = w.slice(0, b.n >= 5 ? 2 : 1);
    top.forEach(function (x) {
      var el = document.getElementById("pw_" + b.id + "_" + x.k), tip = el.querySelector(".tip");
      el.classList.add("flag"); tip.hidden = false;
      // 특정 값을 제시하면 응답을 유도할 수 있어 위치만 알려 줌
      tip.textContent = "이 비교가 이 묶음의 다른 응답과 가장 어긋납니다. 이 비교를 포함해 응답을 다시 확인해 주십시오.";
    });
    return r;
  }

  VIEWS.closing = function () {
    return '<div class="card"><h2>Ⅳ. 마무리</h2><div class="q"><div class="qt">' + esc(C.closing.id) + ". " + esc(C.closing.text) + "</div>" +
      '<textarea data-f="e1" maxlength="2000">' + esc(S.e1) + "</textarea></div>" +
      '<p class="muted">[응답 제출]을 누르면 응답이 전송됩니다. 제출한 뒤에는 응답을 고칠 수 없습니다.</p>' + nav(true, "응답 제출") + "</div>";
  };

  VIEWS.done = function () {
    var extra = "";
    if (!ENDPOINT) {
      var n = (JSON.parse(localStorage.getItem(TEST_KEY) || "[]")).length;
      extra = '<div class="alert bad">테스트 모드라서 응답이 서버로 전송되지 않았습니다. 이 브라우저에 저장된 테스트 응답: ' + n + '건</div>' +
        '<div class="nav"><button class="secondary" data-act="csv">테스트 응답 CSV 내려받기</button><button class="secondary" data-act="restart">새 응답 시작</button></div>';
    }
    return '<div class="card"><h2>설문에 응답해 주셔서 감사합니다</h2><p>응답이 제출되었습니다. 귀한 시간을 내어 주셔서 진심으로 감사드립니다.</p>' +
      '<p class="muted">궁금한 점은 연구자 ' + esc(C.researcher.name) + "(" + esc(C.researcher.email) + ")에게 연락해 주십시오.</p>" + extra + "</div>";
  };
  VIEWS.out = function () {
    return '<div class="card"><h2>설문이 종료되었습니다</h2><p>' + esc(C.screenOutMessage) + "</p>" +
      '<div class="nav"><button class="secondary" data-act="back-screen">응답을 잘못 고르셨다면 돌아가기</button></div></div>';
  };
  VIEWS.declined = function () {
    return '<div class="card"><h2>설문이 종료되었습니다</h2><p>참여에 동의하지 않으셨습니다. 시간을 내어 주셔서 감사합니다.</p>' +
      '<div class="nav"><button class="secondary" data-act="back-intro">처음으로 돌아가기</button></div></div>';
  };

  function render() {
    if (S.sent && S.step !== "done") S.step = "done";
    var b = BLOCKS.filter(function (x) { return x.id === S.step; })[0];
    app.innerHTML = b ? blockView(b) : (VIEWS[S.step] || VIEWS.intro)();
    if (b) updateBlock(b);
    progress();
  }

  /* ---------- 입력 처리 ---------- */
  function syncOn(input) {
    var group = input.closest(".opts");
    if (!group) return;
    group.querySelectorAll(".opt").forEach(function (l) { l.classList.toggle("on", l.querySelector("input").checked); });
  }
  app.addEventListener("change", function (e) {
    var t = e.target, f = t.getAttribute("data-f");
    if (!f) return;
    if (f === "consent") S.consent = t.value;
    else if (f === "scr") S.scr[t.getAttribute("data-id")] = Number(t.value);
    else if (f === "prof") S.prof[t.getAttribute("data-id")] = Number(t.value);
    else if (f === "profm") {
      var id = t.getAttribute("data-id"), q = C.profile.filter(function (x) { return x.id === id; })[0];
      var arr = S.prof[id] || q.options.map(function () { return 0; });
      arr[Number(t.getAttribute("data-i"))] = t.checked ? 1 : 0; S.prof[id] = arr;
    } else if (f === "A") {
      S.A[t.getAttribute("data-id")] = Number(t.value);
      var row = t.closest("tr"); if (row) row.classList.remove("miss");
    } else if (f === "B") {
      var b = BLOCKS.filter(function (x) { return x.id === t.getAttribute("data-b"); })[0];
      S.B[b.id][Number(t.getAttribute("data-k"))] = Number(t.value);
      logChange(b); save(); updateBlock(b); return;
    }
    syncOn(t); save();
  });
  app.addEventListener("input", function (e) {
    var f = e.target.getAttribute("data-f");
    if (f === "p6other") { S.p6other = e.target.value; save(); }
    if (f === "proft") { S.prof[e.target.getAttribute("data-id")] = e.target.value; save(); }
    if (f === "e1") { S.e1 = e.target.value; save(); }
  });

  /* ---------- 단계별 확인 ---------- */
  function validate() {
    var st = S.step, b = BLOCKS.filter(function (x) { return x.id === st; })[0];
    if (st === "intro") {
      if (!S.consent) return "참여 동의 여부를 골라 주십시오.";
      if (S.consent === "no") { go("declined"); return false; }
    }
    if (st === "screen") {
      var miss = C.screening.filter(function (q) { return !S.scr[q.id]; });
      if (miss.length) return miss.map(function (q) { return q.id; }).join(", ") + " 문항에 응답해 주십시오.";
      var fail = C.screening.filter(function (q) { return S.scr[q.id] === 2; });
      if (fail.length) { sendScreenOut(fail[0].id); go("out"); return false; }
    }
    if (st === "screen") {
      var m = C.profile.filter(function (q) {
        var v = S.prof[q.id];
        if (q.type === "text") return !(typeof v === "string" && v.trim());
        return q.type === "single" ? !v : !(v && v.some(function (x) { return x === 1; }));
      });
      if (m.length) {
        var el = document.getElementById("q_" + m[0].id); if (el) el.scrollIntoView({ block: "center" });
        return m.map(function (q) { return q.id; }).join(", ") + " 문항에 응답해 주십시오.";
      }
    }
    if (st === "partA") {
      var ma = SUBS.filter(function (s) { return !S.A[s.id]; });
      if (ma.length) {
        ma.forEach(function (s) { var r = document.getElementById("a_" + key(s.id)); if (r) r.classList.add("miss"); });
        document.getElementById("a_" + key(ma[0].id)).scrollIntoView({ block: "center" });
        return "응답하지 않은 항목이 " + ma.length + "개 있습니다(" + ma.map(function (s) { return s.id; }).join(", ") + ").";
      }
    }
    if (b) {
      var r = blockState(b);
      if (!r.complete) {
        var left = S.B[b.id].map(function (v, k) { return v === null ? k : -1; }).filter(function (k) { return k >= 0; });
        document.getElementById("pw_" + b.id + "_" + left[0]).scrollIntoView({ block: "center" });
        return "아직 응답하지 않은 비교가 " + left.length + "개 있습니다.";
      }
      if (b.n >= 3 && r.CR > C.CR_LIMIT) {
        var f = document.querySelector(".pw.flag"); if (f) f.scrollIntoView({ block: "center" });
        return "일관성 비율(CR)이 " + r.CR.toFixed(3) + "로 기준(" + C.CR_LIMIT + ")을 넘어 다음으로 넘어갈 수 없습니다. 노란색으로 표시된 비교를 다시 확인해 주십시오.";
      }
    }
    return true;
  }

  /* ---------- 저장 자료 만들기 ---------- */
  function round(x, d) { var p = Math.pow(10, d); return Math.round(x * p) / p; }
  function buildRecord() {
    var row = [], cb = [];
    function add(k, v, d) { row.push([k, v]); cb.push([k, d]); }
    add("type", IS_TEST ? "test" : "complete", "complete = 응답 완료, test = 연구자 시험 응답(분석에서 제외)");
    add("submitted_at", new Date().toISOString(), "제출 시각(UTC, 응답자 기기 기준)");
    add("respondent_id", S.rid, "응답자 무작위 번호(같은 기기에서 다시 제출하면 같은 번호)");
    add("version", C.VERSION, "설문 버전");
    add("duration_min", round((Date.now() - S.startedAt) / 60000, 1), "시작부터 제출까지 걸린 시간(분)");
    C.screening.forEach(function (q) { add(q.id, S.scr[q.id], q.text + " (1=예, 2=아니오)"); });
    C.profile.forEach(function (q) {
      if (q.type === "text") add(q.id, String(S.prof[q.id] || "").trim(), q.text + " (직접 입력)");
      else if (q.type === "single") add(q.id, S.prof[q.id], q.text + " (" + q.options.map(function (o, i) { return (i + 1) + "=" + o; }).join(", ") + ")");
      else q.options.forEach(function (o, i) { add(q.id + "_" + (i + 1), (S.prof[q.id] || [])[i] || 0, q.text.replace(/ \(모두 선택\)/, "") + ": " + o + " (1=선택, 0=미선택)"); });
      if (q.otherIndex !== undefined) add(q.id + "_other", S.p6other || "", q.text.replace(/ \(모두 선택\)/, "") + ": 기타 내용");
    });
    SUBS.forEach(function (s) { add("A_" + key(s.id), S.A[s.id], "Part A 현재 관리 수준 " + s.id + " " + s.name + " (1~7)"); });
    var res = {};
    BLOCKS.forEach(function (b) {
      var r = blockState(b); res[b.id] = r;
      b.pairs.forEach(function (p, k) {
        var L = b.items[p[0]], R = b.items[p[1]];
        add(b.id + "_" + key(L.id) + "_" + key(R.id), round(r.ratios[k], 6),
            "쌍대비교 " + L.id + " 대 " + R.id + ": a_ij 값(1보다 크면 " + L.id + "가 더 중요, 1/9~9)");
      });
    });
    BLOCKS.forEach(function (b) { add("CR_" + b.id, b.n >= 3 ? round(res[b.id].CR, 4) : 0, b.title + "의 일관성 비율(CR)"); });
    BLOCKS.forEach(function (b) {
      var L = S.log[b.id];
      add("CR0_" + b.id, L.cr0 === null ? "" : round(L.cr0, 4), b.title + ": 모든 비교를 처음 다 채웠을 때의 CR(수정 전)");
      add("WARN_" + b.id, L.warn, b.title + ": CR 기준 초과 경고가 뜬 횟수(0 = 한 번도 안 뜸)");
      add("EDIT_" + b.id, L.edits, b.title + ": 처음 다 채운 뒤 비교 값을 바꾼 횟수");
    });
    C.criteria.forEach(function (c, i) { add("W_" + key(c.id), round(res.B1.w[i], 6), "평가기준 가중치 " + c.id + " " + c.name); });
    C.criteria.forEach(function (c, ci) {
      var r = res["B" + (ci + 2)];
      c.subs.forEach(function (s, si) { add("L_" + key(s.id), round(r.w[si], 6), "하위기준 국지 가중치 " + s.id + " " + s.name); });
    });
    C.criteria.forEach(function (c, ci) {
      var r = res["B" + (ci + 2)];
      c.subs.forEach(function (s, si) { add("G_" + key(s.id), round(res.B1.w[ci] * r.w[si], 6), "하위기준 종합 가중치 " + s.id + " " + s.name); });
    });
    add(C.closing.id, S.e1 || "", C.closing.text);
    add("raw_json", JSON.stringify({ scr: S.scr, prof: S.prof, p6other: S.p6other, A: S.A, B: S.B, e1: S.e1 }), "원자료(화면 값: 양수=왼쪽 항목이 더 중요, 음수=오른쪽 항목이 더 중요)");
    return { sheet: "응답", row: row, codebook: cb };
  }

  function sendScreenOut(failedId) {
    var row = [["type", IS_TEST ? "test_screen_out" : "screen_out"], ["submitted_at", new Date().toISOString()], ["respondent_id", S.rid], ["version", C.VERSION], ["failed_at", failedId]];
    C.screening.forEach(function (q) { row.push([q.id, S.scr[q.id] || ""]); });
    post({ sheet: "선별종료", row: row, codebook: [] }).catch(function () { /* 선별 종료 기록은 실패해도 진행 */ });
  }

  function post(rec) {
    if (!ENDPOINT) {
      var list = JSON.parse(localStorage.getItem(TEST_KEY) || "[]"); list.push(rec);
      localStorage.setItem(TEST_KEY, JSON.stringify(list));
      return Promise.resolve();
    }
    return fetch(ENDPOINT, { method: "POST", redirect: "follow", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(rec) })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json().then(function (j) { if (!j || j.result !== "ok") throw new Error(j && j.error || "server"); });
      });
  }

  function download(name, type, text) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function toCSV(records) {
    var keys = [];
    records.forEach(function (r) { r.row.forEach(function (kv) { if (keys.indexOf(kv[0]) < 0) keys.push(kv[0]); }); });
    var q = function (v) { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    return "﻿" + keys.join(",") + "\n" + records.map(function (r) {
      var m = {}; r.row.forEach(function (kv) { m[kv[0]] = kv[1]; });
      return keys.map(function (k) { return q(m[k]); }).join(",");
    }).join("\n");
  }

  function submit(btn) {
    var rec = buildRecord();
    btn.setAttribute("aria-disabled", "true"); btn.textContent = "제출 중…";
    post(rec).then(function () {
      S.sent = new Date().toISOString(); go("done");
    }).catch(function (err) {
      btn.removeAttribute("aria-disabled"); btn.textContent = "다시 제출";
      showMsg("제출에 실패했습니다(" + esc(err.message) + "). 인터넷 연결을 확인한 뒤 [다시 제출]을 눌러 주십시오. 계속 실패하면 " +
        '<a href="#" data-act="savefile">응답 파일을 저장</a>해 ' + esc(C.researcher.email) + "로 보내 주십시오.");
      window._lastRecord = rec;
    });
  }

  app.addEventListener("click", function (e) {
    var t = e.target.closest("[data-act]");
    if (!t) return;
    var act = t.getAttribute("data-act");
    if (act === "prev") return prev();
    if (act === "back-screen") return go("screen");
    if (act === "back-intro") { S.consent = null; return go("intro"); }
    if (act === "savefile") { e.preventDefault(); return download("AHP응답_" + S.rid + ".json", "application/json", JSON.stringify(window._lastRecord || buildRecord(), null, 1)); }
    if (act === "csv") return download("AHP_테스트응답.csv", "text/csv;charset=utf-8", toCSV(JSON.parse(localStorage.getItem(TEST_KEY) || "[]").filter(function (r) { return r.sheet === "응답"; })));
    if (act === "restart") { localStorage.removeItem(KEY); S = fresh(); BLOCKS.forEach(function (b) { S.B[b.id] = b.pairs.map(function () { return null; }); }); return go("intro"); }
    if (act === "next") {
      if (t.getAttribute("aria-disabled") === "true" && S.step === "closing") return;
      var v = validate();
      if (v === false) return;
      if (v !== true) return showMsg(esc(v));
      if (S.step === "closing") return submit(t);
      next();
    }
  });

  // 테스트용으로 내부 상태 확인 함수 노출
  window.__survey = { state: function () { return S; }, blocks: BLOCKS, buildRecord: buildRecord, endpoint: ENDPOINT };

  render();
})();
