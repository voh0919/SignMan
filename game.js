/* ==========================================================================
   SignMan — game logic
   Detection (model.js) calls SignMan.setDetected(letter, confidence).
   A guess is made by locking in the detected letter, clicking a key,
   or typing on the keyboard.
   ========================================================================== */

(() => {
  const WORDS = [
    'cinderella', 'moana', 'mulan', 'ariel', 'tiana', 'belle', 'merida',
    'elsa', 'aurora', 'scoobydoo', 'shrek', 'dory', 'nemo', 'mickey',
    'simba', 'nala', 'goofy',
  ];
  const ALPHABET = 'abcdefghijklmnopqrstuvwxyz'.split('');

  const $ = (id) => document.getElementById(id);
  const wordEl = $('word');
  const keyboardEl = $('keyboard');
  const livesEl = $('lives');
  const toastEl = $('toast');
  const dialog = $('result-dialog');
  const guessBtn = $('guess');
  const lockLetter = $('lock-letter');
  const detectedEl = $('detected');
  const scoreEl = $('score');
  const figureParts = document.querySelectorAll('.figure-part');
  const MAX_WRONG = figureParts.length;

  const state = {
    word: '',
    correct: new Set(),
    wrong: new Set(),
    over: false,
    detected: '',
    wins: 0,
    losses: 0,
  };

  /* ---------- Setup ---------- */

  const keys = {};
  ALPHABET.forEach((ch) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'key';
    b.textContent = ch;
    b.setAttribute('aria-label', `Guess ${ch.toUpperCase()}`);
    b.addEventListener('click', () => guess(ch));
    keyboardEl.appendChild(b);
    keys[ch] = b;
  });

  for (let i = 0; i < MAX_WRONG; i++) {
    const life = document.createElement('span');
    life.className = 'life';
    livesEl.appendChild(life);
  }

  /* ---------- Rendering ---------- */

  function renderWord(revealAll = false) {
    wordEl.innerHTML = '';
    for (const ch of state.word) {
      const span = document.createElement('span');
      span.className = 'letter';
      if (state.correct.has(ch)) {
        span.textContent = ch;
        span.classList.add('revealed');
      } else if (revealAll) {
        span.textContent = ch;
        span.classList.add('missed');
      }
      wordEl.appendChild(span);
    }
    wordEl.setAttribute(
      'aria-label',
      `Hidden word, ${state.word.length} letters: ` +
        [...state.word].map((c) => (state.correct.has(c) || revealAll ? c : 'blank')).join(' ')
    );
  }

  function renderLives() {
    const left = MAX_WRONG - state.wrong.size;
    [...livesEl.children].forEach((el, i) => el.classList.toggle('lost', i >= left));
    livesEl.setAttribute('aria-label', `${left} guess${left === 1 ? '' : 'es'} left`);
    figureParts.forEach((part, i) => part.classList.toggle('shown', i < state.wrong.size));
  }

  function renderKeys() {
    ALPHABET.forEach((ch) => {
      const k = keys[ch];
      const used = state.correct.has(ch) || state.wrong.has(ch);
      k.classList.toggle('correct', state.correct.has(ch));
      k.classList.toggle('wrong', state.wrong.has(ch));
      k.disabled = used || state.over;
    });
  }

  function renderLockIn() {
    const l = state.detected;
    const usable = l && !state.over && !state.correct.has(l) && !state.wrong.has(l);
    guessBtn.disabled = !usable;
    lockLetter.textContent = l ? `“${l.toUpperCase()}”` : '';
  }

  function renderScore() {
    $('wins').textContent = state.wins;
    $('losses').textContent = state.losses;
  }

  function render() {
    renderWord(state.over);
    renderLives();
    renderKeys();
    renderLockIn();
  }

  /* ---------- Game flow ---------- */

  function newGame() {
    let next;
    do {
      next = WORDS[Math.floor(Math.random() * WORDS.length)];
    } while (WORDS.length > 1 && next === state.word);
    state.word = next;
    state.correct.clear();
    state.wrong.clear();
    state.over = false;
    if (dialog.open) dialog.close();
    render();
  }

  function guess(letter) {
    if (state.over || !letter) return;
    letter = letter.toLowerCase();
    if (!/^[a-z]$/.test(letter)) return;

    if (state.correct.has(letter) || state.wrong.has(letter)) {
      toast(`You already tried “${letter.toUpperCase()}”`);
      return;
    }

    if (state.word.includes(letter)) {
      state.correct.add(letter);
    } else {
      state.wrong.add(letter);
      toast(`No “${letter.toUpperCase()}” in this word`);
    }

    const won = [...state.word].every((c) => state.correct.has(c));
    const lost = state.wrong.size >= MAX_WRONG;
    if (won || lost) state.over = true;
    render();

    if (won) finish(true);
    else if (lost) finish(false);
  }

  function finish(won) {
    if (won) state.wins++;
    else state.losses++;
    renderScore();
    toastEl.classList.remove('show');
    $('result-icon').textContent = won ? '★' : '✕';
    $('result-title').textContent = won ? 'You got it!' : 'Out of guesses';
    $('result-message').innerHTML = `The word was <strong>${state.word}</strong>.`;
    setTimeout(() => dialog.showModal(), won ? 450 : 650);
  }

  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  /* ---------- Detection hook (called by model.js) ---------- */

  function setDetected(letter, confidence = 0) {
    state.detected = letter || '';
    detectedEl.textContent = letter ? letter.toUpperCase() : '?';
    detectedEl.classList.toggle('active', !!letter);
    $('confidence-bar').style.width = `${Math.round(confidence * 100)}%`;
    $('confidence-text').textContent = letter ? `${Math.round(confidence * 100)}%` : '—';
    renderLockIn();
  }

  /* ---------- Events ---------- */

  guessBtn.addEventListener('click', () => guess(state.detected));
  $('play-button').addEventListener('click', newGame);
  $('new-word').addEventListener('click', newGame);

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (dialog.open) {
      if (e.key === 'Enter') { e.preventDefault(); newGame(); }
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      // Don't hijack Enter/Space on focused buttons/links
      if (document.activeElement && /^(BUTTON|A)$/.test(document.activeElement.tagName)) return;
      e.preventDefault();
      guess(state.detected);
    } else if (/^[a-z]$/i.test(e.key)) {
      guess(e.key);
    }
  });

  // After a mouse/touch click, drop focus so Space goes back to "Lock in"
  // (keyboard users keep normal focus behaviour).
  document.addEventListener('click', (e) => {
    if (e.detail > 0) {
      const btn = e.target.closest('button');
      if (btn) btn.blur();
    }
  });

  window.SignMan ={ setDetected, guess, newGame };

  newGame();
})();
