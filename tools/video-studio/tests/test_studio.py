import copy
import importlib.util
import json
import sys
import tempfile
import unittest
import wave
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("video_studio", ROOT / "studio.py")
studio = importlib.util.module_from_spec(spec)
spec.loader.exec_module(studio)


class StudioTests(unittest.TestCase):
    def setUp(self):
        self.lesson = studio.read_json(ROOT / "examples/inflation.te.json")

    def test_examples_and_original_arithmetic(self):
        for name in ["inflation.te.json", "percentages.te.json"]:
            studio.validate(studio.read_json(ROOT / "examples" / name))
        values = self.lesson["scenes"][1]["visual"]["values"]
        self.assertAlmostEqual(values[1] / values[0] - 1, 0.10)
        self.assertAlmostEqual(values[2] / values[1] - 1, 0.05)
        self.assertAlmostEqual(100 * 1.2 * 0.8, 96)

    def test_unsafe_and_duplicate_ids_rejected(self):
        self.lesson["id"] = "../../escape"
        with self.assertRaises(studio.StudioError):
            studio.validate(self.lesson)
        self.lesson["id"] = "valid-id"
        self.lesson["scenes"][1]["id"] = self.lesson["scenes"][0]["id"]
        with self.assertRaises(studio.StudioError):
            studio.validate(self.lesson)

    def test_nonfinite_chart_and_misleading_bar_baseline_rejected(self):
        self.lesson["scenes"][1]["visual"]["values"][0] = float("nan")
        with self.assertRaises(studio.StudioError):
            studio.validate(self.lesson)
        self.lesson["scenes"][1]["visual"]["values"][0] = 100
        self.lesson["scenes"][3]["visual"]["baseline"] = 4
        with self.assertRaises(studio.StudioError):
            studio.validate(self.lesson)

    def test_invalid_correct_answer_and_overlong_caption_rejected(self):
        self.lesson["scenes"][4]["visual"]["correct"] = 8
        with self.assertRaises(studio.StudioError):
            studio.validate(self.lesson)
        self.lesson["scenes"][4]["visual"]["correct"] = 1
        self.lesson["scenes"][0]["lines"][0]["text"] = "a" * 166
        with self.assertRaises(studio.StudioError):
            studio.validate(self.lesson)

    def test_unreviewed_approval_rejected(self):
        self.lesson["review"] = {
            "status": "approved",
            "reviewer": "Test reviewer",
            "reviewed_at": "fixture",
        }
        with self.assertRaises(studio.StudioError):
            studio.validate(self.lesson)

    def test_missing_and_partial_audio_cannot_silently_publish(self):
        with self.assertRaises(studio.StudioError):
            studio.schedule(self.lesson, {}, False)
        with self.assertRaises(studio.StudioError):
            studio.schedule(self.lesson, {"hook-1": Path("one.wav")}, True)
        scenes, captions, duration = studio.schedule(self.lesson, {}, True)
        self.assertEqual(len(scenes), 6)
        self.assertEqual(captions, [])
        self.assertEqual(duration, 48)

    def test_audio_language_must_be_declared(self):
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder) / "audio.json"
            p.write_text(json.dumps({"language": "en", "voices": []}))
            with self.assertRaises(studio.StudioError):
                studio.load_audio(p, "te")

    def test_measured_audio_drives_nonoverlapping_captions(self):
        self.lesson["review"] = {
            "status": "approved",
            "reviewer": "Fixture",
            "reviewed_at": "fixture",
            "facts_checked": True,
            "language_checked": True,
        }
        audio = {
            line["id"]: Path(line["id"] + ".wav")
            for s in self.lesson["scenes"]
            for line in s["lines"]
        }
        with mock.patch.object(studio, "probe", return_value=2.4):
            scenes, captions, duration = studio.schedule(self.lesson, audio)
        self.assertAlmostEqual(captions[0]["start"], 0.65)
        self.assertAlmostEqual(captions[0]["end"], 3.05)
        self.assertAlmostEqual(captions[1]["start"], 3.23)
        self.assertTrue(
            all(a["end"] <= b["start"] for a, b in zip(captions, captions[1:]))
        )
        self.assertGreater(duration, captions[-1]["end"])

    def test_generated_copy_is_escaped_and_preview_is_explicit(self):
        self.lesson["scenes"][0]["title"] = '<script>alert("x")</script>'
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "lesson.json"
            source.write_text(json.dumps(self.lesson))
            output = Path(folder) / "output"
            job = studio.build(source, output, preview=True)
            html = (output / "index.html").read_text()
            self.assertIn("&lt;script&gt;", html)
            self.assertNotIn("<h1><script>", html)
            self.assertIn("SILENT VISUAL PREVIEW", html)
            self.assertEqual(job["status"], "visual_preview")
            self.assertFalse(job["published"])
            self.assertEqual((output / "captions.srt").read_text(), "")

    def test_protected_asset_directory_cannot_be_output(self):
        with self.assertRaises(studio.StudioError):
            studio.build(
                ROOT / "examples/inflation.te.json",
                ROOT / "assets" / "nested",
                preview=True,
            )

    def test_voice_adapter_stays_off_until_configured(self):
        with tempfile.TemporaryDirectory() as folder:
            with self.assertRaises(studio.StudioError):
                studio.narrate(
                    ROOT / "examples/inflation.te.json",
                    ROOT / "voice-adapter.example.json",
                    Path(folder),
                )

    def test_voice_cache_avoids_repeated_provider_calls(self):
        # Synthetic test fixture, never a substitute for a Telugu narration.
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            helper = folder / "fixture.py"
            helper.write_text(
                'import sys,wave\nwith wave.open(sys.argv[2],"wb") as w:\n w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000);w.writeframes(bytes(16000))\n'
            )
            adapter = folder / "adapter.json"
            adapter.write_text(
                json.dumps(
                    {
                        "configured": True,
                        "languages": ["te"],
                        "command": [
                            sys.executable,
                            str(helper),
                            "{text_file}",
                            "{output}",
                        ],
                    }
                )
            )
            with mock.patch.object(studio, "probe", return_value=1):
                first = studio.narrate(
                    ROOT / "examples/inflation.te.json", adapter, folder / "audio"
                )
                self.assertFalse(studio.read_json(first)["voices"][0]["cached"])
                with mock.patch.object(
                    studio.subprocess,
                    "run",
                    side_effect=AssertionError("Provider must not be called again"),
                ):
                    second = studio.narrate(
                        ROOT / "examples/inflation.te.json", adapter, folder / "audio"
                    )
                self.assertTrue(
                    all(x["cached"] for x in studio.read_json(second)["voices"])
                )

    def test_real_audio_duration_is_probed(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "test.wav"
            with wave.open(str(path), "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(8000)
                w.writeframes(bytes(8000))
            self.assertAlmostEqual(studio.probe(path), 0.5, places=2)

    def test_srt_timestamp_carries_milliseconds(self):
        self.assertEqual(studio.srt_time(59.9996), "00:01:00,000")

    def test_batch_skips_unapproved_work_and_never_calls_renderer(self):
        with tempfile.TemporaryDirectory() as folder:
            with mock.patch.object(
                studio,
                "render",
                side_effect=AssertionError("Do not render unapproved work"),
            ):
                code = studio.main(
                    [
                        "batch",
                        str(ROOT / "examples/queue.json"),
                        "--out",
                        folder,
                        "--render",
                    ]
                )
            self.assertEqual(code, 0)
            results = studio.read_json(Path(folder) / "batch-report.json")
            self.assertEqual(
                [x["status"] for x in results],
                ["skipped_unapproved", "skipped_unapproved"],
            )


if __name__ == "__main__":
    unittest.main()
