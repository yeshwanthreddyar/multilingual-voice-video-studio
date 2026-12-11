# Offline Meta MMS voices. Weights are separate and noncommercial.
from functools import lru_cache
from importlib.util import find_spec
from pathlib import Path
import json
import unicodedata
import wave

ROOT = Path(__file__).resolve().parent / ".voice-models"
VOICES = {"ta": ("tam", "Tamil"), "te": ("tel", "Telugu")}


class NeuralVoiceError(Exception):
    pass


def ready(lang):
    if lang not in VOICES or not find_spec("onnxruntime"):
        return False
    base=ROOT/lang
    return all((base/name).is_file() for name in ("config.json","vocab.json","tokenizer_config.json","model.onnx"))


@lru_cache(maxsize=1)
def load_voice(lang):
    from onnxruntime import InferenceSession, SessionOptions
    expected_code, name = VOICES[lang]
    base=ROOT/lang
    config=json.loads((base/"config.json").read_text(encoding="utf-8"))
    tokenizer=json.loads((base/"tokenizer_config.json").read_text(encoding="utf-8"))
    vocab=json.loads((base/"vocab.json").read_text(encoding="utf-8"))
    if tokenizer.get("language")!=expected_code or tokenizer.get("is_uroman"):
        raise NeuralVoiceError(f"The installed voice is not the expected native-script {name} model.")
    params=SessionOptions()
    params.intra_op_num_threads=2
    params.inter_op_num_threads=1
    session=InferenceSession(str(base/"model.onnx"),sess_options=params,providers=["CPUExecutionProvider"])
    inputs={x.name for x in session.get_inputs()}
    if inputs!={"input_ids","attention_mask"}:
        raise NeuralVoiceError(f"The {name} model has an unexpected input format.")
    return session,config,vocab


def synthesize(text, lang, dst):
    if not ready(lang):
        raise NeuralVoiceError("The offline neural voice is not installed for this language. Select its standard voice instead.")
    import numpy as np
    name = VOICES[lang][1]
    try:
        session,config,vocab=load_voice(lang)
        text=unicodedata.normalize("NFC",text).lower()
        if any((ch.isalpha() or unicodedata.category(ch).startswith("M")) and ch not in vocab for ch in text):
            raise NeuralVoiceError(f"For the neural {name} voice, write all words and names in {name} script.")
        tokens=[vocab[ch] for ch in text if ch in vocab]
        if not tokens:
            raise NeuralVoiceError(f"No {name} narration characters were found.")
        spaced=[0]*(2*len(tokens)+1)
        spaced[1::2]=tokens
        ids=np.array([spaced],dtype=np.int64)
        waveform=session.run(["waveform"],{"input_ids":ids,"attention_mask":np.ones_like(ids)})[0].reshape(-1)
        if not np.all(np.isfinite(waveform)) or not waveform.size:
            raise NeuralVoiceError(f"The {name} model did not produce usable audio.")
        rate=int(config["sampling_rate"])
        if waveform.size/rate>65:
            raise NeuralVoiceError("Narration must be under 65 seconds. Use a shorter script.")
        samples=(np.clip(waveform,-1,1)*32767).astype("<i2")
        with wave.open(str(dst),"wb") as target:
            target.setparams((1,2,rate,0,"NONE","not compressed"))
            target.writeframes(samples.tobytes())
    except NeuralVoiceError:
        raise
    except Exception:
        raise NeuralVoiceError(f"The neural {name} voice could not synthesize this script. No different voice was substituted.") from None
