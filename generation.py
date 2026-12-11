"""Signal Studio's free offline Wan 2.1 text-to-video adapter."""
import os
import subprocess
from secrets import randbelow
from pathlib import Path

ROOT=Path(__file__).resolve().parent
MODEL_DIR=ROOT/".video-models"
GENERATOR="Wan2.1-T2V-1.3B-calibrated-Q4_K_S.gguf"
ENCODER="umt5-xxl-encoder-Q4_K_M.gguf"
VAE="wan_2.1_vae.safetensors"


class SceneError(Exception):
    pass


def runtime():
    matches=list((MODEL_DIR/"runtime").rglob("sd-cli.exe"))
    return matches[0] if len(matches)==1 else None


def ready():
    return ((MODEL_DIR/"weights-verified.txt").is_file()
            and all((MODEL_DIR/name).is_file() for name in (GENERATOR,ENCODER,VAE))
            and runtime() is not None)


def _wan_clip(prompt, output, *, quick=False, alternate_take=False, runner=subprocess.run):
    if not ready():
        raise SceneError("The free Wan video model is not ready. Its weights and runtime must finish installing.")
    program=runtime()
    assert program is not None
    # A conservative first-run profile for 4 GB VRAM. Do not silently substitute stock footage.
    width,height,frames,steps,cfg,seed = ((320,192,17,8,"5.0","42") if quick
                                             else (384,224,25,26,"6.0","187"))
    if alternate_take:
        seed = str(1000 + randbelow(2**31 - 1000))
    command=[str(program),"-M","vid_gen","--diffusion-model",str(MODEL_DIR/GENERATOR),
             "--t5xxl",str(MODEL_DIR/ENCODER),"--vae",str(MODEL_DIR/VAE),
             "-p","A coherent moving video shot. "+prompt,
             "-n","abstract CGI, neon colors, heavy compression, text, logos, flicker, overexposed, still image, distorted",
             "-W",str(width),"-H",str(height),"--video-frames",str(frames),"--steps",str(steps),
             "--cfg-scale",cfg,"--sampling-method","euler","--flow-shift","3.0",
             "--backend","te=cpu,vae=cpu","--offload-to-cpu","--attn-type","diffusion=flash","--fps","16","--seed",seed,"--output",str(output)]
    try:
        completed=runner(command,cwd=program.parent,timeout=1500,capture_output=True)
    except subprocess.TimeoutExpired:
        raise SceneError("Local video generation timed out. This GPU may need a smaller render profile.") from None
    except OSError:
        raise SceneError("The local Wan runtime could not be started.") from None
    if completed.returncode:
        diagnostic=(completed.stdout+completed.stderr).decode(errors="replace").lower()
        if "memory" in diagnostic or "alloc" in diagnostic or "vk_error_out_of_device_memory" in diagnostic:
            raise SceneError("Wan ran out of memory. Close other GPU workloads and use the short test profile.") from None
        raise SceneError("Wan did not complete this generation. No existing footage was substituted.") from None
    if not output.is_file() or output.stat().st_size < 1024:
        raise SceneError("The local generator did not return a playable video.")
    with output.open("rb") as src:
        header=src.read(12)
    if header[:4]!=b"RIFF" or header[8:12]!=b"AVI ":
        raise SceneError("The generator returned a file that was not a valid AVI.")


def wan_clip(prompt, output, *, quick=False, alternate_take=False, runner=subprocess.run):
    if not ready():
        raise SceneError("The free Wan video model is not ready yet.")
    lock = MODEL_DIR / "wan-render.lock"
    try:
        with lock.open("x", encoding="utf-8") as f:
            f.write(str(os.getpid()))
    except FileExistsError:
        raise SceneError("Another local Wan generation is already running.") from None
    try:
        return _wan_clip(prompt, output, quick=quick, alternate_take=alternate_take, runner=runner)
    finally:
        lock.unlink(missing_ok=True)
