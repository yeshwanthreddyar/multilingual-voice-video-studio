# Optional local models

Your existing Windows project already keeps installed models locally; the source ZIP does not include gigabytes of weights. Preserve existing model folders if upgrading the same local project. The starter binds the app only to the current machine.

## Voice

1. Run Start-VoiceStudio.ps1 at least once to create the virtual environment, then install requirements-neural.txt using that environment.
2. For Tamil, use the [Tamil ONNX conversion](https://huggingface.co/naklitechie/mms-tts-ta-ONNX/tree/0671313e5893e45e13e7dc2941e2b25eec2117fe). For Telugu, use the [Telugu ONNX conversion](https://huggingface.co/naklitechie/mms-tts-te-ONNX/tree/5f2cbb59a19d1db4003a4a83f253166776d5577a).
3. Put config.json, tokenizer_config.json, vocab.json and model.onnx into .voice-models/ta or .voice-models/te, respectively. The Tamil model SHA-256 is e8e1ef6cec7170b67266a4327371503a7793ab95cd9637e06370f24d47a74919; Telugu is caf336e176efffbcbb821d51dbe812b479c6f95878790224fea0945d0ecc7438.
4. Refresh Studio and use Preview voice in the selected language. These voice weights are CC BY-NC 4.0, for noncommercial use only. Other locales use the explicitly labeled standard offline voice.

## Video (Windows x64)

- Extract the [stable-diffusion.cpp Vulkan Windows release](https://github.com/leejet/stable-diffusion.cpp/releases/tag/master-1218-1f84309) into .video-models/runtime. Keep sd-cli.exe and its bundled DLLs together.
- In .video-models, place Wan2.1-T2V-1.3B-calibrated-Q4_K_S.gguf from the [generator](https://huggingface.co/off-grid-ai/Wan2.1-T2V-1.3B-GGUF) and umt5-xxl-encoder-Q4_K_M.gguf and wan_2.1_vae.safetensors from the [companions](https://huggingface.co/off-grid-ai/Video-Companions-GGUF). The three files total about 4.7 GB. Compare each SHA-256 to the published file digest; create .video-models/weights-verified.txt with the verified digests and filenames only after the checks pass. Do not rename partial files to the finished names.
- Choose Generate with Wan 2.1 in Compose. The first test can take minutes, even for a short scene. A short scene can repeat to fit the script. Sample and upload modes are separate and are never fallback footage for prompt generation.

## Translation

Install and start Ollama locally, pull translategemma:4b, then use a .studio-model file containing the exact model tag or set STUDIO_OLLAMA_MODEL before launching Studio. Keep the translated text review step. Konkani supports typed/supplied narration but is not supported by this automatic translator.
