/* 葡萄钟 · 2027 — dependency-free mobile New Year ritual */
(function () {
  'use strict';

  var TARGET = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();
  var COUNT = 12;
  var BELL_INTERVAL = 3000;
  var RITUAL_MS = COUNT * BELL_INTERVAL;
  var END_TIME = TARGET + RITUAL_MS;
  var LAST_MISS_DELAY = 700;
  var ALL_EAT_SETTLE_MS = 700;
  var MAX_WISH_LENGTH = 24;
  var STORAGE_KEY = 'putao-clock-wishes-2027-v1';
  var MONTHS = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
  var DEFAULT_WISHES = ['平安喜乐', '幸福安康', '钱包鼓鼓', '快乐满满', '事业顺利', '宏图大展', '学业进步', '心情舒畅', '身体健康', '家庭和睦', '好运连连', '笑口常开'];

  function $(id) { return document.getElementById(id); }
  function pad2(value) { return value < 10 ? '0' + value : String(value); }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

  var app = $('app');
  var shell = $('shell');
  var fxCanvas = $('fx');
  var countdownEl = $('countdown');
  var hoursEl = $('hours');
  var minutesEl = $('minutes');
  var secondsEl = $('seconds');
  var bellStage = $('bellStage');
  var ritualKicker = $('ritualKicker');
  var ritualWish = $('ritualWish');
  var ritualPips = $('ritualPips');
  var grapeGrid = $('grapeGrid');
  var soundBtn = $('soundBtn');
  var soundLabel = $('soundLabel');
  var modeOptions = Array.prototype.slice.call(document.querySelectorAll('[data-mode-option]'));
  var wishBtn = $('wishBtn');
  var wishCount = $('wishCount');
  var testBtn = $('testBtn');
  var ritualHint = $('ritualHint');
  var allEatBtn = $('allEatBtn');
  var returnFromTestBtn = $('returnFromTestBtn');
  var recapGrid = $('recapGrid');
  var recapBellNote = $('recapBellNote');
  var replayBtn = $('replayBtn');
  var editFromComplete = $('editFromComplete');
  var afterModeBtn = $('afterModeBtn');
  var returnAfterTest = $('returnAfterTest');

  var drawer = $('wishDrawer');
  var backdrop = $('drawerBackdrop');
  var drawerClose = $('drawerClose');
  var wishList = $('wishList');
  var saveWishesBtn = $('saveWishesBtn');
  var saveState = $('saveState');
  var saveStateText = $('saveStateText');
  var wishFilled = $('wishFilled');
  var toast = $('toast');

  var state = 'countdown';
  var selectedMode = 'manual';
  var ritual = null;
  var bellContinuation = null;
  var lastRitual = null;
  var eatenCount = 0;
  var realCompleted = false;
  var ritualTimers = new Set();
  var toastTimer = null;

  /* --------------------------------------------------------------- wishes */

  var wishes = new Array(COUNT).fill('');
  var wishInputs = [];
  var storageOK = true;
  var hadSavedWishes = false;
  var drawerReturnFocus = null;
  var drawerFocusTimer = null;

  function readWishes() {
    var raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      storageOK = false;
      return;
    }
    if (!raw) return;
    try {
      var parsed = JSON.parse(raw);
      var data = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.wishes) ? parsed.wishes : null);
      if (!data) return;
      for (var i = 0; i < COUNT; i += 1) {
        wishes[i] = typeof data[i] === 'string' ? data[i].slice(0, MAX_WISH_LENGTH) : '';
      }
      hadSavedWishes = true;
    } catch (error) {
      /* Ignore an unreadable old value; a fresh save will replace it. */
    }
  }

  function persistWishes() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(wishes));
      storageOK = true;
      hadSavedWishes = true;
      return true;
    } catch (error) {
      storageOK = false;
      return false;
    }
  }

  function filledWishCount() {
    var count = 0;
    for (var i = 0; i < COUNT; i += 1) {
      if (wishes[i].trim().length > 0) count += 1;
    }
    return count;
  }

  function wishAt(index) {
    /* Empty months borrow a blessing for display only; the stored wishbook stays untouched. */
    return wishes[index].trim() || DEFAULT_WISHES[index];
  }

  function setSaveStatus(kind) {
    var filled = filledWishCount();
    var text = '填写后将自动保存在本机';
    if (kind === 'saved') text = '已自动保存在本机';
    if (kind === 'error' || !storageOK) text = '浏览器未允许本地保存，关闭页面后可能丢失';
    saveStateText.textContent = text;
    saveState.classList.toggle('is-error', kind === 'error' || !storageOK);
    wishFilled.textContent = '已写下 ' + filled + ' / ' + COUNT + ' 个心愿';
  }

  function updateWishCounters() {
    var filled = filledWishCount();
    wishCount.textContent = filled + ' / ' + COUNT;
    wishFilled.textContent = '已写下 ' + filled + ' / ' + COUNT + ' 个心愿';
    wishBtn.setAttribute('aria-label', filled > 0 ? '修改新年愿望，已写下 ' + filled + ' 个' : '写下我的新年愿望');
  }

  function onWishInput(index, event) {
    var value = event.target.value.slice(0, MAX_WISH_LENGTH);
    if (value !== event.target.value) event.target.value = value;
    wishes[index] = value;
    var saved = persistWishes();
    updateWishCounters();
    setSaveStatus(saved ? 'saved' : 'error');
    if (state === 'complete') renderRecap();
  }

  function buildWishFields() {
    var fragment = document.createDocumentFragment();
    MONTHS.forEach(function (month, index) {
      var label = document.createElement('label');
      label.className = 'wish-field';
      label.htmlFor = 'wish-input-' + index;

      var badge = document.createElement('span');
      badge.className = 'wish-field__month';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = month;

      var input = document.createElement('input');
      input.className = 'wish-input';
      input.id = 'wish-input-' + index;
      input.type = 'text';
      input.value = wishes[index];
      input.maxLength = MAX_WISH_LENGTH;
      input.placeholder = '愿' + month + '…';
      input.autocomplete = 'off';
      input.autocapitalize = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-label', month + '的愿望，最多 ' + MAX_WISH_LENGTH + ' 个字');
      input.setAttribute('enterkeyhint', index === COUNT - 1 ? 'done' : 'next');
      input.addEventListener('input', function (event) { onWishInput(index, event); });
      input.addEventListener('keydown', function (event) {
        if (event.key !== 'Enter' || event.isComposing) return;
        event.preventDefault();
        if (index < COUNT - 1) {
          wishInputs[index + 1].focus();
          wishInputs[index + 1].select();
        } else {
          saveAndCloseDrawer();
        }
      });

      label.appendChild(badge);
      label.appendChild(input);
      fragment.appendChild(label);
      wishInputs.push(input);
    });
    wishList.appendChild(fragment);
  }

  function showToast(message, duration) {
    if (!message) return;
    window.clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add('is-visible');
    toastTimer = window.setTimeout(function () { toast.classList.remove('is-visible'); }, duration || 2300);
  }

  function openDrawer(trigger) {
    if (drawer.classList.contains('is-open')) return;
    drawerReturnFocus = trigger || document.activeElement;
    setSaveStatus(hadSavedWishes && storageOK ? 'saved' : 'idle');
    drawer.classList.add('is-open');
    backdrop.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    backdrop.setAttribute('aria-hidden', 'false');
    if ('inert' in shell) shell.inert = true;
    document.body.classList.add('is-locked');
    drawerClose.focus({ preventScroll: true });
    window.clearTimeout(drawerFocusTimer);
    drawerFocusTimer = window.setTimeout(function () {
      if (!drawer.classList.contains('is-open')) return;
      var target = wishInputs.find(function (input) { return !input.value.trim(); }) || wishInputs[0];
      if (!target) return;
      target.focus({ preventScroll: true });
      var top = target.offsetTop - (wishList.clientHeight - target.offsetHeight) / 2;
      wishList.scrollTop = Math.max(0, top);
    }, 380);
  }

  function closeDrawer(restoreFocus) {
    if (!drawer.classList.contains('is-open')) return;
    window.clearTimeout(drawerFocusTimer);
    drawer.classList.remove('is-open');
    backdrop.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    backdrop.setAttribute('aria-hidden', 'true');
    if ('inert' in shell) shell.inert = false;
    document.body.classList.remove('is-locked');
    if (restoreFocus && drawerReturnFocus && typeof drawerReturnFocus.focus === 'function') {
      drawerReturnFocus.focus({ preventScroll: true });
    }
    drawerReturnFocus = null;
  }

  function saveAndCloseDrawer() {
    var saved = persistWishes();
    updateWishCounters();
    setSaveStatus(saved ? 'saved' : 'error');
    closeDrawer(true);
    var filled = filledWishCount();
    if (!saved) {
      showToast('浏览器未允许本地保存，请保持页面打开', 3000);
    } else if (filled === COUNT) {
      showToast('十二个心愿，都已收好');
    } else if (filled === 0) {
      showToast('心愿册已保存，随时可以来写');
    } else {
      showToast('已收好 ' + filled + ' 个心愿');
    }
  }

  function trapDrawerFocus(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDrawer(true);
      return;
    }
    if (event.key !== 'Tab') return;
    var focusable = [drawerClose].concat(wishInputs, [saveWishesBtn]).filter(function (el) {
      return !el.disabled && el.offsetParent !== null;
    });
    if (!focusable.length) return;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ---------------------------------------------------------------- audio */

  var BELL_AUDIO_SRC = 'bell.wav';
  var bellVoice = null;
  var audioEnabled = false;
  var previewTimer = null;
  var audioAttempt = 0;
  var bellPlaybackId = 0;

  function isAudioRunning() {
    return audioEnabled;
  }

  function updateSoundUI() {
    var on = isAudioRunning();
    soundBtn.classList.toggle('is-on', on);
    soundLabel.textContent = on ? '点击试听钟声' : '开启声音 · 试听钟声';
    soundBtn.setAttribute('aria-label', on ? '点击试听钟声' : '开启声音并试听钟声');
  }

  function ensureAudioGraph() {
    if (bellVoice) return true;
    try {
      bellVoice = new window.Audio(BELL_AUDIO_SRC);
      bellVoice.preload = 'auto';
      bellVoice.load();
      return true;
    } catch (error) {
      bellVoice = null;
      return false;
    }
  }

  function stopAllBellVoices() {
    if (!bellVoice) return;
    try { bellVoice.pause(); } catch (error) { /* not playing */ }
    try { bellVoice.currentTime = 0; } catch (error) { /* not seekable yet */ }
  }

  function strikeBell(velocity) {
    if (!ensureAudioGraph()) return Promise.reject(new Error('Audio unavailable'));
    var voice = bellVoice;
    bellPlaybackId += 1;
    try { voice.pause(); } catch (error) { /* not playing */ }
    try { voice.currentTime = 0; } catch (error) { /* not seekable yet */ }
    try { voice.muted = false; } catch (error) { /* always audible */ }
    try { voice.volume = Math.max(0.01, Math.min(1, velocity || 1)); } catch (error) { /* fixed device volume */ }
    try {
      var playback = voice.play();
      return playback && typeof playback.then === 'function' ? playback : Promise.resolve();
    } catch (error) {
      return Promise.reject(error);
    }
  }

  function playBellSound(velocity) {
    if (!audioEnabled) return;
    strikeBell(velocity || 1).catch(function () {
      audioEnabled = false;
      window.clearTimeout(previewTimer);
      soundBtn.classList.remove('is-testing');
      updateSoundUI();
      showToast('声音尚未开启，请检查静音模式或音量', 2600);
    });
  }

  function playPreviewBell() {
    window.clearTimeout(previewTimer);
    stopAllBellVoices();
    soundBtn.classList.add('is-testing');
    previewTimer = window.setTimeout(function () {
      soundBtn.classList.remove('is-testing');
    }, 3000);
    return strikeBell(0.92);
  }

  function enableAudioFromGesture() {
    var attempt = ++audioAttempt;
    if (!ensureAudioGraph()) {
      audioEnabled = false;
      updateSoundUI();
      showToast('当前浏览器未能开启声音，请检查音量或系统设置', 3000);
      return;
    }
    var playback;
    try {
      playback = playPreviewBell();
    } catch (error) {
      playback = Promise.reject(error);
    }
    Promise.resolve(playback).then(function () {
      if (attempt !== audioAttempt) return;
      audioEnabled = true;
      updateSoundUI();
    }).catch(function () {
      if (attempt !== audioAttempt) return;
      audioEnabled = false;
      window.clearTimeout(previewTimer);
      soundBtn.classList.remove('is-testing');
      updateSoundUI();
      showToast('声音尚未开启，请检查静音模式或音量', 2600);
    });
  }

  function enableAudioForRitual() {
    var attempt = ++audioAttempt;
    window.clearTimeout(previewTimer);
    soundBtn.classList.remove('is-testing');
    if (!ensureAudioGraph()) {
      audioEnabled = false;
      updateSoundUI();
      showToast('当前浏览器未能开启声音，请检查音量或系统设置', 3000);
      return false;
    }
    if (audioEnabled) {
      updateSoundUI();
      return true;
    }

    /* Prime the same audio element silently inside the click so mobile browsers allow the deferred bell. */
    var voice = bellVoice;
    var playbackId = ++bellPlaybackId;
    try { voice.pause(); } catch (error) { /* not playing */ }
    try { voice.currentTime = 0; } catch (error) { /* not seekable yet */ }
    try { voice.volume = 0.0001; } catch (error) { /* fixed device volume */ }
    var playback;
    try {
      playback = voice.play();
    } catch (error) {
      playback = Promise.reject(error);
    }
    Promise.resolve(playback).then(function () {
      if (attempt !== audioAttempt || playbackId !== bellPlaybackId) return;
      try { voice.pause(); } catch (error) { /* already paused */ }
      try { voice.currentTime = 0; } catch (error) { /* not seekable yet */ }
      try { voice.volume = 1; } catch (error) { /* fixed device volume */ }
      audioEnabled = true;
      updateSoundUI();
    }).catch(function () {
      if (attempt !== audioAttempt) return;
      try { voice.pause(); } catch (error) { /* already paused */ }
      try { voice.currentTime = 0; } catch (error) { /* not seekable yet */ }
      try { voice.volume = 1; } catch (error) { /* fixed device volume */ }
      audioEnabled = false;
      updateSoundUI();
      showToast('声音尚未开启，请检查静音模式或音量', 2600);
    });
    return true;
  }

  /* ------------------------------------------------------------ wake lock */

  var wakeLock = null;
  var wakeState = 'requesting';
  var wakeRequestPending = false;

  function renderWakeState() {
    /* The wake lock still runs; its status badge is intentionally not shown. */
  }

  function requestWakeLock() {
    if (state === 'complete' && !bellContinuation) return;
    if (!('wakeLock' in navigator) || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
      wakeState = 'limited';
      renderWakeState();
      return;
    }
    if (document.visibilityState !== 'visible' || wakeLock || wakeRequestPending) return;
    wakeRequestPending = true;
    wakeState = 'requesting';
    renderWakeState();
    navigator.wakeLock.request('screen').then(function (sentinel) {
      wakeRequestPending = false;
      if ((state === 'complete' && !bellContinuation) || document.visibilityState !== 'visible') {
        sentinel.release().catch(function () {});
        return;
      }
      wakeLock = sentinel;
      wakeState = 'active';
      renderWakeState();
      sentinel.addEventListener('release', function () {
        if (wakeLock === sentinel) wakeLock = null;
        if ((state !== 'complete' || bellContinuation) && document.visibilityState === 'visible') {
          wakeState = 'limited';
          renderWakeState();
        }
      });
    }).catch(function () {
      wakeRequestPending = false;
      if (!wakeLock) {
        wakeState = 'limited';
        renderWakeState();
      }
    });
  }

  function releaseWakeLock() {
    var sentinel = wakeLock;
    wakeLock = null;
    wakeState = 'requesting';
    renderWakeState();
    if (sentinel) {
      try { sentinel.release().catch(function () {}); } catch (error) { /* already released */ }
    }
  }

  /* ----------------------------------------------------------- canvas magic */

  function createFX(canvas) {
    var ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) {
      return { burstAt: function () {}, celebrate: function () {}, stopCelebrate: function () {} };
    }

    var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!(motionQuery && motionQuery.matches);
    var width = 0;
    var height = 0;
    var dpr = 1;
    var stars = [];
    var sparkles = [];
    var rockets = [];
    var embers = [];
    var flashes = [];
    var ribbons = [];
    var celebrating = false;
    var lastTime = performance.now();
    var nextLaunch = 0;
    var nextRibbon = 0;
    var ribbonWaves = 0;
    var burstIndex = 0;
    var TAU = Math.PI * 2;
    var FIRE_PALETTES = [
      [[255, 210, 116], [255, 238, 178], [255, 175, 88]],
      [[194, 153, 255], [250, 170, 236], [255, 218, 154]],
      [[137, 243, 170], [222, 255, 190], [255, 216, 132]],
      [[255, 174, 137], [255, 220, 152], [255, 139, 174]],
      [[146, 214, 255], [224, 240, 255], [196, 166, 255]]
    ];
    var STAR_COLORS = ['255,224,158', '228,236,255', '190,244,200', '204,178,255'];
    var RIBBON_COLORS = ['247,202,108', '154,235,157', '255,239,207', '198,158,255', '246,157,170'];

    function createStars() {
      stars = [];
      var count = clamp(Math.round((width * height) / 7600), 28, 78);
      for (var i = 0; i < count; i += 1) {
        var colorRoll = Math.random();
        var color = STAR_COLORS[colorRoll < 0.46 ? 0 : colorRoll < 0.75 ? 1 : colorRoll < 0.9 ? 2 : 3];
        stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          radius: 0.35 + Math.pow(Math.random(), 2.1) * 1.15,
          alpha: 0.22 + Math.random() * 0.56,
          phase: Math.random() * TAU,
          speed: 0.38 + Math.random() * 0.95,
          color: color,
          cross: i % 9 === 0
        });
      }
    }

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      createStars();
    }

    function drawStars(time) {
      for (var i = 0; i < stars.length; i += 1) {
        var star = stars[i];
        var wave = reduced ? 0.7 + 0.3 * Math.sin(star.phase) : 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(time * star.speed + star.phase));
        var alpha = star.alpha * wave;
        if (star.cross) {
          var r = star.radius * 3.4;
          ctx.strokeStyle = 'rgba(' + star.color + ',' + (alpha * 0.82).toFixed(3) + ')';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(star.x - r, star.y);
          ctx.lineTo(star.x + r, star.y);
          ctx.moveTo(star.x, star.y - r);
          ctx.lineTo(star.x, star.y + r);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,248,224,' + alpha.toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(star.x, star.y, Math.max(0.7, star.radius), 0, TAU);
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(' + star.color + ',' + alpha.toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(star.x, star.y, star.radius, 0, TAU);
          ctx.fill();
        }
      }
    }

    function spawnSparkles(x, y, power) {
      power = power || 1;
      var count = Math.round((reduced ? 10 : 25) * (0.55 + power * 0.55));
      var colors = ['46,133,96', '103,179,104', '191,139,62', '230,181,91'];
      for (var i = 0; i < count; i += 1) {
        var angle = Math.random() * TAU;
        var speed = (0.9 + Math.random() * 3.25) * power;
        var life = 0.52 + Math.random() * 0.58;
        sparkles.push({
          x: x,
          y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.35,
          life: life,
          maxLife: life,
          size: 1.1 + Math.random() * 2.2,
          color: colors[Math.floor(Math.random() * colors.length)],
          star: Math.random() < 0.38,
          drag: 0.962,
          gravity: 0.032
        });
      }
    }

    function drawFourPointStar(x, y, radius, rotation, alpha, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.beginPath();
      for (var i = 0; i < 8; i += 1) {
        var angle = (i / 8) * TAU;
        var r = i % 2 === 0 ? radius : radius * 0.27;
        if (i === 0) ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
        else ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(' + color + ',' + alpha.toFixed(3) + ')';
      ctx.fill();
      ctx.restore();
    }

    function updateSparkles(dt) {
      if (!sparkles.length) return;
      var f = dt / 16.667;
      ctx.save();
      for (var i = sparkles.length - 1; i >= 0; i -= 1) {
        var p = sparkles[i];
        p.life -= dt / 1000;
        if (p.life <= 0) {
          sparkles.splice(i, 1);
          continue;
        }
        p.x += p.vx * f;
        p.y += p.vy * f;
        p.vx *= Math.pow(p.drag, f);
        p.vy = p.vy * Math.pow(p.drag, f) + p.gravity * f;
        var ratio = p.life / p.maxLife;
        var alpha = Math.pow(ratio, 0.72) * (0.7 + 0.3 * Math.sin(p.life * 38 + p.size));
        alpha = clamp(alpha, 0, 1);
        if (p.star) {
          drawFourPointStar(p.x, p.y, p.size * (1 + 0.9 * ratio), p.life * 2.7, alpha, p.color);
        } else {
          ctx.strokeStyle = 'rgba(' + p.color + ',' + (alpha * 0.85).toFixed(3) + ')';
          ctx.lineWidth = Math.max(0.8, p.size * 0.72);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x - p.vx * 2.15, p.y - p.vy * 2.15);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function launchRocket(now) {
      var slot = burstIndex;
      burstIndex += 1;
      var xSlots = [0.18, 0.82, 0.3, 0.7, 0.5, 0.11, 0.89];
      var ySlots = [0.125, 0.105, 0.18, 0.15, 0.085, 0.27, 0.24];
      var targetX = width * clamp(xSlots[slot % xSlots.length] + (Math.random() - 0.5) * 0.075, 0.08, 0.92);
      var targetY = height * clamp(ySlots[slot % ySlots.length] + (Math.random() - 0.5) * 0.035, 0.055, 0.34);
      var startX = width * 0.5 + (targetX - width * 0.5) * 0.3 + (Math.random() - 0.5) * width * 0.08;
      var startY = height + 8;
      rockets.push({
        x: startX,
        y: startY,
        px: startX,
        py: startY,
        startX: startX,
        startY: startY,
        targetX: targetX,
        targetY: targetY,
        age: 0,
        duration: (reduced ? 780 : 650) + Math.random() * 240,
        palette: FIRE_PALETTES[(slot < 5 ? [0, 1, 2, 3, 4][slot] : slot % FIRE_PALETTES.length)],
        bornAt: now
      });
    }

    function explode(x, y, palette) {
      var baseCount = width < 370 ? 54 : 64;
      var count = reduced ? 26 : baseCount;
      var baseSpeed = reduced ? 1.25 : (width < 370 ? 2.45 : 2.85);
      for (var i = 0; i < count; i += 1) {
        var angle = (i / count) * TAU + (Math.random() - 0.5) * 0.2;
        var ring = 0.64 + Math.random() * 0.55;
        var speed = baseSpeed * ring;
        var life = 0.82 + Math.random() * 0.95;
        var color = palette[i % palette.length];
        if (Math.random() < 0.13) color = palette[1];
        embers.push({
          x: x,
          y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: life,
          maxLife: life,
          color: color,
          width: 0.9 + Math.random() * 1.35,
          drag: 0.968 + Math.random() * 0.007,
          gravity: 0.036 + Math.random() * 0.032,
          glitter: Math.random() < 0.2,
          phase: Math.random() * TAU
        });
      }
      flashes.push({ x: x, y: y, age: 0, duration: 0.3, color: palette[1] });
    }

    function spawnRibbons(count) {
      for (var i = 0; i < count; i += 1) {
        var color = RIBBON_COLORS[Math.floor(Math.random() * RIBBON_COLORS.length)];
        ribbons.push({
          x: Math.random() * width,
          y: -14 - Math.random() * height * 0.25,
          vx: (Math.random() - 0.5) * 0.8,
          vy: 1.45 + Math.random() * 1.8,
          w: 3 + Math.random() * 3.2,
          h: 6 + Math.random() * 7,
          rot: Math.random() * TAU,
          vr: (Math.random() - 0.5) * 0.16,
          sway: Math.random() * TAU,
          swaySpeed: 0.035 + Math.random() * 0.04,
          color: color,
          strip: Math.random() < 0.27
        });
      }
    }

    function updateFireworks(dt, now) {
      if (!celebrating) return;
      var f = dt / 16.667;

      if (!reduced) {
        if (now >= nextLaunch) {
          launchRocket(now);
          nextLaunch = now + 640 + Math.random() * 520;
        }
        if (now >= nextRibbon && ribbonWaves < 2) {
          spawnRibbons(ribbonWaves === 0 ? 30 : 16);
          ribbonWaves += 1;
          nextRibbon = now + 950;
        }
      } else if (burstIndex === 0) {
        launchRocket(now);
        nextLaunch = now + 520;
      } else if (now >= nextLaunch && burstIndex < 2) {
        launchRocket(now);
        nextLaunch = now + 800;
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (var r = rockets.length - 1; r >= 0; r -= 1) {
        var rocket = rockets[r];
        rocket.age += dt;
        var progress = clamp(rocket.age / rocket.duration, 0, 1);
        var rise = 1 - Math.pow(1 - progress, 2.15);
        rocket.px = rocket.x;
        rocket.py = rocket.y;
        rocket.x = rocket.startX + (rocket.targetX - rocket.startX) * progress;
        rocket.y = rocket.startY + (rocket.targetY - rocket.startY) * rise;

        var tailX = rocket.x - (rocket.x - rocket.px) * 3.1;
        var tailY = rocket.y + 9 + (rocket.y - rocket.py) * 1.2;
        var trail = ctx.createLinearGradient(tailX, tailY, rocket.x, rocket.y);
        trail.addColorStop(0, 'rgba(255,214,138,0)');
        trail.addColorStop(0.7, 'rgba(255,224,159,.5)');
        trail.addColorStop(1, 'rgba(255,249,224,.96)');
        ctx.strokeStyle = trail;
        ctx.lineWidth = 1.7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(rocket.x, rocket.y);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,243,210,.92)';
        ctx.beginPath();
        ctx.arc(rocket.x, rocket.y, 1.6, 0, TAU);
        ctx.fill();

        if (progress >= 1) {
          explode(rocket.targetX, rocket.targetY, rocket.palette);
          rockets.splice(r, 1);
        }
      }

      for (var i = embers.length - 1; i >= 0; i -= 1) {
        var p = embers[i];
        p.life -= dt / 1000;
        if (p.life <= 0) {
          embers.splice(i, 1);
          continue;
        }
        var px = p.x;
        var py = p.y;
        p.x += p.vx * f;
        p.y += p.vy * f;
        p.vx *= Math.pow(p.drag, f);
        p.vy = p.vy * Math.pow(p.drag, f) + p.gravity * f;
        var ratio = p.life / p.maxLife;
        var fade = Math.pow(ratio, 0.76);
        if (p.life < 0.36) fade *= 0.7 + 0.3 * Math.sin(p.life * 58 + p.phase);
        fade = clamp(fade, 0, 1);
        var rgb = p.color[0] + ',' + p.color[1] + ',' + p.color[2];
        var tailLength = 1.5 + ratio * 2.3;
        ctx.strokeStyle = 'rgba(' + rgb + ',' + (fade * 0.92).toFixed(3) + ')';
        ctx.lineWidth = p.width * (0.55 + 0.45 * ratio);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * tailLength, p.y - p.vy * tailLength);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        if (p.glitter && ratio > 0.25) {
          ctx.fillStyle = 'rgba(255,250,228,' + (fade * (0.55 + 0.4 * Math.sin(p.life * 42 + p.phase))).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.width * 0.72, 0, TAU);
          ctx.fill();
        }
      }

      for (var fl = flashes.length - 1; fl >= 0; fl -= 1) {
        var flash = flashes[fl];
        flash.age += dt / 1000;
        var flashProgress = flash.age / flash.duration;
        if (flashProgress >= 1) {
          flashes.splice(fl, 1);
          continue;
        }
        var flashAlpha = (1 - flashProgress) * 0.52;
        var radius = 12 + flashProgress * 38;
        var gradient = ctx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius);
        var fc = flash.color[0] + ',' + flash.color[1] + ',' + flash.color[2];
        gradient.addColorStop(0, 'rgba(' + fc + ',' + flashAlpha.toFixed(3) + ')');
        gradient.addColorStop(1, 'rgba(' + fc + ',0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(flash.x, flash.y, radius, 0, TAU);
        ctx.fill();
      }
      ctx.restore();

      if (ribbons.length) {
        ctx.save();
        for (var k = ribbons.length - 1; k >= 0; k -= 1) {
          var strip = ribbons[k];
          strip.sway += strip.swaySpeed * f;
          strip.x += (strip.vx + Math.sin(strip.sway) * 0.62) * f;
          strip.y += strip.vy * f;
          strip.rot += strip.vr * f;
          if (strip.y > height + 22) {
            ribbons.splice(k, 1);
            continue;
          }
          var flip = 0.2 + 0.8 * Math.abs(Math.cos(strip.sway));
          ctx.save();
          ctx.translate(strip.x, strip.y);
          ctx.rotate(strip.rot + Math.sin(strip.sway) * 0.48);
          ctx.scale(flip, 1);
          var topFade = clamp((strip.y + 14) / 42, 0, 1);
          ctx.fillStyle = 'rgba(' + strip.color + ',' + (0.8 * topFade).toFixed(3) + ')';
          if (strip.strip) {
            ctx.beginPath();
            ctx.moveTo(0, -strip.h * 1.25);
            ctx.quadraticCurveTo(strip.w * 1.7, 0, 0, strip.h * 1.25);
            ctx.quadraticCurveTo(-strip.w * 1.1, 0, 0, -strip.h * 1.25);
            ctx.fill();
          } else {
            var halfW = strip.w / 2;
            var halfH = strip.h / 2;
            ctx.beginPath();
            ctx.moveTo(-halfW, -halfH + 1);
            ctx.lineTo(halfW, -halfH);
            ctx.lineTo(halfW, halfH - 1);
            ctx.lineTo(-halfW, halfH);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
        }
        ctx.restore();
      }
    }

    function frame(timestamp) {
      var dt = timestamp - lastTime;
      if (!isFinite(dt) || dt <= 0) dt = 16.667;
      dt = Math.min(dt, 36);
      lastTime = timestamp;
      ctx.clearRect(0, 0, width, height);
      /* Stars belong to the dark celebration; the porcelain countdown stays calm. */
      if (celebrating) drawStars(timestamp / 1000);
      updateFireworks(dt, timestamp);
      updateSparkles(dt);
      window.requestAnimationFrame(frame);
    }

    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', function () {
      lastTime = performance.now();
      if (celebrating) {
        nextLaunch = Math.max(nextLaunch, lastTime + 180);
      }
    });
    if (motionQuery) {
      var onMotionChange = function (event) { reduced = event.matches; };
      if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', onMotionChange);
      else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(onMotionChange);
    }

    resize();
    window.requestAnimationFrame(frame);

    return {
      burstAt: function (x, y, power) { spawnSparkles(x, y, power); },
      celebrate: function () {
        var now = performance.now();
        celebrating = true;
        burstIndex = 0;
        ribbonWaves = 0;
        rockets = [];
        embers = [];
        flashes = [];
        ribbons = [];
        lastTime = now;
        nextLaunch = now + 30;
        nextRibbon = now + 80;
      },
      stopCelebrate: function () {
        celebrating = false;
        burstIndex = 0;
        ribbonWaves = 0;
        rockets = [];
        embers = [];
        flashes = [];
        ribbons = [];
        sparkles = [];
      }
    };
  }

  var FX = createFX(fxCanvas);

  /* --------------------------------------------------------------- grapes */

  var grapeEls = [];
  var pipEls = [];

  function buildGrapes() {
    for (var i = 0; i < COUNT; i += 1) {
      (function (index) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'grape';
        button.dataset.month = String(index + 1);
        button.disabled = true;
        button.setAttribute('aria-label', MONTHS[index] + '的幸运葡萄，静候新年的钟声');

        var orbit = document.createElement('span');
        orbit.className = 'grape-orbit';
        orbit.setAttribute('aria-hidden', 'true');
        var fruit = document.createElement('span');
        fruit.className = 'grape-fruit';
        orbit.appendChild(fruit);

        var label = document.createElement('span');
        label.className = 'grape-label';
        label.textContent = (index + 1) + '月';

        button.appendChild(orbit);
        button.appendChild(label);
        button.addEventListener('click', function () { onGrapeClick(index); });
        grapeGrid.appendChild(button);
        grapeEls.push(button);
      })(i);
    }
  }

  function buildPips() {
    for (var i = 0; i < COUNT; i += 1) {
      var pip = document.createElement('span');
      ritualPips.appendChild(pip);
      pipEls.push(pip);
    }
  }

  function resetGrapes() {
    eatenCount = 0;
    grapeEls.forEach(function (el, index) {
      el.classList.remove('is-active', 'is-eaten');
      delete el.dataset.eaten;
      el.disabled = true;
      el.setAttribute('aria-label', MONTHS[index] + '的幸运葡萄，静候新年的钟声');
    });
    pipEls.forEach(function (pip) { pip.classList.remove('is-done', 'is-current'); });
    ritualWish.classList.remove('is-revealing', 'is-countdown');
  }

  function updateGrapeStatus() {
    /* The grape status badge is no longer part of the interface. */
  }

  function onGrapeClick(index) {
    if (state !== 'ritual' || !ritual) return;
    if (ritual.mode !== 'manual' || ritual.activeIndex !== index || ritual.consumed[index]) return;
    consumeGrape(index, 'manual');
    if (typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(18); } catch (error) { /* haptics are optional */ }
    }
  }

  function consumeGrape(index, method) {
    if (!ritual || ritual.consumed[index]) return;
    var el = grapeEls[index];
    var fruit = el.querySelector('.grape-fruit');
    var rect = fruit.getBoundingClientRect();
    ritual.consumed[index] = true;
    eatenCount += 1;
    if (ritual.activeIndex === index) ritual.activeIndex = null;
    el.disabled = true;
    el.classList.remove('is-active');
    el.classList.add('is-eaten');
    el.dataset.eaten = method;
    el.setAttribute('aria-label', MONTHS[index] + '的幸运葡萄，' + (method === 'missed' ? '已随钟声隐去' : '已吃掉'));
    if (rect.width > 0 && rect.height > 0) {
      var power = method === 'manual' || method === 'all' ? 1 : method === 'auto' ? 0.86 : 0.5;
      FX.burstAt(rect.left + rect.width / 2, rect.top + rect.height * 0.48, power);
    }
    updateGrapeStatus();
  }

  function eatAllGrapes() {
    var r = ritual;
    if (state !== 'ritual' || !r || r.allEating) return;
    r.allEating = true;
    clearRitualTimers();
    keepBellsRinging(r);
    allEatBtn.disabled = true;
    allEatBtn.classList.add('is-eating');
    allEatBtn.setAttribute('aria-busy', 'true');

    var uneaten = 0;
    for (var i = 0; i < COUNT; i += 1) {
      if (!r.consumed[i]) {
        uneaten += 1;
        consumeGrape(i, 'all');
      }
    }
    r.activeIndex = null;

    var token = r;
    var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var settleDelay = uneaten > 0 && !reducedMotion ? ALL_EAT_SETTLE_MS : 0;
    later(function () {
      if (state === 'ritual' && ritual === token && token.allEating) finishRitual(Date.now());
    }, settleDelay);
  }

  /* ----------------------------------------------------------- time & ritual */

  function tickNumber(el, text) {
    if (el.textContent === text) return;
    el.textContent = text;
    el.classList.remove('is-tick');
    void el.offsetWidth;
    el.classList.add('is-tick');
  }

  function renderCountdown(now) {
    var remaining = Math.max(0, TARGET - now);
    var totalSeconds = Math.ceil(remaining / 1000);
    var hours = Math.floor(totalSeconds / 3600);
    var minutes = Math.floor((totalSeconds % 3600) / 60);
    var seconds = totalSeconds % 60;
    tickNumber(hoursEl, pad2(hours));
    tickNumber(minutesEl, pad2(minutes));
    tickNumber(secondsEl, pad2(seconds));
    countdownEl.setAttribute('aria-label', '距离 2027 年元旦还有 ' + hours + ' 小时 ' + minutes + ' 分 ' + seconds + ' 秒');
  }

  function later(fn, delay) {
    var id = window.setTimeout(function () {
      ritualTimers.delete(id);
      fn();
    }, delay);
    ritualTimers.add(id);
    return id;
  }

  function clearRitualTimers() {
    ritualTimers.forEach(function (id) { window.clearTimeout(id); });
    ritualTimers.clear();
  }

  function keepBellsRinging(r) {
    /* The ritual can end early while its remaining strikes still sound on schedule. */
    bellContinuation = {
      mode: r.mode,
      bellTimes: r.bellTimes,
      nextBell: r.nextBell,
      endTime: r.endTime
    };
  }

  function processBellContinuation(now) {
    var r = bellContinuation;
    if (!r) return;
    while (r.nextBell < COUNT && now >= r.bellTimes[r.nextBell]) {
      var index = r.nextBell;
      r.nextBell += 1;
      /* A suspended tab should not replay old bells, matching the live ritual. */
      if (now < r.bellTimes[index] + BELL_INTERVAL) {
        if (state === 'ritual') ringBellVisual();
        playBellSound(r.mode === 'auto' ? 0.92 : 1);
      }
    }
    if (now >= r.endTime) {
      bellContinuation = null;
      if (state === 'complete') {
        recapBellNote.textContent = '钟声已歇';
        releaseWakeLock();
      }
    }
  }

  function revealWish(index) {
    var wish = wishAt(index);
    ritualKicker.textContent = String(index + 1);
    ritualWish.textContent = wish;
    ritualWish.classList.remove('is-fallback', 'is-countdown');
    ritualWish.classList.toggle('is-long', wish.length > 16);
    ritualWish.classList.remove('is-revealing');
    void ritualWish.offsetWidth;
    ritualWish.classList.add('is-revealing');
    pipEls.forEach(function (pip, pipIndex) {
      pip.classList.toggle('is-done', pipIndex < index);
      pip.classList.toggle('is-current', pipIndex === index);
    });
  }

  function renderWaitCountdown(r, now) {
    var seconds = String(Math.max(1, Math.ceil((r.startTime - now) / 1000)));
    if (ritualWish.textContent === seconds && ritualWish.classList.contains('is-countdown')) return;
    ritualKicker.textContent = '✦';
    ritualWish.textContent = seconds;
    ritualWish.classList.remove('is-fallback', 'is-long', 'is-revealing');
    ritualWish.classList.add('is-countdown');
    void ritualWish.offsetWidth;
    ritualWish.classList.add('is-revealing');
  }

  function ringBellVisual() {
    bellStage.classList.remove('is-ringing');
    void bellStage.offsetWidth;
    bellStage.classList.add('is-ringing');
  }

  function activateBell(index) {
    var r = ritual;
    if (!r) return;
    r.activeIndex = index;
    ritualHint.textContent = r.mode === 'manual' ? '轻点正在发光的葡萄，3 秒内吃掉它' : '跟随钟声静心默念，葡萄会随钟声消失';
    var el = grapeEls[index];
    el.disabled = r.mode === 'auto';
    el.classList.add('is-active');
    el.setAttribute('aria-label', MONTHS[index] + '的幸运葡萄，已经点亮，' + (r.mode === 'manual' ? '点击吃掉' : '即将自动吃掉'));
    revealWish(index);
    ringBellVisual();
    playBellSound(r.mode === 'auto' ? 0.92 : 1);
    updateGrapeStatus();

    if (r.mode === 'auto') {
      var token = r;
      later(function () {
        if (state === 'ritual' && ritual === token && token.activeIndex === index && !token.consumed[index]) {
          consumeGrape(index, 'auto');
        }
      }, 160);
    }
  }

  function processRitual(now) {
    var r = ritual;
    if (!r || state !== 'ritual' || r.allEating) return;
    if (now < r.startTime) {
      renderWaitCountdown(r, now);
      return;
    }

    while (r.nextBell < COUNT && now >= r.bellTimes[r.nextBell]) {
      var index = r.nextBell;
      if (now >= r.bellTimes[index] + BELL_INTERVAL) {
        /* This bell happened while timers were suspended; let its grape pass quietly. */
        if (r.activeIndex !== null && r.activeIndex < index && !r.consumed[r.activeIndex]) {
          consumeGrape(r.activeIndex, r.mode === 'auto' ? 'auto' : 'missed');
        }
        if (!r.consumed[index]) {
          /* The whole three-second window was missed, including its own grape. */
          r.activeIndex = index;
          consumeGrape(index, 'missed');
        }
        r.nextBell += 1;
        continue;
      }

      if (r.activeIndex !== null && !r.consumed[r.activeIndex]) {
        consumeGrape(r.activeIndex, r.mode === 'auto' ? 'auto' : 'missed');
      }
      r.nextBell += 1;
      activateBell(index);
      break;
    }

    if (now >= r.endTime && ritual === r) {
      if (r.activeIndex !== null && !r.consumed[r.activeIndex]) {
        consumeGrape(r.activeIndex, r.mode === 'auto' ? 'auto' : 'missed');
        r.finishAt = r.endTime + LAST_MISS_DELAY;
      }
      if (r.finishAt === null) r.finishAt = r.endTime;
      if (now >= r.finishAt) finishRitual(now);
    }
  }

  function beginRitual(kind, now, startTime) {
    /* At real midnight the ritual takes priority over an open wish sheet. Wishes are already auto-saved. */
    if (kind === 'real' && drawer.classList.contains('is-open')) closeDrawer(false);
    clearRitualTimers();
    bellContinuation = null;
    stopAllBellVoices();
    FX.stopCelebrate();
    resetGrapes();
    lastRitual = null;
    var bells = [];
    for (var i = 0; i < COUNT; i += 1) bells.push(startTime + i * BELL_INTERVAL);
    ritual = {
      kind: kind,
      mode: selectedMode,
      startTime: startTime,
      endTime: startTime + RITUAL_MS,
      bellTimes: bells,
      nextBell: 0,
      activeIndex: null,
      consumed: new Array(COUNT).fill(false),
      finishAt: null
    };
    state = 'ritual';
    if (startTime > now) {
      renderWaitCountdown(ritual, now);
      ritualHint.textContent = '静心等待三秒，第一声钟声即将响起';
    } else {
      ritualHint.textContent = ritual.mode === 'manual' ? '轻点正在发光的葡萄，3 秒内吃掉它' : '跟随钟声静心默念，葡萄会随钟声消失';
    }
    allEatBtn.disabled = false;
    allEatBtn.classList.remove('is-eating');
    allEatBtn.removeAttribute('aria-busy');
    returnFromTestBtn.hidden = kind !== 'test';
    applyState();
    updateGrapeStatus();
    requestWakeLock();
    processRitual(now);
  }

  function finishRitual(now) {
    var r = ritual;
    if (!r) return;
    clearRitualTimers();
    if (r.kind === 'real') realCompleted = true;
    lastRitual = { kind: r.kind, mode: r.mode };
    ritual = null;
    state = 'complete';
    applyState();
    updateModeUI();
    renderRecap();
    if (!bellContinuation) releaseWakeLock();
    updateReturnAfterTest(now);
    FX.celebrate();
  }

  function updateReturnAfterTest(now) {
    var canReturn = !!(lastRitual && lastRitual.kind === 'test' && !realCompleted && now < TARGET);
    returnAfterTest.hidden = !canReturn;
  }

  function applyState() {
    app.dataset.state = state;
    app.dataset.ritualKind = ritual ? ritual.kind : (lastRitual ? lastRitual.kind : '');
    updateModeUI();
  }

  function updateModeUI() {
    app.dataset.mode = selectedMode;
    var locked = state === 'ritual';
    modeOptions.forEach(function (button) {
      var active = button.dataset.modeOption === selectedMode;
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      button.disabled = locked;
    });
    afterModeBtn.textContent = '重玩方式：' + (selectedMode === 'manual' ? '手动吃' : '自动吃') + ' ⇄';
  }

  function setMode(mode) {
    if (state === 'ritual' || (mode !== 'manual' && mode !== 'auto')) return;
    selectedMode = mode;
    updateModeUI();
  }

  function renderRecap() {
    var fragment = document.createDocumentFragment();
    wishes.forEach(function (wish, index) {
      var textValue = wishAt(index);
      var item = document.createElement('div');
      item.className = 'recap-item';
      item.style.setProperty('--i', String(index));

      var month = document.createElement('span');
      month.className = 'recap-item__month';
      month.textContent = MONTHS[index];

      var text = document.createElement('p');
      text.className = 'recap-item__text';
      text.textContent = textValue;

      item.appendChild(month);
      item.appendChild(text);
      fragment.appendChild(item);
    });
    recapGrid.innerHTML = '';
    recapGrid.appendChild(fragment);
    recapBellNote.textContent = bellContinuation ? '钟声未歇' : '钟声已歇';
  }

  function enterCountdown(now) {
    clearRitualTimers();
    bellContinuation = null;
    stopAllBellVoices();
    FX.stopCelebrate();
    ritual = null;
    lastRitual = null;
    resetGrapes();
    state = 'countdown';
    returnFromTestBtn.hidden = true;
    returnAfterTest.hidden = true;
    applyState();
    renderCountdown(now);
    updateGrapeStatus();
    requestWakeLock();
  }

  function showStaticCompletion(now) {
    clearRitualTimers();
    bellContinuation = null;
    stopAllBellVoices();
    ritual = null;
    lastRitual = { kind: 'real', mode: selectedMode };
    state = 'complete';
    realCompleted = true;
    applyState();
    renderRecap();
    releaseWakeLock();
    updateReturnAfterTest(now);
    FX.celebrate();
  }

  function syncToClock(now) {
    if (now < TARGET) {
      enterCountdown(now);
    } else if (now < END_TIME) {
      beginRitual('real', now, TARGET);
    } else {
      showStaticCompletion(now);
    }
  }

  function startTestRitual() {
    if (state === 'ritual') return;
    var now = Date.now();
    beginRitual('test', now, now + BELL_INTERVAL);
  }

  function returnToRealClock() {
    var now = Date.now();
    if (now < TARGET) {
      enterCountdown(now);
    } else {
      syncToClock(now);
    }
  }

  function replay() {
    if (state !== 'complete') return;
    var now = Date.now();
    if (!realCompleted && now >= TARGET) {
      syncToClock(now);
      return;
    }
    startTestRitual();
  }

  function tick() {
    var now = Date.now();
    if (state === 'countdown') {
      renderCountdown(now);
      if (now >= TARGET) beginRitual('real', now, TARGET);
      return;
    }
    if (state === 'ritual') {
      if (ritual && ritual.kind === 'test' && !realCompleted && now >= TARGET) {
        beginRitual('real', now, TARGET);
        return;
      }
      if (ritual && ritual.allEating) {
        processBellContinuation(now);
        return;
      }
      processRitual(now);
      return;
    }
    if (state === 'complete') {
      if (lastRitual && lastRitual.kind === 'test' && !realCompleted && now >= TARGET) {
        beginRitual('real', now, TARGET);
        return;
      }
      processBellContinuation(now);
      updateReturnAfterTest(now);
    }
  }

  /* ---------------------------------------------------------------- events */

  soundBtn.addEventListener('click', function () {
    enableAudioFromGesture();
    requestWakeLock();
  });

  modeOptions.forEach(function (button) {
    button.addEventListener('click', function () {
      setMode(button.dataset.modeOption);
      requestWakeLock();
    });
  });

  wishBtn.addEventListener('click', function () { openDrawer(wishBtn); });
  editFromComplete.addEventListener('click', function () { openDrawer(editFromComplete); });
  drawerClose.addEventListener('click', function () { closeDrawer(true); });
  backdrop.addEventListener('click', function () { closeDrawer(true); });
  saveWishesBtn.addEventListener('click', saveAndCloseDrawer);
  drawer.addEventListener('keydown', trapDrawerFocus);

  testBtn.addEventListener('click', function () {
    if (state !== 'countdown') return;
    startTestRitual();
    enableAudioForRitual();
  });
  replayBtn.addEventListener('click', replay);
  allEatBtn.addEventListener('click', eatAllGrapes);
  returnFromTestBtn.addEventListener('click', returnToRealClock);
  returnAfterTest.addEventListener('click', returnToRealClock);
  afterModeBtn.addEventListener('click', function () {
    if (state === 'ritual') return;
    setMode(selectedMode === 'manual' ? 'auto' : 'manual');
  });

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') {
      tick();
      requestWakeLock();
    }
  });

  window.addEventListener('pageshow', function () {
    tick();
    requestWakeLock();
  });

  /* ------------------------------------------------------------------ init */

  readWishes();
  buildWishFields();
  buildGrapes();
  buildPips();
  updateWishCounters();
  ensureAudioGraph();
  updateSoundUI();
  renderWakeState();
  syncToClock(Date.now());
  window.setInterval(tick, 100);

})();
