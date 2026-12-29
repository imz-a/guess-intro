/* ============================================================
   耳熟 · 听前奏猜歌  —  游戏逻辑（听片段 · 自己猜 · 点按钮看答案）
   ============================================================ */
(function () {
  'use strict';

  var SONGS = (window.SONGS || []).slice();
  var TOTAL_Q = 15;
  var BASE_CLIP = 12;
  var EXTEND_SEC = 8;
  var RING_C = 2 * Math.PI * 112; // 与 CSS 中 stroke-dasharray 保持一致

  /* ---------------- DOM ---------------- */
  function $(id) { return document.getElementById(id); }
  var stage = $('stage');
  var screens = { home: $('screen-home'), game: $('screen-game'), result: $('screen-result') };
  var mystery = $('mystery'), answer = $('answer');
  var btnReveal = $('btn-reveal'), btnNext = $('btn-next');

  /* ---------------- 状态 ---------------- */
  var state = {
    screen: 'home',
    queue: [], idx: 0, results: [], q: null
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
    $('ring-fill').style.strokeDashoffset = String(RING_C * (1 - Math.max(0, Math.min(1, ratio))));

    $('clip-cur').textContent = fmtTime(cur);
    $('clip-max').textContent = fmtTime(max);

    var playing = !audio.paused && !audio.ended;
    $('eq').classList.toggle('playing', playing);
    var orb = $('orb');
    orb.classList.remove('waiting', 'paused');
    var st = $('orb-state');
    if (playing) {
      st.textContent = q.revealed ? '回放中' : '正在播放';
    } else if (q.atLimit && !q.revealed) {
      st.textContent = '点击重听';
      orb.classList.add('paused');
    } else if (audio.readyState < 3) {
      st.textContent = '正在载入';
      orb.classList.add('waiting');
    } else if (audio.ended) {
      st.textContent = '点击重听';
      orb.classList.add('paused');
    } else {
      st.textContent = '已暂停 · 点击继续';
      orb.classList.add('paused');
    }

    $('player-tip').textContent = q.revealed
      ? '答案已揭晓 · 可以听完整段'
      : (q.atLimit ? '片段听完了，可以点「再听 8 秒」或看答案' : '戴上耳机，听得更清楚');
  }

  function enforceLimit() {
    var q = state.q;
    if (!q || q.revealed) return;
    var max = clipMax();
    if (audio.currentTime >= max) {
      try { audio.pause(); } catch (e) {}
      if (!q.atLimit) {
        q.atLimit = true;
        updateClipUI();
      }
    }
  }

  /* 播放时用 rAF 平滑刷新进度环与 12 秒截断 */
  var rafId = 0;
  function startLoop() {
    if (rafId) return;
    function step() {
      rafId = 0;
      if (state.screen !== 'game' || !state.q || audio.paused) return;
      enforceLimit();
      updateClipUI();
      if (!audio.paused && !audio.ended) rafId = requestAnimationFrame(step);
    }
    rafId = requestAnimationFrame(step);
  }

  audio.addEventListener('timeupdate', function () {
    if (state.screen === 'game') { enforceLimit(); updateClipUI(); }
    syncResultPlay();
  });
  audio.addEventListener('play', function () {
    startLoop();
    if (state.screen === 'game') updateClipUI();
    syncResultPlay();
  });
  audio.addEventListener('pause', function () {
    if (state.screen === 'game') updateClipUI();
    syncResultPlay();
  });
  audio.addEventListener('ended', function () {
    if (state.screen === 'result') activeResultFile = null;
    if (state.screen === 'game') updateClipUI();
    syncResultPlay();
  });
  audio.addEventListener('error', function () {
    if (state.screen === 'game' && state.q) {
      $('player-tip').textContent = '音频加载失败，请检查 audio/ 目录是否完整';
    }
  });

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
    state.results = [];
    state.q = null;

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
      if (i < state.results.length) c += ' done';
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

  function loadQuestion() {
    var song = state.queue[state.idx];
    if (!song) { finishRound(); return; }

    var q = {
      song: song, limit: BASE_CLIP, extended: false, atLimit: false,
      revealed: false, startedAt: Date.now()
    };
    state.q = q;

    // 重置界面
    $('q-now').textContent = String(state.idx + 1);
    renderProgress();

    answer.hidden = true;
    answer.style.animation = '';
    mystery.hidden = false;
    btnReveal.hidden = false;
    btnNext.hidden = true;

    var ext = $('btn-extend');
    ext.disabled = false;
    ext.textContent = '再听 8 秒';

    $('ring-fill').style.strokeDashoffset = String(RING_C);
    $('clip-cur').textContent = '0:00';
    $('clip-max').textContent = fmtTime(BASE_CLIP);
    $('orb-state').textContent = '正在载入';
    $('orb').classList.add('waiting');
    $('eq').classList.remove('playing');
    $('player-tip').textContent = '戴上耳机，听得更清楚';

    // 播放
    audio.pause();
    audio.src = song.file;
    try { audio.currentTime = 0; } catch (e) {}
    var p = audio.play();
    if (p && p.catch) {
      p.catch(function () { /* 自动播放被拦时，等玩家点圆盘 */ });
    }

    preloadNext();
  }

  /* ---------------- 播放控制 ---------------- */
  function togglePlay() {
    var q = state.q;
    if (!q || state.screen !== 'game') return;
    if (audio.paused) {
      if ((q.atLimit && !q.revealed) || audio.ended) {
        try { audio.currentTime = 0; } catch (e) {}
        q.atLimit = false;
      }
      var p = audio.play();
      if (p && p.catch) p.catch(function () {});
    } else {
      audio.pause();
    }
    updateClipUI();
  }

  $('orb').addEventListener('click', function () { togglePlay(); });

  $('btn-replay').addEventListener('click', function () {
    var q = state.q;
    if (!q || state.screen !== 'game') return;
    try { audio.currentTime = 0; } catch (e) {}
    q.atLimit = false;
    var p = audio.play();
    if (p && p.catch) p.catch(function () {});
    updateClipUI();
  });

  $('btn-extend').addEventListener('click', function () {
    var q = state.q;
    if (!q || q.revealed || q.extended) return;
    q.extended = true;
    q.limit = BASE_CLIP + EXTEND_SEC;
    q.atLimit = false;
    $('btn-extend').disabled = true;
    $('btn-extend').textContent = '已延长到 20 秒';
    var p = audio.play();
    if (p && p.catch) p.catch(function () {});
    updateClipUI();
  });

  /* ---------------- 显示答案 / 下一题 ---------------- */
  function revealAnswer() {
    var q = state.q;
    if (!q || q.revealed) return;
    q.revealed = true;

    mystery.hidden = true;
    $('answer-title').textContent = '《' + q.song.title + '》';
    $('answer-sub').textContent = q.song.artist + ' · ' + q.song.year + ' 年';
    answer.hidden = false;
    // 重新触发入场动画
    answer.style.animation = 'none';
    void answer.offsetWidth;
    answer.style.animation = '';

    btnReveal.hidden = true;
    btnNext.hidden = false;
    $('btn-next-label').textContent = (state.idx >= state.queue.length - 1) ? '查看歌单' : '下一题';

    $('btn-extend').disabled = true;

    state.results.push({ song: q.song });

    // 揭晓后不再截断，整段 30 秒都能听
    q.atLimit = false;
    var d = audio.duration;
    q.limit = (isFinite(d) && d > 0) ? d : 60;
    if (audio.paused || audio.currentTime >= clipMax() - 0.05) {
      try { audio.currentTime = 0; } catch (e) {}
      var p = audio.play();
      if (p && p.catch) p.catch(function () {});
    }
    updateClipUI();
  }

  function nextQuestion() {
    var q = state.q;
    if (!q || !q.revealed) return;
    audio.pause();
    state.idx += 1;
    if (state.idx >= state.queue.length) finishRound();
    else loadQuestion();
  }

  btnReveal.addEventListener('click', function () { revealAnswer(); });
  btnNext.addEventListener('click', function () { nextQuestion(); });

  /* ---------------- 键盘快捷键 ---------------- */
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var k = e.key;
    if (state.screen === 'home') {
      if (k === 'Enter' && !e.repeat) {
        e.preventDefault();
        $('btn-start').click();
      }
      return;
    }
    if (state.screen !== 'game') return;

    if (k === ' ' || k === 'Spacebar' || e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) togglePlay();
    } else if (k === 'Enter') {
      e.preventDefault();
      if (e.repeat) return;
      if (state.q && state.q.revealed) nextQuestion();
      else revealAnswer();
    }
  });

  /* ---------------- 结算（本局歌单） ---------------- */
  var ICON_NOTE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M20 3.2v11.4a3.6 3.6 0 1 1-2-3.2V7.1l-8 1.8v8.1a3.6 3.6 0 1 1-2-3.2V5.3l12-2.1z"/></svg>';
  var ICON_PLAY = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var ICON_STOP = '<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';

  function finishRound() {
    audio.pause();
    activeResultFile = null;

    var songs = state.results.map(function (r) { return r.song; });
    var total = songs.length;
    var artists = {};
    var years = [];
    songs.forEach(function (s) {
      artists[s.artist] = 1;
      var y = parseInt(s.year, 10);
      if (y) years.push(y);
    });
    var early = years.length ? Math.min.apply(null, years) : 0;
    var late = years.length ? Math.max.apply(null, years) : 0;

    $('result-count-top').textContent = String(total);
    $('result-count').textContent = String(total);
    $('result-note').textContent = '随机抽中的 ' + total + ' 首歌，就是本局的全部题目。';
    $('stat-artists').textContent = Object.keys(artists).length + ' 位';
    $('stat-early').textContent = early ? early + ' 年' : '—';
    $('stat-late').textContent = late ? late + ' 年' : '—';
    $('stat-pool').textContent = SONGS.length + ' 首';

    // 逐题列表
    var list = $('result-list');
    list.innerHTML = '';
    songs.forEach(function (song, i) {
      var row = document.createElement('div');
      row.className = 'rrow';

      var idx = document.createElement('span');
      idx.className = 'r-idx';
      idx.textContent = (i + 1 < 10 ? '0' : '') + (i + 1);

      var ic = document.createElement('span');
      ic.className = 'r-ic';
      ic.innerHTML = ICON_NOTE;

      var main = document.createElement('div');
      main.className = 'r-main';
      var title = document.createElement('div');
      title.className = 'r-title';
      title.textContent = song.title;
      var sub = document.createElement('div');
      sub.className = 'r-sub';
      sub.textContent = song.artist + ' · ' + song.year + ' 年';
      main.appendChild(title);
      main.appendChild(sub);

      var play = document.createElement('button');
      play.type = 'button';
      play.className = 'r-play';
      play.dataset.file = song.file;
      play.setAttribute('aria-label', '回听 ' + song.title);
      play.innerHTML = ICON_PLAY;
      play.addEventListener('click', function () { toggleResultPlay(song); });

      row.appendChild(idx);
      row.appendChild(ic);
      row.appendChild(main);
      row.appendChild(play);
      list.appendChild(row);
    });

    showScreen('result');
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
