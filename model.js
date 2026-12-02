/* ==========================================================================
   SignMan — webcam + sign detection
   1. MediaPipe Hands finds 21 hand keypoints.
   2. The x/y of each keypoint (42 numbers) go into our ONNX classifier.
   3. The predicted letter is smoothed over recent frames and sent to the game.
   ========================================================================== */

(() => {
  const MODEL_URL = 'models/signman_coordinate_model.onnx';
  const ORT_VERSION = '1.31.1';

  // Output index -> letter (J and Z need motion, so the model doesn't include them)
  const LETTERS = 'abcdefghiklmnopqrstuvwxy'.split('');

  // Smoothing: a letter must win most of the last N frames to be shown
  const WINDOW = 10;
  const MIN_VOTES = 6;

  const $ = (id) => document.getElementById(id);
  const video = $('cameraStream');
  const overlay = $('camera-overlay');
  const overlayText = $('overlay-text');
  const overlaySpinner = $('overlay-spinner');
  const retryBtn = $('retry-camera');
  const statusText = $('status-text');
  const statusDot = $('status-dot');

  let session = null;
  let detector = null;
  let running = false;
  const history = [];

  function setStatus(text, live = false) {
    statusText.textContent = text;
    statusDot.classList.toggle('live', live);
  }

  function showOverlay(text, { spinner = true, retry = false } = {}) {
    overlay.hidden = false;
    overlayText.textContent = text;
    overlaySpinner.hidden = !spinner;
    retryBtn.hidden = !retry;
  }

  function hideOverlay() {
    overlay.hidden = true;
  }

  function softmax(arr) {
    const max = Math.max(...arr);
    const exps = Array.from(arr, (v) => Math.exp(v - max));
    const sum = exps.reduce((a, b) => a + b, 0);
    return exps.map((v) => v / sum);
  }

  async function loadModels() {
    setStatus('Loading model…');
    showOverlay('Loading the sign-language model…');

    ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
    session = await ort.InferenceSession.create(MODEL_URL);

    showOverlay('Loading hand tracking…');
    detector = await handPoseDetection.createDetector(
      handPoseDetection.SupportedModels.MediaPipeHands,
      {
        runtime: 'mediapipe',
        solutionPath: 'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240',
        maxHands: 1,
      }
    );
  }

  async function startCamera() {
    setStatus('Waiting for camera…');
    showOverlay('Please allow camera access so SignMan can see your hand.');

    if (!navigator.mediaDevices?.getUserMedia) {
      throw Object.assign(new Error('Camera not supported'), { name: 'NotSupportedError' });
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    video.srcObject = stream;
    await new Promise((resolve) => {
      if (video.readyState >= 2) resolve();
      else video.addEventListener('loadeddata', resolve, { once: true });
    });
  }

  async function classify(keypoints3D) {
    const input = new Float32Array(42);
    keypoints3D.forEach((kp, i) => {
      input[i * 2] = kp.x;
      input[i * 2 + 1] = kp.y;
    });
    const feeds = { [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 42]) };
    const out = await session.run(feeds);
    const probs = softmax(out[session.outputNames[0]].data);
    let best = 0;
    for (let i = 1; i < probs.length; i++) if (probs[i] > probs[best]) best = i;
    return { letter: LETTERS[best], confidence: probs[best] };
  }

  function smooth(letter) {
    history.push(letter);
    if (history.length > WINDOW) history.shift();
    const counts = {};
    for (const l of history) if (l) counts[l] = (counts[l] || 0) + 1;
    const [top, votes] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0] || [];
    window.SignMan.setStability(votes || 0);
    return votes >= MIN_VOTES ? top : '';
  }

  async function loop() {
    if (!running) return;
    try {
      if (!document.hidden && video.readyState >= 2) {
        const hands = await detector.estimateHands(video, { flipHorizontal: false });
        if (hands.length && hands[0].keypoints3D) {
          window.SignMan.drawHand(hands[0].keypoints, video.videoWidth, video.videoHeight);
          const { letter, confidence } = await classify(hands[0].keypoints3D);
          const stable = smooth(letter);
          window.SignMan.setDetected(stable, stable ? confidence : 0);
          setStatus(stable ? 'Reading' : 'Hold steady', true);
        } else {
          smooth('');
          window.SignMan.drawHand(null, video.videoWidth, video.videoHeight);
          window.SignMan.setDetected('', 0);
          setStatus('Show your hand', true);
        }
      }
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(loop);
  }

  function describeError(err) {
    switch (err?.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'Camera access was blocked. Allow it from the address bar, then try again — or keep playing with the on-screen letters.';
      case 'NotFoundError':
      case 'OverconstrainedError':
        return 'No camera found. You can still play using the on-screen letters or your keyboard.';
      case 'NotReadableError':
        return 'Your camera is being used by another app. Close it and try again.';
      case 'NotSupportedError':
        return 'This browser can’t use the camera. Try Chrome, Edge or Safari over https.';
      default:
        return 'Something went wrong starting sign detection. You can still play with the on-screen letters.';
    }
  }

  async function start() {
    try {
      if (!session || !detector) await loadModels();
      await startCamera();
      hideOverlay();
      setStatus('Show your hand', true);
      running = true;
      loop();
    } catch (err) {
      console.error(err);
      setStatus('Camera off');
      showOverlay(describeError(err), { spinner: false, retry: true });
    }
  }

  retryBtn.addEventListener('click', start);
  start();
})();
