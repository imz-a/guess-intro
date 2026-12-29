/* ============================================================
   耳熟 · 听前奏猜歌  —  游戏逻辑
   ============================================================ */
(function () {
  'use strict';

  var SONGS = (window.SONGS || []).slice();
  var TOTAL_Q = 15;
  var ROUND_SEC = 40;
  var BASE_CLIP = 12;
  var EXTEND_SEC = 8;
  var RING_C = 2 * Math.PI * 112; // 与 CSS 中 stroke-dasharray 保持一致

  var PENALTY = { hint1: 10, hint2: 15, hint3: 10, extend: 8, wrong: 10 };

  /* 歌手资料：拼音首字母 + 别名（用于「歌名前带歌手名」的容错） */
  var ARTIST_META = {
    '周杰伦': { ini: 'ZJL', alias: ['周杰倫', 'Jay Chou', 'Jay'] },
    '林俊杰': { ini: 'LJJ', alias: ['林俊傑', 'JJ Lin', 'JJ'] },
    '陈奕迅': { ini: 'CYX', alias: ['陳奕迅', 'Eason Chan', 'Eason'] },
    '五月天': { ini: 'WYT', alias: ['五月天', 'Mayday'] },
    '邓紫棋': { ini: 'DZQ', alias: ['鄧紫棋', 'G.E.M.', 'GEM'] },
    '薛之谦': { ini: 'XZQ', alias: ['薛之謙', 'Joker Xue'] },
    '李荣浩': { ini: 'LRH', alias: ['李榮浩', 'Ronghao Li'] },
    '毛不易': { ini: 'MBY', alias: ['毛不易', 'Mao Buyi'] },
    '周深': { ini: 'ZS', alias: ['周深', 'Zhou Shen', 'Charlie Zhou'] },
    '许嵩': { ini: 'XS', alias: ['許嵩', 'Vae'] },
    '汪苏泷': { ini: 'WSL', alias: ['汪蘇瀧', 'Silence Wang'] },
    '孙燕姿': { ini: 'SYZ', alias: ['孫燕姿', 'Stefanie Sun'] },
    '蔡依林': { ini: 'CYL', alias: ['蔡依林', 'Jolin Tsai', 'Jolin'] },
    '王力宏': { ini: 'WLH', alias: ['王力宏', 'Leehom Wang', 'Leehom'] },
    '王心凌': { ini: 'WXL', alias: ['王心凌', 'Cyndi Wang'] },
    '张杰': { ini: 'ZJ', alias: ['張杰', 'Jason Zhang'] },
    '田馥甄': { ini: 'TFZ', alias: ['田馥甄', 'Hebe Tien', 'Hebe'] },
    '张韶涵': { ini: 'ZSH', alias: ['張韶涵', 'Angela Chang'] },
    '梁静茹': { ini: 'LJR', alias: ['梁靜茹', 'Fish Leong'] },
    '林宥嘉': { ini: 'LYJ', alias: ['林宥嘉', 'Yoga Lin'] },
    '苏打绿': { ini: 'SDL', alias: ['蘇打綠', 'sodagreen'] },
    '朴树': { ini: 'PS', alias: ['朴樹'] },
    '赵雷': { ini: 'ZL', alias: ['趙雷'] },
    '逃跑计划': { ini: 'TPJH', alias: ['逃跑計劃'] },
    '告五人': { ini: 'GWR', alias: ['告五人', 'Accusefive'] },
    '华晨宇': { ini: 'HCY', alias: ['華晨宇'] },
    '蔡健雅': { ini: 'CJY', alias: ['蔡健雅', 'Tanya Chua'] },
    '张碧晨': { ini: 'ZBC', alias: ['張碧晨'] },
    '陶喆': { ini: 'TZ', alias: ['陶喆', 'David Tao'] },
    '王菲': { ini: 'WF', alias: ['王菲', 'Faye Wong'] }
  };

  function metaOf(artist) {
    return ARTIST_META[artist] || { ini: '', alias: [artist] };
  }

  /* ---------------- 文本归一化与匹配 ---------------- */
  var STRIP_RE = /[\s\u3000《》「」『』“”‘’"'!！?？,，.。、·\-—_~～:：;；()（）\[\]【】\/\\|+&]/g;

  function rawNorm(s) {
    return String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(STRIP_RE, '');
  }

  // 从曲库里「繁体歌名 ↔ 简体歌名」自动学一张字表，玩家打繁体也能对上
  var T2S = {};
  (function buildT2S() {
    SONGS.forEach(function (s) {
      var t = rawNorm(s.title).split('');
      (s.aliases || []).forEach(function (a) {
        var na = rawNorm(a).split('');
        if (na.length === t.length) {
          na.forEach(function (ch, i) { if (ch !== t[i]) T2S[ch] = t[i]; });
        }
      });
    });
    Object.keys(ARTIST_META).forEach(function (name) {
      var t = rawNorm(name).split('');
      (ARTIST_META[name].alias || []).forEach(function (a) {
        var na = rawNorm(a).split('');
        if (na.length === t.length) {
          na.forEach(function (ch, i) { if (ch !== t[i]) T2S[ch] = t[i]; });
        }
      });
    });
  })();

  function norm(s) {
    var out = '';
    var arr = rawNorm(s);
    for (var i = 0; i < arr.length; i++) out += (T2S[arr[i]] || arr[i]);
    return out;
  }

  function isCorrect(input, song) {
    var n = norm(input);
    if (!n) return false;
    var accept = {};
    accept[norm(song.title)] = 1;
    (song.aliases || []).forEach(function (a) { accept[norm(a)] = 1; });
    if (accept[n]) return true;
    // 允许「歌手 + 歌名」「歌名 + 歌手」「歌名 - 歌手」
    var aliases = [song.artist].concat(metaOf(song.artist).alias || []);
    for (var i = 0; i < aliases.length; i++) {
      var na = norm(aliases[i]);
      if (!na || n.length <= na.length) continue;
      if (n.indexOf(na) === 0 && accept[n.slice(na.length)]) return true;
      if (n.lastIndexOf(na) === n.length - na.length && accept[n.slice(0, n.length - na.length)]) return true;
    }
    return false;
  }

  /* 兜底：曲库以外的歌名？其实不需要，只按曲库匹配。 */

  /* ---------------- DOM ---------------- */
  function $(id) { return document.getElementById(id); }
  var stage = $('stage');
  var screens = { home: $('screen-home'), game: $('screen-game'), result: $('screen-result') };

  var input = $('guess-input'), form = $('guess-form'), submitBtn = $('btn-submit');
  var verdict = $('verdict');
  var hintChips = Array.prototype.slice.call(document.querySelectorAll('.hint-chip'));

  /* ---------------- 状态 ---------------- */
  var state = {
    screen: 'home',
    queue: [], idx: 0, score: 0, combo: 0, maxCombo: 0, results: [], q: null
  };
  var activeResultFile = null;

  /* ---------------- 音频 ---------------- */
  var audio = new Audio();
  audio.preload = 'auto';

  function fmtTime(sec) {
    sec = Math.max(0, sec || 0);
    var m = Math.floor(sec / 60), s = Math.floor(sec % 60);
    return m + ':' + (s < 10 ? '0' + s : s);
  }

  function clipMax() {
    var q = state.q;
    if (!q) return BASE_CLIP;
    var d = audio.duration;
    if (isFinite(d) && d > 0) return Math.min(q.limit, d - 0.12);
    return q.limit;
  }

  function updateClipUI() {
    var q = state.q;
    if (!q) return;
    var max = clipMax();
    var cur = Math.min(audio.currentTime || 0, max);
    var ratio = max > 0 ? cur / max : 0;
    var fill = $('ring-fill');
    fill.style.strokeDashoffset = String(RING_C * (1 - Math.max(0, Math.min(1, ratio))));

    $('clip-cur').textContent = fmtTime(cur);
    $('clip-max').textContent = fmtTime(max);

    var playing = !audio.paused && !audio.ended;
    $('eq').classList.toggle('playing', playing && !q.solved);
    var orb = $('orb');
    orb.classList.remove('waiting', 'paused');
    var st = $('orb-state');
    if (q.solved) {
      st.textContent = '回放中';
    } else if (playing) {
      st.textContent = '正在播放';
    } else if (q.atLimit) {
      st.textContent = '点击重听';
      orb.classList.add('paused');
    } else if (audio.readyState < 3) {
      st.textContent = '正在载入';
      orb.classList.add('waiting');
    } else {
      st.textContent = '已暂停 · 点击继续';
      orb.classList.add('paused');
    }

    $('player-tip').textContent = q.solved
      ? '可以听完整段片段'
      : (q.atLimit ? '片段听完了，可以点「再听 8 秒」' : '戴上耳机，听得更清楚');

    // 进度条
    var ext = $('btn-extend');
    if (q.extended) {
      ext.disabled = true;
      ext.textContent = '已延长到 20 秒';
    }
  }

  audio.addEventListener('timeupdate', function () {
    var q = state.q;
    if (q && !q.solved) enforceLimit();
    updateClipUI();
    syncResultPlay();
  });
  audio.addEventListener('play', function () { updateClipUI(); syncResultPlay(); });
  audio.addEventListener('pause', function () { updateClipUI(); syncResultPlay(); });
  audio.addEventListener('ended', function () {
    if (state.screen === 'result') { activeResultFile = null; }
    updateClipUI();
    syncResultPlay();
  });
  audio.addEventListener('error', function () {
    if (state.screen === 'game' && state.q && !state.q.solved) {
      setMsg('音频加载失败，请检查 audio/ 目录是否完整', 'err');
    }
  });

  function enforceLimit() {
    var q = state.q;
    if (!q || q.solved) return;
    var max = clipMax();
    if (audio.currentTime >= max && !q.atLimit) {
      q.atLimit = true;
      try { audio.pause(); } catch (e) {}
    }
  }

  /* ---------------- 舞台缩放（16:9 等比贴合） ---------------- */
  function fitStage() {
    var w = window.innerWidth, h = window.innerHeight;
    var s = Math.min(w / 1280, h / 720);
    if (!isFinite(s) || s <= 0) s = 1;
    stage.style.transform = 'translate(-50%, -50%) scale(' + s + ')';
  }
  window.addEventListener('resize', fitStage);
  window.addEventListener('orientationchange', function () { setTimeout(fitStage, 120); });
  fitStage();

  /* ---------------- 首页 ---------------- */
  function updateHome() {
    $('pool-count').textContent = String(SONGS.length);
    var best = 0;
    try { best = parseInt(localStorage.getItem('ershu-best') || '0', 10) || 0; } catch (e) {}
    var chip = $('best-chip');
    if (best > 0) {
      chip.hidden = false;
      $('best-score').textContent = String(best);
    } else {
      chip.hidden = true;
    }
  }

  function showScreen(name) {
    state.screen = name;
    Object.keys(screens).forEach(function (k) {
      screens[k].classList.toggle('hidden', k !== name);
    });
  }

  /* ---------------- 开局 ---------------- */
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function buildQueue() {
    var q = shuffle(SONGS).slice(0, Math.min(TOTAL_Q, SONGS.length));
    // 尽量别让同一个歌手连着出现
    for (var i = 1; i < q.length; i++) {
      if (q[i].artist !== q[i - 1].artist) continue;
      for (var j = i + 1; j < q.length; j++) {
        if (q[j].artist !== q[i - 1].artist && q[j].artist !== q[i].artist) {
          var t = q[i]; q[i] = q[j]; q[j] = t;
          break;
        }
      }
    }
    return q;
  }

  function startRound() {
    audio.pause();
    try { audio.currentTime = 0; } catch (e) {}
    activeResultFile = null;

    state.queue = buildQueue();
    state.idx = 0;
    state.score = 0;
    state.combo = 0;
    state.maxCombo = 0;
    state.results = [];
    state.q = null;

    $('score-num').textContent = '0';
    $('combo-chip').hidden = true;
    $('q-total').textContent = String(state.queue.length);

    // 进度点
    var prog = $('progress');
    prog.innerHTML = '';
    for (var i = 0; i < state.queue.length; i++) {
      var d = document.createElement('span');
      d.className = 'pd';
      prog.appendChild(d);
    }

    showScreen('game');
    loadQuestion();
  }

  function renderProgress() {
    var dots = $('progress').children;
    for (var i = 0; i < dots.length; i++) {
      var c = 'pd';
      if (i < state.results.length) c += state.results[i].ok ? ' ok' : ' bad';
      else if (i === state.idx) c += ' now';
      dots[i].className = c;
    }
  }

  var preloadMap = {};
  function preloadNext() {
    for (var i = 1; i <= 2; i++) {
      var s = state.queue[state.idx + i];
      if (!s || preloadMap[s.file]) continue;
      var a = new Audio();
      a.preload = 'auto';
      a.src = s.file;
      preloadMap[s.file] = a;
    }
  }

  function resetChances() {
    var dots = $('chance-dots').children;
    for (var i = 0; i < dots.length; i++) dots[i].className = 'on';
  }

  function drawChances(left) {
    var dots = $('chance-dots').children;
    for (var i = 0; i < dots.length; i++) dots[i].className = i < left ? 'on' : 'lost';
  }

  function setMsg(text, kind) {
    var el = $('msg');
    el.textContent = text || '';
    el.className = 'msg' + (kind ? ' ' + kind : '');
  }

  function loadQuestion() {
    var song = state.queue[state.idx];
    if (!song) { finishRound(); return; }

    var q = {
      song: song, limit: BASE_CLIP, extended: false, atLimit: false,
      wrong: 0, hints: [false, false, false], hintCost: 0, extendCost: 0,
      startedAt: Date.now(), elapsed: 0, solved: false, lastWrong: '', tick: null, pts: 0
    };
    state.q = q;

    // 重置界面
    verdict.hidden = true;
    $('q-now').textContent = String(state.idx + 1);
    renderProgress();

    input.disabled = false; input.value = '';
    submitBtn.disabled = false;
    setMsg('', '');
    $('hint-lines').innerHTML = '';
    hintChips.forEach(function (c) { c.disabled = false; c.classList.remove('used'); });
    resetChances();

    var ext = $('btn-extend');
    ext.disabled = false;
    ext.innerHTML = '再听 8 秒 <em>−8</em>';

    $('timer-num').textContent = ROUND_SEC + 's';
    $('timer-fill').style.width = '100%';
    $('timer').classList.remove('low');
    $('ring-fill').style.strokeDashoffset = String(RING_C);
    $('clip-cur').textContent = '0:00';
    $('clip-max').textContent = fmtTime(BASE_CLIP);
    $('orb-state').textContent = '正在载入';
    $('orb').classList.add('waiting');
    $('eq').classList.remove('playing');

    // 播放
    audio.pause();
    audio.src = song.file;
    try { audio.currentTime = 0; } catch (e) {}
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function () { /* 自动播放被拦时，等玩家点圆盘 */ });
    }

    preloadNext();

    if (q.tick) clearInterval(q.tick);
    q.tick = setInterval(tick, 100);

    setTimeout(function () {
      if (state.screen === 'game') { try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); } }
    }, 30);
  }

  function tick() {
    var q = state.q;
    if (!q || q.solved) return;
    q.elapsed = (Date.now() - q.startedAt) / 1000;
    var remain = Math.max(0, ROUND_SEC - q.elapsed);
    $('timer-num').textContent = Math.ceil(remain) + 's';
    $('timer-fill').style.width = (remain / ROUND_SEC * 100).toFixed(1) + '%';
    $('timer').classList.toggle('low', remain <= 10);

    if (!audio.paused) enforceLimit();
    updateClipUI();

    if (remain <= 0) { reveal('timeout'); }
  }

  /* ---------------- 播放控制 ---------------- */
  $('orb').addEventListener('click', function () {
    var q = state.q;
    if (!q || q.solved) return;
    if (audio.paused) {
      if (q.atLimit) {
        try { audio.currentTime = 0; } catch (e) {}
        q.atLimit = false;
      }
      var p = audio.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      audio.pause();
    }
    updateClipUI();
  });

  $('btn-replay').addEventListener('click', function () {
    var q = state.q;
    if (!q || q.solved) return;
    try { audio.currentTime = 0; } catch (e) {}
    q.atLimit = false;
    var p = audio.play();
    if (p && p.catch) p.catch(function () {});
    updateClipUI();
  });

  $('btn-extend').addEventListener('click', function () {
    var q = state.q;
    if (!q || q.solved || q.extended) return;
    q.extended = true;
    q.extendCost = PENALTY.extend;
    q.limit = BASE_CLIP + EXTEND_SEC;
    q.atLimit = false;
    $('btn-extend').disabled = true;
    $('btn-extend').textContent = '已延长到 20 秒';
    addHintLine('已多听 8 秒 · 本题 −' + PENALTY.extend + ' 分', 'ext');
    var p = audio.play();
    if (p && p.catch) p.catch(function () {});
    updateClipUI();
  });

  /* ---------------- 提示 ---------------- */
  function addHintLine(text, kind) {
    var el = document.createElement('span');
    el.textContent = text;
    if (kind === 'ext') { el.style.background = '#FBF1E2'; el.style.color = '#9A6E3F'; }
    $('hint-lines').appendChild(el);
  }

  function useHint(level) {
    var q = state.q;
    if (!q || q.solved) return;
    if (q.hints[level - 1]) return;
    q.hints[level - 1] = true;
    var song = q.song;
    var cost = PENALTY['hint' + level];
    q.hintCost += cost;

    var chip = hintChips[level - 1];
    chip.disabled = true;
    chip.classList.add('used');
    chip.textContent = '已用 · 提示' + ['①', '②', '③'][level - 1];

    var text = '';
    if (level === 1) text = '歌手首字：' + song.artist.charAt(0);
    else if (level === 2) text = '歌手拼音首字母：' + (metaOf(song.artist).ini || '—');
    else text = '发行年份：' + song.year + ' 年';
    addHintLine(text + '（−' + cost + ' 分）');
  }

  hintChips.forEach(function (c) {
    c.addEventListener('click', function () { useHint(parseInt(c.dataset.level, 10)); });
  });

  /* ---------------- 作答 ---------------- */
  var composing = false;
  input.addEventListener('compositionstart', function () { composing = true; });
  input.addEventListener('compositionend', function () { composing = false; });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && (e.isComposing || composing || e.keyCode === 229)) {
      e.preventDefault();
    }
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (composing) return;
    handleGuess();
  });

  function shake() {
    form.classList.remove('shake');
    void form.offsetWidth;
    form.classList.add('shake');
  }

  function handleGuess() {
    var q = state.q;
    if (!q || q.solved) return;
    var raw = input.value.trim();
    if (!raw) { input.focus(); return; }

    if (isCorrect(raw, q.song)) {
      solve();
      return;
    }

    q.wrong += 1;
    q.lastWrong = raw;
    drawChances(Math.max(0, 3 - q.wrong));
    if (q.wrong >= 3) {
      audio.pause();
      reveal('used');
      return;
    }
    shake();
    setMsg('「' + raw + '」不是这首，再想想 · 本题 −' + PENALTY.wrong + ' 分（还剩 ' + (3 - q.wrong) + ' 次机会）', 'err');
    input.value = '';
    input.focus();
  }

  /* ---------------- 判定 ---------------- */
  function stopQuestion() {
    var q = state.q;
    if (!q) return;
    q.solved = true;
    q.elapsed = (Date.now() - q.startedAt) / 1000;
    if (q.tick) { clearInterval(q.tick); q.tick = null; }
    input.disabled = true;
    submitBtn.disabled = true;
    hintChips.forEach(function (c) { c.disabled = true; });
  }

  function playOut() {
    var q = state.q;
    if (!q) return;
    q.atLimit = false;
    // 公布答案后不再截断，整段 30 秒都可以听
    if (isFinite(audio.duration) && audio.duration > 0) q.limit = audio.duration;
    if (audio.paused || audio.currentTime >= clipMax() - 0.05) {
      try { audio.currentTime = 0; } catch (e) {}
      var p = audio.play();
      if (p && p.catch) p.catch(function () {});
    }
    updateClipUI();
  }

  function solve() {
    var q = state.q;
    if (!q || q.solved) return;
    stopQuestion();

    state.combo += 1;
    if (state.combo > state.maxCombo) state.maxCombo = state.combo;
    var combo = state.combo;
    var bonus = combo >= 2 ? Math.min(32, 8 * (combo - 1)) : 0;
    var timePen = Math.min(60, Math.floor(q.elapsed) * 1.5);
    var base = Math.max(20, Math.round(100 - timePen - q.hintCost - q.extendCost - q.wrong * PENALTY.wrong));
    var pts = base + bonus;
    q.pts = pts;
    state.score += pts;

    state.results.push({
      song: q.song, ok: true, pts: pts, elapsed: q.elapsed, input: '',
      hints: q.hints.slice(), extended: q.extended, wrong: q.wrong
    });

    $('score-num').textContent = String(state.score);
    var chip = $('combo-chip');
    if (combo >= 2) { chip.hidden = false; $('combo-num').textContent = '×' + combo; }
    else { chip.hidden = true; }

    var parts = ['用时 ' + q.elapsed.toFixed(1) + ' 秒'];
    if (timePen > 0) parts.push('时间 −' + timePen);
    if (q.hintCost > 0) parts.push('提示 −' + q.hintCost);
    if (q.extendCost > 0) parts.push('延听 −' + q.extendCost);
    if (q.wrong > 0) parts.push('答错 −' + (q.wrong * PENALTY.wrong));
    if (bonus > 0) parts.push('连击 +' + bonus);

    playOut();
    showVerdict(true, {
      kicker: combo >= 3 ? '连对 ×' + combo + ' · 状态火热' : '答对了',
      pts: '+' + pts + ' 分',
      detail: parts.join(' · ')
    });
  }

  function reveal(reason) {
    var q = state.q;
    if (!q || q.solved) return;
    stopQuestion();

    state.combo = 0;
    $('combo-chip').hidden = true;
    state.results.push({
      song: q.song, ok: false, pts: 0, elapsed: Math.min(q.elapsed, ROUND_SEC), input: q.lastWrong,
      hints: q.hints.slice(), extended: q.extended, wrong: q.wrong, reason: reason
    });

    playOut();
    showVerdict(false, {
      kicker: reason === 'timeout' ? '时间到 · 答案是' : '机会用完了 · 答案是',
      pts: '本题 0 分',
      detail: q.lastWrong
        ? '你最后填的是「' + q.lastWrong + '」'
        : '没关系，下一首也许就熟了'
    });
    renderProgressForCurrent();
  }

  function renderProgressForCurrent() {
    // 当前题已经进入 results，进度点按错题标记
    var dots = $('progress').children;
    for (var i = 0; i < dots.length; i++) {
      if (i < state.results.length) dots[i].className = 'pd ' + (state.results[i].ok ? 'ok' : 'bad');
    }
  }

  var ICON_CHECK_BIG = '<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.4l5.2 5.2L20 6.6"/></svg>';
  var ICON_CROSS_BIG = '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function showVerdict(good, o) {
    var q = state.q;
    verdict.className = 'verdict ' + (good ? 'good' : 'bad');
    $('verdict-icon').innerHTML = good ? ICON_CHECK_BIG : ICON_CROSS_BIG;
    $('verdict-kicker').textContent = o.kicker;
    $('verdict-title').textContent = '《' + q.song.title + '》';
    $('verdict-sub').textContent = q.song.artist + ' · ' + q.song.year + ' 年';
    $('verdict-pts').textContent = o.pts;
    $('verdict-detail').textContent = o.detail;
    $('btn-next').firstChild.textContent = (state.idx >= state.queue.length - 1) ? '看看战报 ' : '下一题 ';

    verdict.hidden = false;
    // 触发入场动画
    verdict.style.animation = 'none';
    void verdict.offsetWidth;
    verdict.style.animation = '';
    setTimeout(function () {
      if (!verdict.hidden) { try { $('btn-next').focus({ preventScroll: true }); } catch (e) { $('btn-next').focus(); } }
    }, 50);
  }

  $('btn-next').addEventListener('click', function () {
    if (!state.q || !state.q.solved) return;
    verdict.hidden = true;
    state.idx += 1;
    if (state.idx >= state.queue.length) finishRound();
    else loadQuestion();
  });

  /* ---------------- 结算 ---------------- */
  function rankOf(score) {
    if (score >= 1350) return { name: '神之耳', note: '离谱，这曲库怕不是你写的。' };
    if (score >= 1000) return { name: '金耳朵', note: '前奏一响，你就知道是谁。' };
    if (score >= 700) return { name: '资深听众', note: '大部分歌都逃不过你的耳朵。' };
    if (score >= 420) return { name: '合格听众', note: '熟悉的歌不少，还能再多听点。' };
    return { name: '音乐萌新', note: '没关系，多玩几局就熟了。' };
  }

  function countUp(el, to, ms) {
    var t0 = performance.now();
    function step(t) {
      var p = Math.min(1, (t - t0) / (ms || 700));
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = String(Math.round(to * e));
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  var ICON_CHECK_SM = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.4l5.2 5.2L20 6.6"/></svg>';
  var ICON_CROSS_SM = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICON_PLAY = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var ICON_STOP = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';

  function finishRound() {
    audio.pause();
    audio.onended = null;
    activeResultFile = null;

    var total = state.results.length;
    var correct = state.results.filter(function (r) { return r.ok; }).length;
    var score = state.score;

    var best = 0;
    try { best = parseInt(localStorage.getItem('ershu-best') || '0', 10) || 0; } catch (e) {}
    if (score > best) {
      try { localStorage.setItem('ershu-best', String(score)); } catch (e) {}
    }

    var rank = rankOf(score);
    $('result-score-top').textContent = String(score);
    countUp($('result-score'), score, 800);
    $('rank-pill').textContent = rank.name;
    $('rank-note').textContent = rank.note + (score > best ? (best > 0 ? ' 新纪录！' : ' 已记录个人最佳。') : '');
    $('stat-correct').textContent = correct + ' / ' + total;
    $('stat-rate').textContent = total ? Math.round(correct / total * 100) + '%' : '0%';
    $('stat-combo').textContent = '×' + state.maxCombo;
    var timeSum = state.results.reduce(function (a, r) { return a + r.elapsed; }, 0);
    $('stat-time').textContent = (total ? timeSum / total : 0).toFixed(1) + 's';

    // 逐题列表
    var list = $('result-list');
    list.innerHTML = '';
    state.results.forEach(function (r, i) {
      var row = document.createElement('div');
      row.className = 'rrow' + (r.ok ? '' : ' bad-row');

      var idx = document.createElement('span');
      idx.className = 'r-idx';
      idx.textContent = (i + 1 < 10 ? '0' : '') + (i + 1);

      var ic = document.createElement('span');
      ic.className = 'r-ic ' + (r.ok ? 'ok' : 'bad');
      ic.innerHTML = r.ok ? ICON_CHECK_SM : ICON_CROSS_SM;

      var main = document.createElement('div');
      main.className = 'r-main';
      var title = document.createElement('div');
      title.className = 'r-title';
      title.textContent = r.song.title;
      var sub = document.createElement('div');
      sub.className = 'r-sub';
      var subText = r.song.artist + ' · ' + r.song.year + ' 年';
      if (r.ok) subText += ' · 用时 ' + r.elapsed.toFixed(1) + 's';
      else if (r.input) subText += ' · 你填了「' + r.input + '」';
      else if (r.reason === 'timeout') subText += ' · 超时未答';
      sub.textContent = subText;
      main.appendChild(title);
      main.appendChild(sub);

      var sc = document.createElement('div');
      sc.className = 'r-score' + (r.ok ? '' : ' zero');
      sc.textContent = r.ok ? '+' + r.pts : '0';

      var play = document.createElement('button');
      play.type = 'button';
      play.className = 'r-play';
      play.dataset.file = r.song.file;
      play.setAttribute('aria-label', '回听 ' + r.song.title);
      play.innerHTML = ICON_PLAY;
      play.addEventListener('click', function () { toggleResultPlay(r.song); });

      row.appendChild(idx);
      row.appendChild(ic);
      row.appendChild(main);
      row.appendChild(sc);
      row.appendChild(play);
      list.appendChild(row);
    });

    showScreen('result');
    // 重置滚动位置
    list.scrollTop = 0;
  }

  function syncResultPlay() {
    if (state.screen !== 'result') return;
    var rows = document.querySelectorAll('.r-play');
    var playing = !audio.paused && !audio.ended;
    for (var i = 0; i < rows.length; i++) {
      var b = rows[i];
      var on = playing && b.dataset.file === activeResultFile;
      if (b.classList.contains('playing') !== on) {
        b.classList.toggle('playing', on);
        b.innerHTML = on ? ICON_STOP : ICON_PLAY;
      }
    }
  }

  function toggleResultPlay(song) {
    if (state.screen !== 'result') return;
    if (activeResultFile === song.file && !audio.paused) {
      audio.pause();
      activeResultFile = null;
      syncResultPlay();
      return;
    }
    activeResultFile = song.file;
    audio.src = song.file;
    try { audio.currentTime = 0; } catch (e) {}
    var p = audio.play();
    if (p && p.catch) p.catch(function () {});
    syncResultPlay();
  }

  $('btn-again').addEventListener('click', function () {
    audio.pause();
    startRound();
  });
  $('btn-home').addEventListener('click', function () {
    audio.pause();
    state.q = null;
    showScreen('home');
    updateHome();
  });

  $('btn-start').addEventListener('click', function () {
    if (!SONGS.length) {
      alert('曲库是空的：请检查 songs.js 是否加载成功。');
      return;
    }
    startRound();
  });

  /* ---------------- 启动 ---------------- */
  window.__ershu = state; // 调试/自动化测试用
  window.__ershu_audio = audio;
  updateHome();
  showScreen('home');
  fitStage();
})();
