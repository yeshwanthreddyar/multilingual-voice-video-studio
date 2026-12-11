import json
from pathlib import Path
import subprocess
import re
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from unittest.mock import patch

import studio


class CoreTests(unittest.TestCase):
    def test_samples_use_output_script(self):
        for language in studio.LANG:
            with self.subTest(language=language):
                script, _, _ = studio.validate(dict(mode="demo", language=language, style="rain"))
                self.assertEqual(studio.require_script(script, language), script)

    def test_invalid_input(self):
        for obj in ([], {"mode":"demo", "language":[], "style":"rain"},
                    {"mode":"script", "language":"en", "style":"rain", "text":"x"*651},
                    {"mode":"script", "language":"hi", "style":"rain", "text":"no Hindi"},
                    {"mode":"script", "language":"en", "style":"rain", "text":"abc\x00d"}):
            with self.subTest(obj=obj), self.assertRaises(studio.StudioError):
                studio.validate(obj)

    def test_translation_unavailable_has_explicit_fallback(self):
        with patch.object(studio, "MODEL", ""), self.assertRaisesRegex(studio.StudioError, "No translation model"):
            studio.translated("The city is awake.", "kn")

    def test_ollama_contract(self):
        class Reply:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self, max_size): return '{"response":"ನಗರ ಎಚ್ಚರವಾಗಿದೆ.","done":true}'.encode()
        with patch.object(studio, "MODEL", "local-model"), patch.object(studio, "urlopen", return_value=Reply()) as call:
            self.assertEqual(studio.translated("The city is awake.", "kn"), "ನಗರ ಎಚ್ಚರವಾಗಿದೆ.")
            req = call.call_args.args[0]
            self.assertEqual(req.full_url, "http://127.0.0.1:11434/api/generate")
            self.assertIs(json.loads(req.data)["stream"], False)
            self.assertEqual(json.loads(req.data)["keep_alive"], 0)

    def test_wrong_or_mixed_script_is_rejected(self):
        for text in ("Just English", "ಕನ್ನಡ " + "中" * 8):
            with self.assertRaises(studio.StudioError):
                studio.require_script(text, "kn")
        self.assertEqual(studio.require_script("ನಮಸ್ಕಾರ", "kn"), "ನಮಸ್ಕಾರ")

    def test_translation_preview_and_no_auto_render(self):
        with self.assertRaisesRegex(studio.StudioError, "Review the translation"):
            studio.validate(dict(mode="translate", language="hi", style="rain", text="It is raining."))

    def test_english_input_rejects_foreign_or_empty_script(self):
        for bad in ("123 ??", "\u0c08 \u0c30\u0c4b\u0c1c\u0c41", "Hello \u0c30\u0c4b\u0c1c\u0c41"):
            with self.assertRaisesRegex(studio.StudioError, "English narration"):
                studio.require_script(bad, "en")
        self.assertEqual(studio.require_script("Bengaluru, 2026.", "en"), "Bengaluru, 2026.")

    def test_server_cannot_share_loopback_port(self):
        with studio.LocalStudioServer(("127.0.0.1", 0), studio.HTTP) as server:
            with self.assertRaises(OSError):
                studio.LocalStudioServer(("127.0.0.1", server.server_port), studio.HTTP)

    def test_preview_isolated_and_expires(self):
        with patch.object(studio, "VOICE_PREVIEWS", {}):
            first = studio.store_preview("one", "en", "standard", b"audio one", 1.2)
            second = studio.store_preview("two", "en", "standard", b"audio two", 2.0)
            self.assertNotEqual(first, second)
            self.assertEqual(studio.preview_audio(first, "one", "en", "standard"), (b"audio one", 1.2))
            self.assertEqual(studio.preview_audio(second, "two", "en", "standard"), (b"audio two", 2.0))
            with patch.object(studio.time, "monotonic", return_value=studio.VOICE_PREVIEWS[first][0]+1):
                with self.assertRaises(studio.StudioError):
                    studio.preview_audio(first, "one", "en", "standard")

    def test_frozen_avi_is_rejected_but_moving_clip_passes(self):
        with tempfile.TemporaryDirectory() as work:
            for source in ("color=c=black:size=96x54:rate=16", "testsrc2=size=96x54:rate=16"):
                path = Path(work) / ("frozen.avi" if source.startswith("color") else "motion.avi")
                subprocess.run([studio.ffmpeg(), "-nostdin", "-v", "error", "-f", "lavfi", "-i", source,
                                "-t", "1.1", "-c:v", "mjpeg", "-threads", "1", str(path)], check=True, timeout=20)
                if source.startswith("color"):
                    with self.assertRaisesRegex(studio.StudioError, "frozen"):
                        studio.verify_generated_motion(path)
                else:
                    studio.verify_generated_motion(path)

    def test_captions_safe_and_timed(self):
        result = studio.captions("<hello> & good morning", 6.0)
        self.assertIn("00:00:00.000 --> 00:00:06.000", result)
        self.assertIn("&lt;hello&gt; &amp;", result)


class HttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.patcher = patch.object(studio, "MEDIA", Path(cls.temp.name) / "media")
        cls.patcher.start()
        cls.server = studio.ThreadingHTTPServer(("127.0.0.1", 0), studio.HTTP)
        cls.target = f"http://127.0.0.1:{cls.server.server_port}"
        cls.worker = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.worker.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.worker.join()
        cls.patcher.stop()
        cls.temp.cleanup()

    def fetch(self, path, payload=None, headers=None):
        args = dict(headers=headers or {})
        if payload is not None:
            args.update(data=json.dumps(payload).encode(), method="POST")
            args["headers"].setdefault("Content-Type", "application/json")
        return urlopen(Request(self.target + path, **args), timeout=90)

    def test_home_and_settings(self):
        with self.fetch("/") as res:
            self.assertIn(b"Signal Studio", res.read())
            self.assertEqual(res.headers["X-Content-Type-Options"], "nosniff")
        with self.fetch("/api/settings") as res:
            self.assertIn("translate", json.load(res))

    def test_preview_voice_is_reused_and_never_substituted(self):
        body = dict(mode="demo", language="kn", style="rain", voiceEngine="standard")
        with self.fetch("/api/narrate", body) as response:
            token = response.headers["X-Studio-Voice-Preview"]
            label = response.headers["X-Studio-Voice-Label"]
            self.assertEqual(label, "Kannada standard offline")
            self.assertTrue(response.read().startswith(b"RIFF"))
        with patch.object(studio, "synthesize", side_effect=AssertionError("Must reuse preview")):
            with self.fetch("/api/render", dict(body, voicePreviewToken=token)) as response:
                rendered = json.load(response)
                self.assertTrue(rendered["usedVoicePreview"])
                self.assertEqual(rendered["voiceLabel"], label)
            for altered in (dict(body, language="te"), dict(body, voiceEngine="neural")):
                with self.assertRaises(HTTPError) as err:
                    self.fetch("/api/render", dict(altered, voicePreviewToken=token))
                self.assertEqual(err.exception.code, 422)
                with err.exception as response:
                    self.assertIn("preview expired or its settings changed", json.load(response)["error"])

    def test_validation_and_unauthorized_origin(self):
        for path, data, headers, code in (
            ("/api/render", {"mode":"unknown"}, {}, 422),
            ("/api/render", {}, {"Origin":"https://example.com"}, 403),
            ("/media/"+"a"*32+"/script.txt", None, {}, 404),
        ):
            with self.subTest(path=path, code=code), self.assertRaises(HTTPError) as err:
                self.fetch(path, data, headers)
            self.assertEqual(err.exception.code, code)
            err.exception.close()

    def test_user_clip_validation_and_render(self):
        media = studio.MEDIA
        media.mkdir(exist_ok=True)
        demo = media / "moving-input.mp4"
        subprocess.run([studio.ffmpeg(), "-nostdin", "-v", "error", "-y", "-f", "lavfi",
                        "-i", "testsrc2=duration=2:size=432x288:rate=24", "-c:v", "libx264",
                        "-threads", "2", str(demo)], check=True, timeout=30)
        def perform(content):
            token = "StudioTestBoundary"
            details = json.dumps({"mode":"script","language":"en","style":"rain","text":"This is an uploaded test clip."}).encode()
            raw = (f"--{token}\r\nContent-Disposition: form-data; name=details\r\n\r\n".encode()
                   + details + f"\r\n--{token}\r\nContent-Disposition: form-data; name=clip; filename=clip.mp4\r\n"
                   "Content-Type: video/mp4\r\n\r\n".encode()
                   + content + f"\r\n--{token}--\r\n".encode())
            return urlopen(Request(self.target + "/api/render", data=raw, headers={"Content-Type":
                           "multipart/form-data; boundary="+token}), timeout=120)
        with self.assertRaises(HTTPError) as invalid:
            perform(b"this is not a video")
        self.assertEqual(invalid.exception.code,422)
        invalid.exception.close()
        with perform(demo.read_bytes()) as ok:
            data=json.load(ok)
            self.assertEqual(ok.status,201)
            self.assertEqual(data["footage"],"Your clip")
            self.assertIsNone(data["credit"])
            self.assertFalse((studio.MEDIA/data["video"].split("/")[2]/"source.mp4").exists())

    def test_all_real_exports(self):
        with self.fetch("/api/settings") as res:
            available = bool(json.load(res)["indicVoice"])
        languages = list(studio.LANG) if available else ["en"]
        for lang in languages:
            with self.subTest(lang=lang), self.fetch("/api/render", {"mode":"demo","language":lang,"style":"rain"}) as res:
                self.assertEqual(res.status, 201)
                out = json.load(res)
                media = studio.MEDIA / out["video"].split("/")[2]
                report = subprocess.run([studio.ffmpeg(),"-hide_banner","-i",str(media/"clip.mp4"),
                    "-af","volumedetect","-f","framemd5","-"],capture_output=True,check=True,timeout=30)
                self.assertIn(b"Video: h264", report.stderr)
                self.assertIn(b"Audio: aac", report.stderr)
                video_hashes = {line.split(b",")[-1].strip() for line in report.stdout.splitlines()
                                if line.startswith(b"0,")}
                self.assertGreater(len(video_hashes), 1, "Frames must change; no still-image fallback")
                max_volume = re.search(rb"max_volume: (-?[\d.]+) dB", report.stderr)
                self.assertIsNotNone(max_volume)
                self.assertGreater(float(max_volume[1]), -45.0)
                with self.fetch(out["captions"]) as vtt:
                    self.assertTrue(vtt.read().startswith(b"WEBVTT"))
                with self.fetch(out["video"], headers={"Range":"bytes=0-63"}) as chunk:
                    self.assertEqual(chunk.status,206)
                    self.assertEqual(len(chunk.read()),64)
                self.assertFalse((media/"script.txt").exists())

if __name__ == "__main__":
    unittest.main()
