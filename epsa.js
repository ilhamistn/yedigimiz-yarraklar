(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const API = 'https://yedigimiz-yarraklar-api.ilhamiustun.workers.dev';
  const TOKEN_KEY = 'yy_token_v1';
  let token = '';
  try { token = localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { token = ''; }
  let progress = { chapter: 1, best: 0, total: 0 };
  let currentChapter = 1;

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(API + path, {
      method: opts.method || 'GET', headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* boş */ }
    if (!res.ok) throw new Error(data.error || 'Bir hata oluştu.');
    return data;
  }

  const canvas = $('epsaCanvas');
  const ctx = canvas.getContext('2d');
  let W = 800, H = 400, dpr = 1;

  function resize() {
    const r = $('epsaCanvasWrap').getBoundingClientRect();
    W = Math.max(320, r.width);
    H = Math.max(1, r.height);
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Ekran büyüklüğü değişince zemin objelerini yeniden yerleştir
    if (state) {
      const g = groundY();
      state.sacks.forEach((bag) => { bag.y = g - 36; });
      state.enemies.forEach((e) => { e.y = g - 30; e.vy = 0; e.onGround = true; });
      if (state.onGround) state.y = g - PH;
    }
  }
  window.addEventListener('resize', resize);

  const screens = { start: $('epsaStart'), game: $('epsaGame'), end: $('epsaEnd') };
  function show(name) {
    Object.values(screens).forEach((s) => s.classList.remove('active'));
    screens[name].classList.add('active');
  }

  const GRAVITY = 1900;
  const MOVE = 230;
  const JUMP = 720;
  const PW = 28, PH = 36;
  const groundY = () => H * 0.85;

  const LEVEL = {
    width: 3200,
    goalX: 3070,
    ground: [
      { x: 0, w: 620 }, { x: 720, w: 420 }, { x: 1250, w: 480 },
      { x: 1830, w: 470 }, { x: 2400, w: 800 },
    ],
    // platform yükseklikleri zemine göre (above = groundY - platform y)
    platforms: [
      { x: 260, above: 90, w: 130 }, { x: 500, above: 95, w: 120 },
      { x: 840, above: 85, w: 140 }, { x: 1040, above: 100, w: 130 },
      { x: 1390, above: 90, w: 160 }, { x: 1650, above: 100, w: 130 },
      { x: 1990, above: 95, w: 140 }, { x: 2230, above: 105, w: 130 },
      { x: 2580, above: 90, w: 150 }, { x: 2830, above: 95, w: 120 },
    ],
    enemies: [
      { name: 'Mikail Abi', x: 400, min: 340, max: 560, color: '#ef4444' },
      { name: 'Aycan Hanım', x: 900, min: 830, max: 1090, color: '#a855f7' },
      { name: 'Esin Hanım', x: 1460, min: 1380, max: 1640, color: '#0ea5e9' },
      { name: 'Mikail Abi', x: 2100, min: 2020, max: 2250, color: '#ef4444' },
      { name: 'Esin Hanım', x: 2380, min: 2320, max: 2480, color: '#0ea5e9' },
      { name: 'Aycan Hanım', x: 2660, min: 2560, max: 2830, color: '#a855f7' },
      { name: 'Esin Hanım', x: 2950, min: 2880, max: 3060, color: '#0ea5e9' },
    ],
    // ödüller buildCoins() ile zemine/platformlara/boşluklara dağıtılır
    sacks: [
      { x: 330, label: 'BUDA100' },
      { x: 760, label: 'GRANIFLEX' },
      { x: 1160, label: 'BUDA200' },
      { x: 1580, label: 'BUDA100' },
      { x: 1930, label: 'GRANIFLEX' },
      { x: 2310, label: 'BUDA200' },
      { x: 2510, label: 'BUDA100' },
      { x: 2900, label: 'GRANIFLEX' },
    ],
    names: ['Mikail Abi', 'Aycan Hanım', 'Esin Hanım'],
    colors: ['#ef4444', '#a855f7', '#0ea5e9'],
  };

  const CHAPTERS = [
    { name: '1. EPSA Bahçesi', badge: '🌱 Kolay', speed: 1, enemies: 3, sacks: 3, time: 90, sky: ['#7dd3fc', '#e0f2fe'] },
    { name: '2. Toplantı Salonu', badge: '🌿 Orta', speed: 1.12, enemies: 4, sacks: 4, time: 85, sky: ['#fde68a', '#fef9c3'] },
    { name: '3. Arşiv Katı', badge: '🌙 Zor', speed: 1.25, enemies: 5, sacks: 5, time: 80, sky: ['#1e1b4b', '#4338ca'] },
    { name: '4. Üretim Hattı', badge: '🔥 Çok Zor', speed: 1.4, enemies: 6, sacks: 6, time: 75, sky: ['#fecaca', '#fed7aa'] },
    { name: '5. İK Ofisi', badge: '💀 Efsane', speed: 1.55, enemies: 7, sacks: 7, time: 70, sky: ['#d8b4fe', '#f3e8ff'] },
  ];

  const keys = { left: false, right: false, jump: false };
  let autoRun = false;
  let swipeDir = 0;
  let swipeTimer = 0;
  let touchStart = null;

  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* desteklenmiyor */ }
  }

  let state = null;
  let rafId = null;
  let lastTime = 0;
  let animTime = 0;
  let accumulator = 0;
  const FIXED = 1 / 60;

  function solids() {
    const g = groundY();
    const list = LEVEL.ground.map((x) => ({ x: x.x, y: g, w: x.w, h: H - g, ground: true }));
    LEVEL.platforms.forEach((p) => list.push({ x: p.x, y: g - p.above, w: p.w, h: 16, ground: false }));
    return list;
  }

  function buildCoins(g) {
    const list = [];
    const add = (x, y, type) => list.push({
      x, y, got: false, type: type || 'coin', value: type === 'gem' ? 50 : 10,
    });

    // Yol boyunca rozetler + her bölümde bir elmas
    LEVEL.ground.forEach((seg) => {
      for (let x = seg.x + 80; x < seg.x + seg.w - 30; x += 95) add(x, g - 46);
      add(seg.x + seg.w * 0.55, g - 108, 'gem');
    });

    // Boşlukların üstünde yay şeklinde ödüller
    for (let i = 0; i < LEVEL.ground.length - 1; i++) {
      const a = LEVEL.ground[i];
      const end = a.x + a.w;
      const next = LEVEL.ground[i + 1].x;
      const mid = (end + next) / 2;
      [-1, 0, 1].forEach((k) => add(mid + k * 40, g - 86 - (1 - Math.abs(k)) * 28));
    }

    // Platformların üstünde ödüller
    LEVEL.platforms.forEach((p) => {
      for (let k = 0; k < 3; k++) add(p.x + p.w * (0.22 + 0.28 * k), g - p.above - 26);
    });
    return list;
  }

  function rectHit(b, x, y, w, h) {
    return x < b.x + b.w && x + w > b.x && y < b.y + b.h && y + h > b.y;
  }

  function fresh(chapter) {
    const cfg = CHAPTERS[chapter - 1] || CHAPTERS[0];
    return {
      chapter,
      x: 60, y: groundY() - PH, vx: 0, vy: 0, onGround: true,
      lives: 3, score: 0, time: cfg.time, camera: 0, invuln: 0,
      slow: 0, spawnTimer: 3, airJumps: 0,
      sacks: LEVEL.sacks.slice(0, cfg.sacks).map((s) => ({ ...s, y: groundY() - 36, used: 0 })),
      enemies: LEVEL.enemies.slice(0, cfg.enemies).map((e, i) => ({
        ...e, y: groundY() - 30, vx: i % 2 === 0 ? 55 : -55,
        dead: false, phase: i * 0.7, slow: 0, touch: 0, dynamic: false,
        vy: 0, onGround: true, facing: i % 2 === 0 ? 1 : -1,
      })),
      pursuer: null,
      coins: buildCoins(groundY()),
      floaters: [],
      finished: false,
    };
  }

  function chapterSpeed() {
    return (CHAPTERS[currentChapter - 1] || CHAPTERS[0]).speed;
  }

  function start(chapter) {
    currentChapter = chapter || progress.chapter || 1;
    // Önce ekranı göster ve canvas'ı doğru boyutlandır, SONRA zemin objelerini yerleştir
    show('game');
    resize();
    state = fresh(currentChapter);
    $('epsaChapterLabel').textContent = CHAPTERS[currentChapter - 1].name;
    // Sağdan gelen, hiç pes etmeyen kovalayıcı
    state.pursuer = {
      name: 'Mikail Abi', color: '#dc2626', x: state.camera + W + 90,
      min: 0, max: LEVEL.width, y: groundY() - 30, vx: -205 * chapterSpeed(),
      dead: false, phase: 0, slow: 0, touch: 0, dynamic: true, pursuer: true,
      vy: 0, onGround: true, facing: -1,
    };
    state.enemies.push(state.pursuer);
    paused = false;
    $('epsaPauseBox').hidden = true;
    updateHud(true);
    if (rafId) cancelAnimationFrame(rafId);
    lastTime = performance.now();
    accumulator = 0;
    swipeTimer = 0;
    swipeDir = 0;
    touchStart = null;
    keys.left = false;
    keys.right = false;
    rafId = requestAnimationFrame(loop);
  }

  let paused = false;
  function loop(now) {
    if (!state || state.finished) return;
    const dt = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    if (!paused) {
      accumulator += dt;
      while (accumulator >= FIXED && !state.finished) {
        animTime += FIXED;
        update(FIXED);
        accumulator -= FIXED;
      }
      draw();
    }
    rafId = requestAnimationFrame(loop);
  }

  function updateHud(force) {
    if (!state) return;
    $('epsaScore').textContent = state.score;
    $('epsaLives').textContent = state.lives;
    $('epsaTime').textContent = Math.max(0, Math.ceil(state.time));
  }

  function jump() {
    if (!state || paused) return;
    const s = state;
    if (s.onGround) {
      s.vy = -JUMP;
      s.onGround = false;
      s.airJumps = 0;
      buzz(12);
    } else if (s.airJumps < 1) {
      // Havada bir kez daha zıplama
      s.airJumps++;
      s.vy = -JUMP * 0.9;
      s.floaters.push({ x: s.x + 14, y: s.y - 6, text: '⤴️', life: 0.5 });
      buzz(12);
    }
  }

  function loseLife() {
    buzz(90);
    state.lives--;
    if (state.lives <= 0) { finish(false); return; }
    state.x = 60;
    state.y = groundY() - PH;
    state.vx = 0;
    state.vy = 0;
    state.camera = 0;
    state.invuln = 2.5;
    // Yeniden doğuş noktasında canavar kalmasın, hemen tekrar ölme
    state.enemies.forEach((e) => {
      if (!e.dead && e.x < 320) { e.x = 420; e.vx = 55; }
    });
    updateHud();
  }

  function finish(won) {
    state.finished = true;
    if (rafId) cancelAnimationFrame(rafId);
    $('epsaEndIcon').textContent = won ? '🏆' : '💀';
    $('epsaEndTitle').textContent = won ? 'EPSA’DAN KAÇTIN!' : 'EPSA YAKALADI!';
    $('epsaEndText').textContent = won
      ? 'EPSA’dan kaçtınız, ihbar ve kıdem tazminatı almaya hak kazandınız.'
      : 'Canavarlara yakalandın. Bir kez daha dene!';
    $('epsaFinalScore').textContent = state.score;
    $('epsaNextBtn').hidden = !won || currentChapter >= 5;
    // İlerlemeyi sunucuya bildir
    if (token) {
      api('/api/epsa/progress', {
        method: 'POST',
        body: { chapter: currentChapter, score: state.score, won },
      }).then((d) => { progress.chapter = d.chapter; progress.best = d.best; progress.total = d.total; })
        .catch(() => {});
    } else {
      if (won) {
        progress.chapter = Math.max(progress.chapter, Math.min(5, currentChapter + 1));
        try { localStorage.setItem('epsa_progress', JSON.stringify(progress)); } catch (e) { /* yoksay */ }
      }
      progress.best = Math.max(progress.best, state.score);
    }
    show('end');
  }

  function update(dt) {
    const s = state;
    s.time -= dt;
    if (s.time <= 0) { finish(false); return; }
    s.invuln = Math.max(0, s.invuln - dt);
    s.slow = Math.max(0, s.slow - dt);

    // yatay (çuvala çarptıysa yavaş)
    swipeTimer = Math.max(0, swipeTimer - dt);
    const dir = keys.right ? 1 : keys.left ? -1
      : swipeTimer > 0 ? swipeDir
        : autoRun ? 1 : 0;
    s.vx = dir * MOVE * chapterSpeed() * (s.slow > 0 ? 0.45 : 1);
    s.x += s.vx * dt;
    for (const b of solids()) {
      if (s.x < b.x + b.w && s.x + PW > b.x && s.y < b.y + b.h && s.y + PH > b.y) {
        if (s.vx > 0) s.x = b.x - PW;
        else if (s.vx < 0) s.x = b.x + b.w;
      }
    }
    s.x = Math.max(0, Math.min(LEVEL.width - PW, s.x));

    // dikey
    const prevBottom = s.y + PH;
    const wasFalling = s.vy > 0; // zemin çarpışması vy'yi sıfırlamadan önce yakala
    s.vy += GRAVITY * dt;
    s.y += s.vy * dt;
    s.onGround = false;
    for (const b of solids()) {
      if (s.x < b.x + b.w && s.x + PW > b.x && s.y < b.y + b.h && s.y + PH > b.y) {
        if (s.vy > 0) { s.y = b.y - PH; s.vy = 0; s.onGround = true; s.airJumps = 0; }
        else if (s.vy < 0) { s.y = b.y + b.h; s.vy = 0; }
      }
    }
    if (s.y > H + 60) { loseLife(); return; }

    // Önden gelen yeni canavarlar (belirli aralıklarla oyuncunun ilerisinde)
    s.spawnTimer -= dt;
    if (s.spawnTimer <= 0) {
      s.spawnTimer = 4 + Math.random() * 3;
      const alive = s.enemies.filter((e) => !e.dead).length;
      if (alive < 7) {
        const i = Math.floor(Math.random() * LEVEL.names.length);
        const fromBehind = Math.random() < 0.4;
        const spawnX = fromBehind
          ? Math.max(20, s.x - 250 - Math.random() * 130)
          : Math.min(LEVEL.width - 60, s.x + 420 + Math.random() * 220);
        s.enemies.push({
          name: LEVEL.names[i], color: LEVEL.colors[i], x: spawnX,
          min: 0, max: LEVEL.width, y: groundY() - 30, vx: fromBehind ? 70 : -70,
          dead: false, phase: Math.random() * 6, slow: 0, touch: 0, dynamic: true,
          vy: 0, onGround: true, facing: fromBehind ? 1 : -1,
        });
      }
    }

    // canavarlar: yer çekimi + zemin/platform çarpışması + uçurum algılama
    const allSolids = solids();
    for (const e of s.enemies) {
      if (e.dead) continue;
      e.slow = Math.max(0, e.slow - dt);
      const slowMul = e.slow > 0 ? 0.4 : 1;
      const dist = s.x - e.x;

      if (e.pursuer) {
        e.vx = (dist >= 0 ? 1 : -1) * 205 * chapterSpeed();
        if (e.x - s.x > 1200) { e.x = s.camera + W + 90; e.vx = -205 * chapterSpeed(); }
      }
      const chasing = e.pursuer || (Math.abs(dist) < 320 && Math.abs(s.y - e.y) < 150);
      if (!e.pursuer && chasing) e.vx = (dist >= 0 ? 1 : -1) * 78 * chapterSpeed();
      if (!e.dynamic && !e.pursuer && !chasing && e.vx === 0) e.vx = 55;
      e.facing = e.vx >= 0 ? 1 : -1;

      // Uçurum var mı? Devriye dönüş yapar, kovalayan zıplar.
      if (e.onGround) {
        const probeX = e.x + (e.vx >= 0 ? 30 : -2);
        const probeY = e.y + 32;
        let groundAhead = false;
        for (const b of allSolids) {
          if (probeX > b.x && probeX < b.x + b.w && probeY >= b.y - 2 && probeY <= b.y + 10) {
            groundAhead = true;
            break;
          }
        }
        if (!groundAhead) {
          if (chasing) { e.vy = -JUMP * 0.8; e.onGround = false; }
          else e.vx = -e.vx;
        }
      }

      // Yüksekteki oyuncuya zıplama
      if (chasing && e.onGround && s.y < e.y - 50 && Math.abs(dist) < 170) {
        e.vy = -JUMP * 0.85;
        e.onGround = false;
      }

      // Yatay hareket + duvar çarpışması
      e.x += e.vx * dt * slowMul;
      for (const b of allSolids) {
        if (rectHit(b, e.x, e.y, 28, 30)) {
          if (e.vx > 0) e.x = b.x - 28;
          else if (e.vx < 0) e.x = b.x + b.w;
          if (!chasing) e.vx = -e.vx;
          e.facing = e.vx >= 0 ? 1 : -1;
        }
      }
      // Devriye sınırları (sadece kovalayıcı olmayanlar)
      if (!e.dynamic && !e.pursuer && !chasing) {
        if (e.x <= e.min) { e.x = e.min; e.vx = Math.abs(e.vx); e.facing = 1; }
        if (e.x >= e.max) { e.x = e.max; e.vx = -Math.abs(e.vx); e.facing = -1; }
      }
      e.x = Math.max(0, Math.min(LEVEL.width - 28, e.x));

      // Yer çekimi + dikey çarpışma
      e.vy += GRAVITY * dt;
      e.y += e.vy * dt;
      e.onGround = false;
      for (const b of allSolids) {
        if (rectHit(b, e.x, e.y, 28, 30)) {
          if (e.vy > 0) { e.y = b.y - 30; e.vy = 0; e.onGround = true; }
          else if (e.vy < 0) { e.y = b.y + b.h; e.vy = 0; }
        }
      }

      if (e.y > H + 100) { e.dead = true; continue; } // çukura düşen temizlensin
      if (e.dynamic && !e.pursuer && dist > 700) { e.dead = true; continue; }

      const hit = s.x < e.x + 28 && s.x + PW > e.x && s.y < e.y + 30 && s.y + PH > e.y;
      if (hit) {
        if (wasFalling && prevBottom <= e.y + 22) {
          e.dead = true;
          s.score += 100;
          s.vy = -430;
          buzz(30);
          s.floaters.push({ x: e.x + 14, y: e.y - 8, text: '+100', life: 1 });
        } else {
          // Kısa süreli sürtünme öldürmez: iter ve yavaşlatır.
          // Temas 0.55 sn sürerse yakalanır.
          e.touch = (e.touch || 0) + dt;
          if (e.touch > 0.55 && s.invuln <= 0) {
            loseLife();
            return;
          }
          s.slow = Math.max(s.slow, 0.35);
          s.x += (s.x < e.x ? -1 : 1) * 1.5;
        }
      } else {
        e.touch = 0;
      }
    }

    // Çuval tuzakları: çarpan karakter ve canavar yavaşlar
    for (const bag of s.sacks) {
      if (s.x < bag.x + 38 && s.x + PW > bag.x && s.y < bag.y + 36 && s.y + PH > bag.y && bag.used <= 0) {
        bag.used = 1.2;
        s.slow = 1.6;
        s.floaters.push({ x: bag.x + 19, y: bag.y - 8, text: '🐌 Yavaşladın!', life: 1.2 });
      }
      for (const e of s.enemies) {
        if (e.dead || e.slow > 0) continue;
        if (e.x < bag.x + 38 && e.x + 28 > bag.x && e.y < bag.y + 36 && e.y + 30 > bag.y) {
          e.slow = 1.5;
        }
      }
      bag.used = Math.max(0, bag.used - dt);
    }

    // rozetler
    for (const c of s.coins) {
      if (c.got) continue;
      if (s.x < c.x + 18 && s.x + PW > c.x && s.y < c.y + 20 && s.y + PH > c.y) {
        c.got = true;
        if (c.type === 'gem') buzz(20);
        s.score += c.value;
        s.floaters.push({
          x: c.x + 9, y: c.y - 6,
          text: (c.type === 'gem' ? '💎 +50' : '+10'), life: 0.8,
        });
      }
    }

    if (s.x + PW > LEVEL.goalX) { finish(true); return; }

    // yazılar
    for (let i = s.floaters.length - 1; i >= 0; i--) {
      s.floaters[i].life -= dt * 1.5;
      s.floaters[i].y -= 30 * dt;
      if (s.floaters[i].life <= 0) s.floaters.splice(i, 1);
    }

    const target = Math.max(0, Math.min(LEVEL.width - W, s.x - W * 0.35));
    s.camera += (target - s.camera) * Math.min(1, dt * 8);
    updateHud();
  }

  /* ---------- Çizim ---------- */
  function rr(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawEpsaLogo(x, y, scale, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    rr(-92, -36, 184, 72, 6);
    ctx.fill();
    ctx.fillStyle = '#000000';
    ctx.font = 'italic 900 44px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('EPSA', -4, 8);
    ctx.fillStyle = '#e11d2e';
    ctx.beginPath(); ctx.arc(60, -3, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#000000';
    ctx.fillRect(-80, 13, 160, 3);
    ctx.font = 'bold 9px Arial, sans-serif';
    ctx.fillText('POWER OF INNOVATION', 0, 27);
    ctx.restore();
  }

  function drawHero(x, y) {
    const facing = state.vx >= 0 ? 1 : -1;
    const step = state.onGround ? Math.sin(animTime * 14) * 4 : 0;
    ctx.save();
    ctx.translate(x + PW / 2, y + PH / 2);
    ctx.scale(facing, 1);
    // bacaklar
    ctx.strokeStyle = '#1e3a8a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4, 8); ctx.lineTo(-5 + step, 18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(4, 8); ctx.lineTo(5 - step, 18); ctx.stroke();
    // gövde
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(-10, -6, 20, 16);
    // kol
    ctx.strokeStyle = '#f0a468'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(8, -3); ctx.lineTo(13 + step * 0.6, 7); ctx.stroke();
    // kafa
    ctx.fillStyle = '#f0a468';
    ctx.beginPath(); ctx.arc(0, -14, 9, 0, Math.PI * 2); ctx.fill();
    // şapka
    ctx.fillStyle = '#dc2626';
    ctx.beginPath(); ctx.arc(0, -16, 9, Math.PI, 0); ctx.fill();
    ctx.fillRect(2, -17, 11, 3);
    // göz
    ctx.fillStyle = '#1f2937';
    ctx.beginPath(); ctx.arc(4, -14, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawEnemy(e) {
    // KRİTİK: x dünya konumundan ekrana çevrilip çizime uygulanmalı
    const x = e.x - state.camera;
    const bob = e.onGround ? Math.sin(animTime * 8 + e.phase) * 1.5 : 0;
    const y = e.y + bob;
    const male = e.name === 'Mikail Abi';
    const longHair = e.name === 'Aycan Hanım';
    const glasses = e.name === 'Esin Hanım';
    const running = Math.abs(e.vx) > 5 && e.onGround;
    const swing = Math.sin(animTime * 10 + e.phase) * (running ? 6 : 1.2);
    const skin = '#f2b07d';

    ctx.save();
    ctx.translate(x, 0);
    if (e.facing < 0) { ctx.translate(28, 0); ctx.scale(-1, 1); }

    if (e.pursuer) {
      ctx.fillStyle = 'rgba(239,68,68,0.22)';
      ctx.beginPath(); ctx.arc(14, y + 14, 22 + Math.sin(animTime * 6) * 2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(14, e.y + 32, 15, 4, 0, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(10, y + 26); ctx.lineTo(9 + swing, y + 32); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(18, y + 26); ctx.lineTo(19 - swing, y + 32); ctx.stroke();
    if (running) {
      ctx.fillStyle = 'rgba(180,180,180,0.55)';
      ctx.beginPath(); ctx.ellipse(8 - swing, y + 32, 4, 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(20 + swing, y + 32, 4, 2, 0, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = e.color;
    ctx.beginPath(); ctx.ellipse(14, y + 21, 12, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(9, y + 16); ctx.lineTo(14, y + 21); ctx.lineTo(19, y + 16);
    ctx.closePath(); ctx.fill();
    if (male) {
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath();
      ctx.moveTo(14, y + 20); ctx.lineTo(12, y + 28); ctx.lineTo(14, y + 26); ctx.lineTo(16, y + 28);
      ctx.closePath(); ctx.fill();
    }

    ctx.strokeStyle = e.color;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(5, y + 18); ctx.lineTo(2 - swing * 1.3, y + 25); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(23, y + 18); ctx.lineTo(26 + swing * 1.3, y + 25); ctx.stroke();

    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(14, y + 8, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f1d10';
    if (longHair) {
      ctx.beginPath(); ctx.ellipse(14, y + 5, 10, 10, 0, Math.PI, 0); ctx.fill();
      ctx.fillRect(4, y + 5, 3, 13);
      ctx.fillRect(21, y + 5, 3, 13);
    } else if (male) {
      ctx.beginPath(); ctx.arc(14, y + 6, 9, Math.PI, 0); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(14, y + 5, 9, Math.PI, 0); ctx.fill();
      ctx.beginPath(); ctx.arc(22, y + 3, 4, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(11, y + 8, 2.8, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(17, y + 8, 2.8, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath(); ctx.arc(11.5 + swing * 0.1, y + 8, 1.4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(17.5 + swing * 0.1, y + 8, 1.4, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = '#3f1d10';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(8, y + 3.5); ctx.lineTo(13, y + 5.5);
    ctx.moveTo(20, y + 3.5); ctx.lineTo(15, y + 5.5);
    ctx.stroke();
    if (glasses) {
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(11, y + 8, 3.6, 0, Math.PI * 2);
      ctx.arc(17, y + 8, 3.6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = '#9a4a22';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(11, y + 14);
    ctx.quadraticCurveTo(14, y + 12.5, 17, y + 14);
    ctx.stroke();
    ctx.restore();

    // İsim etiketi aynalanmadan, doğru yönde çizilir
    ctx.save();
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    const tw = ((ctx.measureText && ctx.measureText(e.name)) || {}).width || e.name.length * 6;
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(x + 14 - tw / 2 - 4, y - 21, tw + 8, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(e.name, x + 14, y - 11);
    if (e.pursuer) {
      ctx.fillStyle = '#fca5a5';
      ctx.font = 'bold 9px sans-serif';
      ctx.fillText('PEŞİNDE!', x + 14, y - 24);
    }
    if (e.slow > 0) {
      ctx.font = '14px sans-serif';
      ctx.fillText('🐌', x + 34, y - 21);
    }
    ctx.restore();
  }

  function draw() {
    const s = state;
    const g = groundY();
    const cam = s.camera;

    const theme = (CHAPTERS[currentChapter - 1] || CHAPTERS[0]).sky;
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, theme[0]);
    sky.addColorStop(1, theme[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // bulutlar
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 5; i++) {
      let cx = i * 260 + 60 - (cam * 0.2) % (LEVEL.width);
      cx = ((cx % (W + 300)) + (W + 300)) % (W + 300) - 150;
      ctx.beginPath();
      ctx.ellipse(cx, 60, 38, 14, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 26, 55, 28, 17, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Arka planda EPSA logosu (yavaş paralaks)
    let lx = W * 0.72 - (cam * 0.12) % (LEVEL.width);
    lx = ((lx % (W + 400)) + (W + 400)) % (W + 400) - 200;
    drawEpsaLogo(lx, 100, 0.5, 0.22);

    // zeminler
    for (const b of LEVEL.ground) {
      const x = b.x - cam;
      if (x + b.w < 0 || x > W) continue;
      ctx.fillStyle = '#92400e';
      ctx.fillRect(x, g, b.w, H - g);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(x, g, b.w, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      for (let bx = x + 10; bx < x + b.w; bx += 26) ctx.fillRect(bx, g + 18, 12, 6);
    }

    // platformlar
    for (const p of LEVEL.platforms) {
      const x = p.x - cam;
      if (x + p.w < 0 || x > W) continue;
      ctx.fillStyle = '#166534';
      const py = g - p.above;
      ctx.fillRect(x, py, p.w, 16);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(x, py, p.w, 4);
    }

    // Ödüller: rozetler ve elmaslar
    ctx.textBaseline = 'alphabetic';
    for (const c of s.coins) {
      if (c.got) continue;
      const x = c.x - cam;
      if (x < -30 || x > W + 30) continue;
      const gem = c.type === 'gem';
      const bob = Math.sin(animTime * 4 + c.x) * 3;
      ctx.font = (gem ? 26 : 20) + 'px sans-serif';
      ctx.fillText(gem ? '💎' : '💰', x, c.y + 16 + bob);
    }

    // bayrak
    const gx = LEVEL.goalX - cam;
    if (gx > -60 && gx < W + 60) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(gx, g - 110, 4, 110);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(gx + 4, g - 108);
      ctx.lineTo(gx + 50, g - 96);
      ctx.lineTo(gx + 4, g - 84);
      ctx.closePath();
      ctx.fill();
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.fillText('ÇIKIŞ', gx + 8, g - 116);
    }

    // Çuval tuzakları — şık etiketli kumaş çuvallar
    for (const bag of s.sacks) {
      const x = bag.x - cam;
      if (x < -70 || x > W + 70) continue;
      const color = bag.label === 'BUDA100' ? '#f59e0b'
        : bag.label === 'BUDA200' ? '#a855f7' : '#0ea5e9';
      ctx.save();
      // nabız gibi atan renk halkası
      ctx.globalAlpha = 0.16 + Math.sin(animTime * 3 + bag.x) * 0.06;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(x + 19, bag.y + 20, 32, 30, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      // zemin gölgesi
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath(); ctx.ellipse(x + 19, bag.y + 36, 20, 5, 0, 0, Math.PI * 2); ctx.fill();
      // kumaş gövde
      const bgrad = ctx.createLinearGradient(x, bag.y, x + 38, bag.y + 36);
      bgrad.addColorStop(0, '#b45309');
      bgrad.addColorStop(1, '#78350f');
      ctx.fillStyle = bgrad;
      ctx.beginPath();
      ctx.moveTo(x + 7, bag.y + 8);
      ctx.quadraticCurveTo(x - 1, bag.y + 17, x + 4, bag.y + 32);
      ctx.quadraticCurveTo(x + 19, bag.y + 40, x + 34, bag.y + 32);
      ctx.quadraticCurveTo(x + 39, bag.y + 17, x + 31, bag.y + 8);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + 8, bag.y + 29); ctx.lineTo(x + 30, bag.y + 29); ctx.stroke();
      // bağlanan ağız
      ctx.fillStyle = '#d97706';
      ctx.fillRect(x + 11, bag.y + 2, 16, 8);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + 11, bag.y + 5); ctx.lineTo(x + 27, bag.y + 5); ctx.stroke();
      // etiket plakası
      ctx.fillStyle = '#fffbeb';
      rr(x + 1, bag.y + 15, 36, 14, 3);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = 'bold 8px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(bag.label, x + 19, bag.y + 22.5);
      ctx.restore();
    }
    ctx.textBaseline = 'alphabetic';

    for (const e of s.enemies) if (!e.dead && e.x - cam > -60 && e.x - cam < W + 60) drawEnemy(e);

    // Ekran dışındaki canavarlar için kenar uyarıları
    ctx.font = 'bold 10px sans-serif';
    ctx.textBaseline = 'alphabetic';
    for (const e of s.enemies) {
      if (e.dead) continue;
      const sx = e.x - cam;
      if (sx < -20 && sx > -900) {
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(4, g - 74, 104, 18);
        ctx.fillStyle = '#fecaca';
        ctx.textAlign = 'left';
        ctx.fillText('◀ ' + e.name, 8, g - 61);
      } else if (sx > W + 20 && sx < W + 900) {
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(W - 108, g - 74, 104, 18);
        ctx.fillStyle = '#fecaca';
        ctx.textAlign = 'left';
        ctx.fillText(e.name + ' ▶', W - 104, g - 61);
      }
    }
    ctx.textAlign = 'left';

    if (s.invuln <= 0 || Math.floor(animTime * 12) % 2 === 0) {
      drawHero(s.x - cam, s.y);
    }
    if (s.slow > 0) {
      ctx.font = '18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🐌', s.x - cam + PW / 2, s.y - 8);
    }

    ctx.textAlign = 'left';
    s.floaters.forEach((f) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.font = 'bold 14px sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3;
      const fx = f.x - cam;
      ctx.strokeText(f.text, fx, f.y);
      ctx.fillText(f.text, fx, f.y);
      ctx.restore();
    });
  }

  /* ---------- Bölümler ve sıralama ---------- */
  function renderChapters() {
    const box = $('epsaChapters');
    if (!box) return;
    box.innerHTML = '';
    CHAPTERS.forEach((c, i) => {
      const lvl = i + 1;
      const locked = lvl > progress.chapter;
      const row = document.createElement('div');
      row.className = 'epsa-chapter-row' + (locked ? ' locked' : '');
      const num = document.createElement('span');
      num.textContent = locked ? '🔒' : lvl;
      const nm = document.createElement('strong');
      nm.textContent = c.badge + ' · ' + c.name;
      const btn = document.createElement('button');
      btn.textContent = locked ? 'Kilitli' : 'Oyna';
      btn.disabled = locked;
      if (!locked) btn.addEventListener('click', () => start(lvl));
      row.append(num, nm, btn);
      box.appendChild(row);
    });
    $('epsaUser').textContent = token
      ? '✅ Giriş yapıldı — ilerlemen tüm cihazlarda saklanıyor.'
      : 'Giriş yapmazsan ilerlemen sadece bu cihazda tutulur.';
  }

  async function loadStart() {
    if (!token) {
      try {
        const saved = JSON.parse(localStorage.getItem('epsa_progress') || 'null');
        if (saved) progress = { ...progress, ...saved };
      } catch (e) { /* bozuk kayıt */ }
    } else {
      try {
        const d = await api('/api/epsa/progress');
        progress = { chapter: d.chapter, best: d.best, total: d.total };
      } catch (e) { /* giriş geçersiz olabilir */ }
    }
    renderChapters();
    const box = $('epsaLeaders');
    if (!box) return;
    box.innerHTML = '';
    try {
      const d = await api('/api/epsa/leaders');
      d.leaders.forEach((u, i) => {
        const row = document.createElement('div');
        row.className = 'epsa-leader-row';
        const a = document.createElement('span'); a.textContent = '#' + (i + 1);
        const b = document.createElement('span'); b.textContent = u.username;
        const c = document.createElement('span');
        c.textContent = (u.epsa_chapter - 1) + ' bölüm · ' + u.epsa_best + ' puan';
        row.append(a, b, c);
        box.appendChild(row);
      });
    } catch (e) { /* sıralama yüklenemedi */ }
  }

  /* ---------- Girdi ---------- */
  window.addEventListener('keydown', (e) => {
    if (!screens.game.classList.contains('active')) return;
    if (e.code === 'ArrowLeft') { keys.left = true; e.preventDefault(); }
    if (e.code === 'ArrowRight') { keys.right = true; e.preventDefault(); }
    if (e.code === 'ArrowUp' || e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) jump();
    }
    if (e.code === 'Escape') {
      paused = !paused;
      $('epsaPauseBox').hidden = !paused;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft') keys.left = false;
    if (e.code === 'ArrowRight') keys.right = false;
  });
  window.addEventListener('blur', () => { keys.left = false; keys.right = false; });

  function pad(id, key, isJump) {
    const el = $(id);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (isJump) jump(); else keys[key] = true;
    });
    const off = () => { if (!isJump) keys[key] = false; };
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
  }
  pad('epsaLeft', 'left', false);
  pad('epsaRight', 'right', false);
  pad('epsaJump', 'jump', true);

  // Ekran kaydırma: yukarı kaydır / dokun = zıpla, sağa-sola kaydır = koş
  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touchStart = { x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!touchStart) return;
    const dx = e.clientX - touchStart.x;
    const dy = e.clientY - touchStart.y;
    touchStart = null;
    if (dy < -30 && Math.abs(dy) > Math.abs(dx)) jump();
    else if (Math.abs(dx) > 30) { swipeDir = dx > 0 ? 1 : -1; swipeTimer = 0.5; }
    else jump();
  });
  canvas.addEventListener('pointercancel', () => { touchStart = null; });

  $('epsaAutoBtn').addEventListener('click', () => {
    autoRun = !autoRun;
    $('epsaAutoBtn').textContent = autoRun ? '✅ Oto Koşu' : '▶️ Oto Koşu';
  });
  $('epsaStartBtn').addEventListener('click', () => start(progress.chapter));
  $('epsaRetryBtn').addEventListener('click', () => start(currentChapter));
  $('epsaNextBtn').addEventListener('click', () => start(Math.min(5, currentChapter + 1)));
  $('epsaPauseBtn').addEventListener('click', () => {
    paused = !paused;
    $('epsaPauseBox').hidden = !paused;
  });
  $('epsaResumeBtn').addEventListener('click', () => {
    paused = false;
    $('epsaPauseBox').hidden = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state && !state.finished && !paused) {
      paused = true;
      $('epsaPauseBox').hidden = false;
    }
  });

  // Uzun basışta metin seçimi / seçim menüsü çıkmasın
  ['contextmenu', 'selectstart', 'dragstart'].forEach((evt) => {
    document.addEventListener(evt, (e) => e.preventDefault());
  });

  loadStart();
})();
