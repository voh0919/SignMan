/* ==========================================================================
   SignMan: game logic
   Detection (model.js) calls SignMan.setDetected(letter, confidence),
   SignMan.setStability(frames) and SignMan.drawHand(keypoints, w, h).
   A guess is made by locking in the detected letter, clicking a key,
   or typing on the keyboard.
   ========================================================================== */

(() => {
  const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('');
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = (n) => String(n).padStart(2, '0');

  // Every (hint, word) pair, dealt from a shuffled deck so no word repeats
  // until the whole bank has been played.
  const BANK = Object.entries(window.SIGNMAN_WORDS).flatMap(([hint, words]) => words.map((word) => ({ hint, word })));
  let deck = [];
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  const $ = (id) => document.getElementById(id);
  const wordEl = $('word');
  const keyboardEl = $('keyboard');
  const livesEl = $('lives');
  const toastEl = $('toast');
  const dialog = $('result-dialog');
  const guessBtn = $('guess');
  const lockLetter = $('lock-letter');
  const detectedEl = $('detected');
  const figureParts = document.querySelectorAll('.figure-part');
  const MAX_WRONG = figureParts.length;

  const state = { word: '', hint: '', correct: new Set(), wrong: new Set(), over: false, detected: '', wins: 0, losses: 0 };

  /* ---------- Setup ---------- */

  const keys = {};
  ALPHABET.forEach((ch) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'key';
    b.textContent = ch;
    b.setAttribute('aria-label', `Guess ${ch.toUpperCase()}`);
    b.addEventListener('click', () => guess(ch, b));
    keyboardEl.appendChild(b);
    keys[ch] = b;
  });

  for (let i = 0; i < MAX_WRONG; i++) {
    const seg = document.createElement('span');
    seg.className = 'life';
    livesEl.appendChild(seg);
  }

  // Live clock in the top bar
  const tick = () => { const d = new Date(); $('clock').textContent = [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(':'); };
  tick();
  setInterval(tick, 1000);

  /* ---------- Rendering ---------- */

  let slots = [];
  // Scale the headline so the whole word fits on one line.
  function fitWord() {
    const n = state.word.length || 6;
    const avail = wordEl.clientWidth || 800;
    wordEl.style.setProperty('--fs', `${Math.max(24, Math.min(112, Math.floor(avail / (n * 0.97 + 0.5))))}px`);
  }
  addEventListener('resize', fitWord);

  function buildWord() {
    wordEl.innerHTML = '';
    slots = [...state.word].map((ch, i) => {
      const s = document.createElement('span');
      s.className = 'cell';
      s.innerHTML = `<span class="ch">${ch}</span><span class="rule"></span><span class="idx">${pad(i + 1)}</span>`;
      wordEl.appendChild(s);
      return s;
    });
    const dot = document.createElement('span');
    dot.className = 'stop';
    dot.textContent = '.';
    wordEl.appendChild(dot);
    $('len').textContent = pad(state.word.length);
    fitWord();
  }

  function renderWord(revealAll = false) {
    [...state.word].forEach((ch, i) => {
      const s = slots[i];
      const hit = state.correct.has(ch);
      if (hit && !s.dataset.flying) s.classList.add('revealed');
      s.classList.toggle('missed', revealAll && !hit);
    });
    wordEl.setAttribute('aria-label', `Hidden word, ${state.word.length} letters: ` +
      [...state.word].map((c) => (state.correct.has(c) || revealAll ? c : 'blank')).join(' '));
  }

  function renderLives() {
    const misses = state.wrong.size;
    const left = MAX_WRONG - misses;
    [...livesEl.children].forEach((el, i) => el.classList.toggle('lost', i >= left));
    livesEl.setAttribute('aria-label', `${left} guess${left === 1 ? '' : 'es'} left`);
    $('left').textContent = pad(left);
    $('miss-label').textContent = `${pad(misses)} MISS${misses === 1 ? '' : 'ES'}`;
    figureParts.forEach((part, i) => part.classList.toggle('shown', i < misses));
  }

  function renderKeys() {
    ALPHABET.forEach((ch) => {
      const k = keys[ch];
      k.classList.toggle('correct', state.correct.has(ch));
      k.classList.toggle('wrong', state.wrong.has(ch));
      k.disabled = state.correct.has(ch) || state.wrong.has(ch) || state.over;
    });
  }

  function renderLockIn() {
    const l = state.detected;
    guessBtn.disabled = !(l && !state.over && !state.correct.has(l) && !state.wrong.has(l));
    lockLetter.textContent = l ? l.toUpperCase() : '?';
  }

  function render() {
    renderWord(state.over);
    renderLives();
    renderKeys();
    renderLockIn();
  }

  /* ---------- Motion ---------- */

  // A copy of the guessed letter flies from its source into each matching slot.
  function flyTo(letter, fromEl, indices) {
    if (RM || !fromEl) return Promise.resolve();
    const from = fromEl.getBoundingClientRect();
    return Promise.all(indices.map((i, n) => {
      const slot = slots[i];
      slot.dataset.flying = '1';
      const to = slot.querySelector('.ch').getBoundingClientRect();
      const g = document.createElement('div');
      g.className = 'flyer x';
      g.textContent = letter;
      Object.assign(g.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, fontSize: getComputedStyle(wordEl).fontSize });
      document.body.appendChild(g);
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      const s = Math.max(0.3, Math.min(1.4, from.height / to.height));
      const a = g.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0 },
        { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 1, offset: 0.1 },
        { transform: `translate(${dx * 0.12}px, ${dy * 0.12}px) scale(1.06)`, offset: 0.72 },
        { transform: 'none', opacity: 1 },
      ], { duration: 640, delay: n * 80, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' });
      return a.finished.catch(() => {}).then(() => {
        g.remove();
        delete slot.dataset.flying;
        slot.classList.add('revealed');
      });
    }));
  }

  function glitch(el) {
    if (RM || !el) return;
    el.classList.remove('glitch');
    void el.offsetWidth;
    el.classList.add('glitch');
  }

  /* ---------- Game flow ---------- */

  function newGame() {
    if (!deck.length) deck = shuffle(BANK.slice());
    let next = deck.pop();
    if (next.word === state.word && deck.length) { deck.unshift(next); next = deck.pop(); }
    state.word = next.word;
    state.hint = next.hint;
    $('hint-text').textContent = next.hint;
    state.correct.clear();
    state.wrong.clear();
    state.over = false;
    if (dialog.open) dialog.close();
    buildWord();
    render();
  }

  function guess(letter, sourceEl) {
    if (state.over || !letter) return;
    letter = letter.toLowerCase();
    if (!/^[a-z]$/.test(letter)) return;

    if (state.correct.has(letter) || state.wrong.has(letter)) {
      toast(`ALREADY TRIED ${letter.toUpperCase()}`);
      return;
    }

    let landing = Promise.resolve();
    if (state.word.includes(letter)) {
      state.correct.add(letter);
      const idx = [...state.word].flatMap((c, i) => (c === letter ? [i] : []));
      landing = flyTo(letter, sourceEl || keys[letter], idx);
    } else {
      state.wrong.add(letter);
      toast(`NO ${letter.toUpperCase()} IN THIS WORD`, true);
      glitch(livesEl);
    }

    const won = [...state.word].every((c) => state.correct.has(c));
    const lost = state.wrong.size >= MAX_WRONG;
    if (won || lost) state.over = true;
    render();

    if (won) landing.then(() => finish(true));
    else if (lost) finish(false);
  }

  function finish(won) {
    if (won) state.wins++;
    else state.losses++;
    $('wins').textContent = pad(state.wins);
    $('losses').textContent = pad(state.losses);
    toastEl.classList.remove('show');
    $('result-word').innerHTML = [...state.word].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('');
    $('result-tag').textContent = won ? 'ROUND_COMPLETE' : 'ROUND_FAILED';
    $('result-title').textContent = won ? 'SOLVED.' : 'OUT OF GUESSES.';
    $('result-message').textContent = won ? `${state.hint}. ${pad(state.wins)} solved so far.` : `${state.hint}. Try the next one.`;
    dialog.classList.toggle('lost', !won);
    setTimeout(() => dialog.showModal(), won ? 350 : 800);
  }

  let toastTimer;
  function toast(msg, bad = false) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('bad', bad);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  /* ---------- Detection hooks (called by model.js) ---------- */

  let lastLetter = '';
  function setDetected(letter, confidence = 0) {
    state.detected = letter || '';
    detectedEl.textContent = letter ? letter.toUpperCase() : '?';
    detectedEl.classList.toggle('active', !!letter);
    if (letter && letter !== lastLetter) glitch(detectedEl);
    lastLetter = letter || '';
    $('confidence-bar').style.width = `${Math.round(confidence * 100)}%`;
    $('confidence-text').textContent = letter ? `${(confidence * 100).toFixed(1)}%` : '—';
    renderLockIn();
  }

  function setStability(frames) {
    $('stable').textContent = pad(frames || 0);
  }

  // Draws the 21 tracked hand points over the video.
  const canvas = $('handCanvas');
  const ctx = canvas.getContext('2d');
  const feed = canvas.parentElement;
  const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
  function drawHand(points, w, h) {
    if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    feed.classList.toggle('has-hand', !!points);
    $('landmarks').textContent = points ? '21' : '00';
    if (!points) return;
    const u = Math.max(canvas.width, canvas.height) / 640;
    ctx.strokeStyle = '#16171A';
    ctx.lineWidth = 2.5 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of BONES) { ctx.moveTo(points[a].x, points[a].y); ctx.lineTo(points[b].x, points[b].y); }
    ctx.stroke();
    for (const p of points) {
      ctx.fillStyle = '#fff'; ctx.fillRect(p.x - 5 * u, p.y - 5 * u, 10 * u, 10 * u);
      ctx.fillStyle = '#1F3BFF'; ctx.fillRect(p.x - 3.5 * u, p.y - 3.5 * u, 7 * u, 7 * u);
    }
  }

  /* ---------- Events ---------- */

  guessBtn.addEventListener('click', () => guess(state.detected, detectedEl));
  $('play-button').addEventListener('click', newGame);
  $('new-word').addEventListener('click', newGame);

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (dialog.open) {
      if (e.key === 'Enter') { e.preventDefault(); newGame(); }
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      if (document.activeElement && /^(BUTTON|A)$/.test(document.activeElement.tagName)) return;
      e.preventDefault();
      guess(state.detected, detectedEl);
    } else if (/^[a-z]$/i.test(e.key)) {
      guess(e.key, keys[e.key.toLowerCase()]);
    }
  });

  // After a mouse/touch click, drop focus so Space goes back to Lock in.
  document.addEventListener('click', (e) => {
    if (e.detail > 0) {
      const btn = e.target.closest('button');
      if (btn) btn.blur();
    }
  });

  window.SignMan = { setDetected, setStability, drawHand, guess, newGame };

  newGame();
})();
