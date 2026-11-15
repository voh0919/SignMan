# SignMan

**Hangman, played in American Sign Language.** Fingerspell letters to your webcam and a machine-learning model turns your signs into guesses.

### ▶ [Play SignMan](https://voh0919.github.io/SignMan/)

No install needed: open the link, allow your camera, and start signing.

## How it works

1. **Hand tracking:** [MediaPipe Hands](https://github.com/google/mediapipe) (via TensorFlow.js `hand-pose-detection`) finds 21 keypoints on your hand.
2. **Letter classification:** the x/y coordinates of those keypoints (42 numbers) go into a small PyTorch neural network, exported to ONNX (`models/signman_coordinate_model.onnx`) and run in the browser with `onnxruntime-web`.
3. **Smoothing:** a letter only shows once it's stable over several frames. Press **Space** or **Lock in** to guess it.

Everything runs locally in your browser. No video is uploaded anywhere.

## Playing

- Open `index.html` and press **Play now**, then allow camera access.
- Hold one hand up in good light, sign a letter, and lock it in.
- Six wrong guesses and the game ends.
- **J** and **Z** need motion, so the model doesn't recognize them. Use the on-screen letters or your keyboard for those (or play entirely without a camera).

## Running locally

The camera needs a secure context, so serve the folder rather than opening the file directly:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

It also works as-is on GitHub Pages.

## Project structure

```
index.html      Landing page
game.html       Game screen
style.css       Styles
game.js         Hangman game logic, on-screen keyboard, results
model.js        Webcam, hand tracking and letter prediction
models/
  signman_coordinate_model.onnx   Classifier used by the game (24 letters, A–Y without J)
  onnx_model.onnx                 Earlier model version (not used by the game)
```
