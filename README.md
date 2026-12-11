# Signal Studio
### Multilingual Voice Video Studio

**Speak it. Screen it.** Turn a short transcript into a narrated video and export an MP4 with a separate WebVTT caption track. Signal Studio is a standalone, voice-first companion to the [multilingual text-to-video and action recognition project](https://github.com/yeshwanthreddyar/An-Integrated-Pipeline-for-Automated-Multilingual-Video-Generation-with-Semantic-Action-Recognition). It does not require that repository or its generation credentials.

Signal Studio uses an original full-screen tower: Arrival, Compose, and Screening. It can assemble existing footage or generate new moving frames locally with the optional Wan video model.

## Status and limits

This is a local portfolio prototype, not a production voice agent. Tamil and Telugu neural previews and MP4 exports were tested end to end; other languages use standard synthesized speech. Wan can generate a short clip from a prompt, but it may get the requested action or scene wrong. It does not silently replace generated video with stock footage. The default quality profile creates about 1.6 seconds of new footage, which can repeat to fit narration.

## Languages

**14 Indian languages plus English:** Assamese, Bengali, Gujarati, Hindi, Kannada, Konkani, Malayalam, Marathi, Nepali, Odia, Punjabi, Tamil, Telugu, and Urdu. Microphone mode requests the selected locale in Script mode and English in Translate mode. Speech recognition availability depends on the browser and language; typed scripts work for all 15.

## Try it

1. Choose **Sample narration** and pick a language.
2. Set the video source to **Use sample footage**, pick **Bengaluru rain**, **Solar flare**, or **Ocean waves**, then select **Render video**.
3. Play the clip, read the narration transcript, or download the MP4 and WebVTT. The captions are separate from the downloaded MP4.

| Source mode | Behavior |
| --- | --- |
| Sample narration | Render a built-in sample in each output language. No model or microphone needed. |
| Write in output language | Paste your own script; the selected voice reads it as written. |
| Translate from English | Translate a typed or transcribed English prompt with an optional local Ollama model, then synthesize and render. English output needs no model. |

**Speak** uses Web Speech where the browser supports the chosen locale. The transcript is editable before rendering. Browsers can send microphone audio to their speech provider; this Python app itself receives text, not a microphone recording. Skip microphone mode to keep typed inputs and rendered outputs local (with optional loopback Ollama).

## Run locally

Install **Python 3.10+**. The requirements include project-local builds of FFmpeg and eSpeak NG for supported systems. No system-wide installation is needed on standard Windows x64. The project can also use a full [FFmpeg](https://ffmpeg.org/download.html) and [eSpeak NG](https://github.com/espeak-ng/espeak-ng) installation from PATH.

**Windows PowerShell**

Quick start: run `.\Start-VoiceStudio.ps1` from the project folder. It creates a project-only virtual environment. Manual commands:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe studio.py
```

**Linux or macOS**

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python studio.py
```

Open **http://127.0.0.1:8026/**. If your platform has no loader wheel, install Pillow and the standalone eSpeak NG binary instead. If neither eSpeak option is available, FFmpeg builds with Flite can render English only.

### Optional: translate a new prompt

Start [Ollama](https://docs.ollama.com/) and pull an installed multilingual model you want to use. In the same terminal that starts Studio, set `STUDIO_OLLAMA_MODEL` to the model name shown by `ollama list`:

```powershell
$env:STUDIO_OLLAMA_MODEL = "YOUR_INSTALLED_MODEL"
.\.venv\Scripts\python.exe studio.py
```

On Linux/macOS: `STUDIO_OLLAMA_MODEL=YOUR_INSTALLED_MODEL .venv/bin/python studio.py`. Use **Translate from English**, select **Preview translation**, then inspect or edit the text before selecting **Render video**. Translation quality depends on the model. TranslateGemma 4B is configured for this local Windows project; Konkani still supports typed narration and built-in samples but not automatic translation with this model. Timeout and wrong-script responses are surfaced rather than silently relabeled.

## How it works

```text
Browser speech / typed script
      -> optional translation (local Ollama)
      -> local neural narration (Tamil/Telugu) or eSpeak NG
      -> Wan-generated, sample, or user-supplied clip + FFmpeg composition
      -> H.264/AAC MP4 + approximate WebVTT captions
```

- **Browser:** Responsive composer, editable transcription, feedback, and native video preview.
- **Python:** Validates modes, length, and output scripts; runs one render at a time. Translation cannot choose tools or destinations.
- **Media:** Real footage is trimmed or looped to match narration. Choose a built-in sample or upload a local MP4/WebM up to 15 MB. Built-in footage is not generated from your prompt. See [footage credits](footage/CREDITS.md). Captions are divided by script length, not aligned word-by-word. Wan mode uses diffusion; sample and upload modes do not. This standalone studio does not run action recognition.
- **Storage:** The server binds only to loopback. Final clips, poster frames, and captions stay in the gitignored `.renders/` directory. Intermediate audio and input text files are removed after rendering. Delete `.renders/` when you no longer need the outputs. This prototype is not designed for public hosting.
- **Voice:** eSpeak NG is lightweight and offline, with a synthetic sound. Real microphone capture depends on the browser and permission.

## Verify

```sh
python -m unittest discover -s tests -v
```

Tests check input validation, Ollama request shape with a mock, VTT escaping and timing, and real FFmpeg exports through the HTTP API. With eSpeak NG available, the export test checks all 15 languages, including playable audio, H.264 video, captions, and byte ranges.

### Free AI-generated video (Wan 2.1)

**Generate with Wan 2.1** creates new moving frames from the scene prompt. It does not use the stock clips next to it. The renderer requires a local Vulkan runtime and checksum-verified Wan Q4, UMT5 and VAE files in the project model folder. Quality mode (default) renders 25 frames at 384x224 with 26 steps. Fast diagnostic mode is for setup only and can produce distorted footage. If the scene misses the prompt, try a different take or describe one clear action. The app rejects nearly frozen generated output, but only a person can verify the scene meaning; the generated scene is trimmed or looped to fit narration. The app shows a clear not-ready state if the files are missing.

Sources: [Wan 2.1](https://github.com/Wan-Video/Wan2.1), [stable-diffusion.cpp Wan guide](https://github.com/leejet/stable-diffusion.cpp/blob/master/docs/models/wan.md), [Q4 weight conversion and licenses](https://huggingface.co/off-grid-ai/Wan2.1-T2V-1.3B-GGUF). No paid video generation provider is configured.

### Check narration before generating

For a clean Windows setup, install the optional runtime with `.\.venv\Scripts\python.exe -m pip install -r requirements-neural.txt`. The neural weights are separate from the source package. See [offline model setup](OFFLINE-MODELS.md).

Use **Preview voice** to hear the exact audio the next render will use. A preview expires after 15 minutes; preview it again if the script, language or engine changes. The local setup has offline neural voices for [Tamil](https://huggingface.co/facebook/mms-tts-tam) and [Telugu](https://huggingface.co/facebook/mms-tts-tel), using the community [Tamil](https://huggingface.co/naklitechie/mms-tts-ta-ONNX) and [Telugu](https://huggingface.co/naklitechie/mms-tts-te-ONNX) ONNX conversions. These voice weights are licensed CC BY-NC 4.0 for noncommercial use and are not included in the source. Other languages use their standard offline voice. The app does not quietly substitute another language if a neural preview fails.
