# TheAvatar

**Turn a webcam into a live 3D character for personal streams, recordings, and video calls.** Choose Orbit, Miso, or Pip and animate the avatar with your face and body. The studio runs locally in your browser and uses your camera alone for lip sync.

[Quick start](#quick-start) · [Calibration](#calibrate-your-avatar) · [OBS and video calls](#obs-and-video-calls) · [License](#license)

![Pip in the Orbit studio with controls for the eyes, mouth, shell, and accents](docs/images/studio.png)

## Meet the avatars

| Avatar | Design |
| --- | --- |
| **Orbit** | Angular visor, amber eyes, and armored shoulders |
| **Miso** | Cream shell, peach ear pads, and a green sprout |
| **Pip** | Rounded ear fins, a blue shell, and a dark face panel |

All three track head turns, gaze, blinks, brows, and mouth movement. The preview shows each avatar at rest, forming **U** and **O**, then smirking to each side.

![Orbit, Miso, and Pip showing five expressions each](docs/images/expressions.png)

## Quick start

You need a webcam, [Node.js with npm](https://nodejs.org/), and a desktop browser with WebGL 2. Chrome and Edge are recommended. The Windows launchers handle installation. The first run needs internet access to download dependencies and the MediaPipe models.

**Windows** — Download and extract the [repository ZIP](https://github.com/ai-avinashkp/TheAvatar/archive/refs/heads/main.zip), then double-click **Start Orbit.cmd**. Keep the terminal open while using the studio.

**From a terminal** — Run these commands in order.

```sh
git clone https://github.com/ai-avinashkp/TheAvatar.git
cd TheAvatar
npm ci --ignore-scripts
npm run models
npm start
```

Open [Orbit Studio](http://127.0.0.1:5173/) and select your physical webcam. Click **Start camera** and allow camera access. After setup, use `npm start` to launch again. Press **Ctrl+C** in the terminal to stop the server.

## Calibrate your avatar

1. Face the camera in even light. Relax your lips, keep both eyes open, and click **Set neutral**.
2. Choose **Quick · 4 s** and say “ah, ee, oo” twice. For finer control over rounded vowels, closed lips, and quiet speech, choose **Detailed · 23 s** and follow the prompts.
3. Hold a broad smile and click **Set smile**. Try “well, you, go” softly, then repeat “pa, ba” quickly.
4. Click **Save fit** to reuse your measurements in this browser. Use **Forget fit** to delete the saved copy.

If small movements are hard to see, enable **Emphasize small movements** or increase **Quiet speech boost**. **Opening** scales the full range. If the mouth moves at rest, repeat **Set neutral** and recalibrate.

## Compare face tracking modes

Use **Face tracking** below **Start camera** to switch while the camera is running. Both modes use the same neutral pose and speech calibration.

| Mode | How it works |
| --- | --- |
| **Standard** (default) | Uses the original MediaPipe landmarks and expression scores. |
| **Enhanced** (experimental) | Also compares small image patches around the lips and eyelids in a separate worker. It normalizes brightness and contrast and uses relative movement to reduce the effect of head translation. |

Enhanced mode uses a correction only when the local movement agrees with the tracker and arrives in time. Late or ambiguous measurements are skipped. If the average face result time exceeds 55 ms, Enhanced temporarily uses Standard processing. It resumes at 40 ms or below. Calibration always uses the original measurements. Switching back to Standard stops the extra worker.

For a comparison, keep the same lighting and calibration, pause with relaxed lips, then repeat “pa, ba, you, go” softly in each mode. Watch for unwanted motion at rest and missed closures. Compare the face result time and fps in the preview. The separate **Parallel processing** readout measures worker time and how many frames matched in time. It does not measure accuracy or extra end-to-end delay.

## Full-body tracking

Open **Customize avatar** and enable **Full body with tracking**. Choose **Upper body** for seated calls or **Full body** when the camera can see your feet. If speech starts to lag, try **Eco** or return to head-only mode.

![Miso in full-body preview with tracking enabled](docs/images/body.png)

Press **F** or double-click the preview to hide the controls. Press **Esc** to bring them back. You can also load a self-contained VRM avatar or use a portrait you have permission to use.

## OBS and video calls

On Windows, install [OBS Studio](https://obsproject.com/) in its default location and launch **Start Orbit OBS.cmd**. The launcher creates a separate **Orbit Avatar** scene collection and starts the virtual camera.

1. The OBS launcher sends the robot preview automatically. Select your physical webcam in Orbit and click **Start camera** to animate it. If you opened Orbit separately, click **Send avatar to OBS**.
2. If OBS was already open, select **Scene Collection → Orbit Avatar** and click **Start Virtual Camera**. Check the program preview before going live.
3. In Google Meet or another video app, select **OBS Virtual Camera** as the camera. Select your microphone separately.

If the preview is black and the **Sources** list is empty, close OBS and run **Start Orbit OBS.cmd** again. The launcher backs up the empty collection and restores the **Orbit output** browser source. Leave this source in place. The physical webcam belongs in Orbit's video input.

If **Orbit output** is hidden, click its eye icon in OBS. If you added other sources or selected another program scene, the launcher leaves your configuration alone. Open **Start Orbit.cmd**, enable **Send avatar to OBS**, then check the OBS program preview before starting the virtual camera. Only one studio window sends output at a time.

![Miso received by Chrome through OBS Virtual Camera without the studio controls](docs/images/obs-camera.png)

For a manual setup, add a Browser Source in OBS with URL `http://127.0.0.1:5173/obs.html` and dimensions **1280 × 720**. Keep the studio visible so the browser continues rendering. If the output is blank, check that **Send avatar to OBS** is active and refresh the browser source. See the [OBS Virtual Camera guide](https://obsproject.com/kb/virtual-camera-guide).

## Privacy and performance

- MediaPipe processes camera frames locally. The studio does not request microphone access.
- Appearance preferences and saved calibration measurements stay in browser storage. Saved fits contain facial measurements, not images.
- OBS output sends rendered avatar frames to local viewers on the loopback address. Click **Stop OBS output** to end the feed and **Stop camera** to release the webcam.
- The timing counter measures the interval from the browser video callback to the tracking result. Camera exposure, rendering, OBS, and network delay are outside that measurement.

## Development

The studio uses JavaScript, Three.js, MediaPipe, and three-vrm. To run the tests after installing dependencies, install desktop Chrome and run the following commands.

```sh
node download.mjs --tests
npm test
```

The browser tests use image fixtures and simulated movement. They cover calibration, lip shapes, tracking, and the local OBS output page without opening a hardware camera.

## License

Copyright (c) 2026 Avinash Kumar Prajapati

Free for personal, noncommercial streaming and recording with attribution under [CC BY-NC-ND 4.0](LICENSE.md). Commercial use and sharing modified versions or derivatives are prohibited. See the [credit example](LICENSE.md#how-to-give-credit) and [official legal text](https://creativecommons.org/licenses/by-nc-nd/4.0/legalcode.en).
