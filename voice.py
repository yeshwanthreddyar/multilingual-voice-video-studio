"""Local TTS worker used when the eSpeak NG executable is not installed."""
import argparse
import ctypes as c
from pathlib import Path
import os
import sys
import wave

import espeakng_loader as loader

from languages import LANG


def wav_from_text(text, language, outfile):
    lib_path = Path(loader.get_library_path())
    # Keep the handle alive until all library operations finish on Windows.
    dll_dir = os.add_dll_directory(str(lib_path.parent)) if sys.platform == "win32" else None
    try:
        lib = c.CDLL(str(lib_path))
        callback_type = c.CFUNCTYPE(c.c_int, c.POINTER(c.c_short), c.c_int, c.c_void_p)

        def bind(name, result, *types):
            method = getattr(lib, "espeak_" + name)
            method.argtypes, method.restype = types, result
            return method

        initialize = bind("Initialize", c.c_int, c.c_int, c.c_int, c.c_char_p, c.c_int)
        terminate = bind("Terminate", c.c_int)
        set_callback = bind("SetSynthCallback", None, callback_type)
        class VoiceHeader(c.Structure):
            _fields_ = [("name", c.c_char_p), ("languages", c.c_char_p), ("identifier", c.c_char_p)]
        set_voice = bind("SetVoiceByName", c.c_int, c.c_char_p)
        get_voice = bind("GetCurrentVoice", c.POINTER(VoiceHeader))
        set_parameter = bind("SetParameter", c.c_int, c.c_int, c.c_int, c.c_int)
        synth = bind("Synth", c.c_int, c.c_char_p, c.c_size_t, c.c_uint, c.c_int,
                     c.c_uint, c.c_uint, c.c_void_p, c.c_void_p)
        rate = initialize(2, 0, os.fsencode(Path(loader.get_data_path()).parent), 0x8000)
        if rate <= 0:
            raise RuntimeError("Could not initialize eSpeak NG.")
        samples = bytearray()

        @callback_type
        def collect(pcm, count, _events):
            if pcm and count > 0:
                samples.extend(c.string_at(pcm, count * 2))
            return 0

        try:
            set_callback(collect)
            if set_voice(language.encode("ascii")) or set_parameter(1, 145, 0):
                raise RuntimeError("Could not set the eSpeak NG voice.")
            active = get_voice()
            identifier = active.contents.identifier.decode("ascii") if active and active.contents.identifier else ""
            if identifier.replace(chr(92), "/").rsplit("/", 1)[-1].lower() != language:
                raise RuntimeError(f"Selected {language}; eSpeak NG loaded {identifier or 'no voice'}.")
            raw = text.encode("utf-8")
            if synth(raw, len(raw) + 1, 0, 1, 0, 1, None, None) or not samples:
                raise RuntimeError("eSpeak NG did not produce audio.")
            with wave.open(str(outfile), "wb") as output:
                output.setparams((1, 2, rate, 0, "NONE", "not compressed"))
                output.writeframes(samples)
        finally:
            terminate()
    finally:
        if dll_dir:
            dll_dir.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("language", choices=[item[1] for item in LANG.values()])
    parser.add_argument("script", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    wav_from_text(args.script.read_text(encoding="utf-8"), args.language, args.output)
