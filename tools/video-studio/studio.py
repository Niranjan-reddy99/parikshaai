#!/usr/bin/env python3
"""Original, offline-first editorial explainer assembly. Never posts to social APIs."""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import math
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VERSION = "0.9.0"
KINDS = {"receipt", "chart", "equation", "question", "takeaway"}
SAFE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,59}$")


class StudioError(ValueError):
    pass


def read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise StudioError(f"Cannot read JSON {path}: {exc}") from exc


def text(value, label, limit=180):
    if not isinstance(value, str) or not value.strip() or len(value) > limit:
        raise StudioError(f"{label} must contain 1–{limit} characters.")
    return value.strip()


def finite(value, label):
    if (
        isinstance(value, bool)
        or not isinstance(value, (int, float))
        or not math.isfinite(value)
    ):
        raise StudioError(f"{label} must be a finite number.")
    return value


def validate(lesson):
    if not isinstance(lesson, dict) or not SAFE_ID.fullmatch(str(lesson.get("id", ""))):
        raise StudioError("Lesson id must be a safe lowercase identifier.")
    text(lesson.get("title"), "title", 110)
    if lesson.get("language") not in {"te", "en"}:
        raise StudioError("language must be te or en; no silent language substitution.")
    if lesson.get("provenance") not in {"original_practice", "authorised_source"}:
        raise StudioError("Declare original_practice or authorised_source provenance.")
    text(lesson.get("source_note"), "source_note", 500)
    review = lesson.get("review", {})
    if not isinstance(review, dict) or review.get("status") not in {
        "draft",
        "approved",
    }:
        raise StudioError("review.status must be draft or approved.")
    if review["status"] == "approved":
        text(review.get("reviewer"), "review.reviewer", 100)
        text(review.get("reviewed_at"), "review.reviewed_at", 60)
        if (
            review.get("facts_checked") is not True
            or review.get("language_checked") is not True
        ):
            raise StudioError(
                "Approved lessons require explicit fact and language review."
            )
    scenes = lesson.get("scenes")
    if not isinstance(scenes, list) or not 2 <= len(scenes) <= 10:
        raise StudioError("Use 2–10 scenes.")
    seen, line_ids = set(), set()
    for scene in scenes:
        if not isinstance(scene, dict) or not SAFE_ID.fullmatch(
            str(scene.get("id", ""))
        ):
            raise StudioError("Each scene needs a safe id.")
        if scene["id"] in seen:
            raise StudioError("Duplicate scene id.")
        seen.add(scene["id"])
        if scene.get("kind") not in KINDS:
            raise StudioError("Unsupported scene kind.")
        text(scene.get("title"), "scene title", 90)
        text(scene.get("label"), "scene label", 60)
        if not 4 <= finite(scene.get("preview_seconds", 7), "preview_seconds") <= 20:
            raise StudioError("Preview scene duration must be 4–20 seconds.")
        lines = scene.get("lines")
        if not isinstance(lines, list) or not 1 <= len(lines) <= 5:
            raise StudioError("Each scene needs 1–5 narration/caption segments.")
        for line in lines:
            if not isinstance(line, dict) or not SAFE_ID.fullmatch(
                str(line.get("id", ""))
            ):
                raise StudioError("Each narration segment needs a safe id.")
            if line["id"] in line_ids:
                raise StudioError("Duplicate narration segment id.")
            line_ids.add(line["id"])
            text(line.get("text"), "narration segment", 165)
        kind = scene["kind"]
        visual = scene.get("visual", {})
        if not isinstance(visual, dict):
            raise StudioError("visual must be an object.")
        if kind == "receipt":
            items = visual.get("items", [])
            if not isinstance(items, list) or not 2 <= len(items) <= 4:
                raise StudioError("A receipt needs 2–4 entries.")
            for item in items:
                text(item.get("label"), "receipt label", 45)
                text(str(item.get("value", "")), "receipt value", 25)
        elif kind == "chart":
            values = visual.get("values", [])
            labels = visual.get("labels", [])
            if (
                not isinstance(values, list)
                or not 2 <= len(values) <= 6
                or len(values) != len(labels)
            ):
                raise StudioError("Chart needs 2–6 values and matching labels.")
            for value in values:
                finite(value, "chart value")
            for label in labels:
                text(label, "chart label", 20)
            baseline = finite(visual.get("baseline", 0), "chart baseline")
            if visual.get("chart_type", "line") not in {"line", "bar"}:
                raise StudioError("Chart type must be line or bar.")
            if visual.get("chart_type") == "bar" and (baseline != 0 or min(values) < 0):
                raise StudioError(
                    "Bar charts require a zero baseline and nonnegative values."
                )
            if baseline > min(values):
                raise StudioError("Chart baseline cannot exceed the minimum value.")
            text(visual.get("unit"), "chart unit", 40)
            text(visual.get("data_note"), "chart data note", 120)
        elif kind == "equation":
            equations = visual.get("equations", [])
            if not isinstance(equations, list) or not 1 <= len(equations) <= 3:
                raise StudioError("Use 1–3 equations.")
            for equation in equations:
                text(equation, "equation", 45)
            text(visual.get("note"), "equation note", 100)
        elif kind == "question":
            options = visual.get("options", [])
            correct = visual.get("correct")
            if not isinstance(options, list) or not 2 <= len(options) <= 4:
                raise StudioError("Question needs 2–4 options.")
            if (
                isinstance(correct, bool)
                or not isinstance(correct, int)
                or not 0 <= correct < len(options)
            ):
                raise StudioError("Question correct index is out of range.")
            for option in options:
                text(option, "option", 80)
        elif kind == "takeaway":
            text(visual.get("term"), "takeaway term", 45)
            text(visual.get("meaning"), "takeaway meaning", 100)
    return lesson


def speech_request(lesson):
    validate(lesson)
    return {
        "lang": lesson["language"],
        "style": "Clear Telugu educational narration with natural English exam terms. Measured, conversational; no exaggerated presenter voice.",
        "lines": [
            {"id": line["id"], "text": line["text"]}
            for s in lesson["scenes"]
            for line in s["lines"]
        ],
        "bgm": {"mode": "none"},
    }


def probe(path: Path):
    if not path.is_file() or path.suffix.lower() not in {
        ".wav",
        ".mp3",
        ".m4a",
        ".ogg",
    }:
        raise StudioError(f"Missing or unsupported narration file: {path}")
    try:
        data = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "json",
                    str(path),
                ],
                text=True,
                timeout=30,
            )
        )
        duration = float(data["format"]["duration"])
    except (OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        raise StudioError(f"Cannot measure narration file {path}") from exc
    if not math.isfinite(duration) or not 0.1 <= duration <= 30:
        raise StudioError("Each narration segment must last 0.1–30 seconds.")
    return duration


def load_audio(path: Path | None, expected_language=None):
    if path is None:
        return {}
    data = read_json(path)
    if not isinstance(data, dict):
        raise StudioError("Audio metadata must be an object.")
    if (
        expected_language
        and data.get("language", data.get("lang")) != expected_language
    ):
        raise StudioError(
            "Audio metadata must declare the same language as the lesson."
        )
    voices = data.get("voices", []) if isinstance(data, dict) else []
    if not isinstance(voices, list):
        raise StudioError("Audio metadata must contain a voices list.")
    result = {}
    for voice in voices:
        if not isinstance(voice, dict):
            raise StudioError("Each voice record must be an object.")
        line_id = str(voice.get("id", ""))
        if not SAFE_ID.fullmatch(line_id) or line_id in result:
            raise StudioError("Invalid or duplicate audio segment id.")
        candidate = Path(text(voice.get("path"), "audio path", 1000)).expanduser()
        result[line_id] = (
            candidate
            if candidate.is_absolute()
            else (path.parent / candidate).resolve()
        )
    return result


def narrate(lesson_path: Path, adapter_path: Path, output: Path):
    """Use an explicitly configured provider command; no automatic provider fallback."""
    lesson = validate(read_json(lesson_path))
    adapter = read_json(adapter_path)
    if not isinstance(adapter, dict) or adapter.get("configured") is not True:
        raise StudioError(
            "Voice adapter is not configured. Authorise a Telugu-capable provider first; no fallback voice is selected."
        )
    command = adapter.get("command")
    if (
        not isinstance(command, list)
        or not command
        or not all(isinstance(x, str) for x in command)
    ):
        raise StudioError(
            "Voice adapter command must be an argv list, not a shell string."
        )
    if not any("{text_file}" in x for x in command) or not any(
        "{output}" in x for x in command
    ):
        raise StudioError("Voice command needs {text_file} and {output} placeholders.")
    if lesson["language"] not in adapter.get("languages", []):
        raise StudioError(
            "Configured voice adapter does not declare the requested language."
        )
    output.mkdir(parents=True, exist_ok=True)
    voices = []
    for scene in lesson["scenes"]:
        for line in scene["lines"]:
            signature = hashlib.sha256(
                json.dumps(
                    [
                        line["text"],
                        lesson["language"],
                        command,
                        adapter.get("cache_version", "1"),
                    ],
                    ensure_ascii=False,
                ).encode()
            ).hexdigest()
            wav = output / (line["id"] + ".wav")
            request = output / (line["id"] + ".txt")
            cache = output / (line["id"] + ".cache.json")
            cached = (
                wav.is_file()
                and cache.is_file()
                and read_json(cache).get("sha256") == signature
            )
            if not cached:
                request.write_text(line["text"], encoding="utf-8")
                temporary = output / (line["id"] + ".pending.wav")
                temporary.unlink(missing_ok=True)
                substitutions = {
                    "{text_file}": str(request.resolve()),
                    "{output}": str(temporary.resolve()),
                    "{language}": lesson["language"],
                }
                argv = []
                for arg in command:
                    for placeholder, replacement in substitutions.items():
                        arg = arg.replace(placeholder, replacement)
                    argv.append(arg)
                result = subprocess.run(
                    argv, capture_output=True, text=True, timeout=180
                )
                if result.returncode:
                    raise StudioError(
                        f"Voice provider failed for {line['id']} (exit {result.returncode}); no fallback was attempted."
                    )
                probe(temporary)
                temporary.replace(wav)
                cache.write_text(json.dumps({"sha256": signature}))
            duration = probe(wav)
            voices.append(
                {
                    "id": line["id"],
                    "path": wav.name,
                    "duration_s": duration,
                    "cached": cached,
                }
            )
    metadata = {
        "language": lesson["language"],
        "provider": adapter.get("provider", "configured_command"),
        "voices": voices,
        "timing": "measured_segment_files",
        "review_required": True,
    }
    (output / "audio-meta.json").write_text(
        json.dumps(metadata, ensure_ascii=False, indent=2)
    )
    return output / "audio-meta.json"


def schedule(lesson, audio_paths, preview=False):
    """Caption boundaries come from actual segment files, never invented word timings."""
    missing = [
        line["id"]
        for s in lesson["scenes"]
        for line in s["lines"]
        if line["id"] not in audio_paths
    ]
    if missing and audio_paths:
        raise StudioError(
            "Partial audio is not accepted; missing: " + ", ".join(missing)
        )
    if missing and not preview:
        raise StudioError(
            "Telugu/selected-language narration is missing. Use --preview for an explicitly silent visual draft."
        )
    if not preview and lesson["review"]["status"] != "approved":
        raise StudioError(
            "Production assembly requires approved facts and language review."
        )
    cursor, scenes, captions = 0.0, [], []
    for source in lesson["scenes"]:
        start = cursor
        local = start + 0.65
        scene = dict(source)
        scene["narration"] = []
        if audio_paths:
            for line in source["lines"]:
                path = audio_paths[line["id"]]
                duration = probe(path)
                entry = {
                    "id": line["id"],
                    "text": line["text"],
                    "start": round(local, 3),
                    "duration": round(duration, 3),
                    "end": round(local + duration, 3),
                    "path": str(path),
                }
                scene["narration"].append(entry)
                captions.append(entry)
                local += duration + 0.18
            cursor = local + 0.8
        else:
            cursor = start + source.get("preview_seconds", 7)
        scene.update(
            start=round(start, 3),
            end=round(cursor, 3),
            duration=round(cursor - start, 3),
        )
        scenes.append(scene)
    return scenes, captions, round(cursor, 3)


def esc(value):
    return html.escape(str(value), quote=True)


def chart_svg(visual):
    values, labels = visual["values"], visual["labels"]
    baseline = visual.get("baseline", 0)
    peak = max(max(values), baseline + 1)
    step = 5 if peak - baseline >= 10 else 1
    maximum = max(
        baseline + 1, math.ceil((peak + (peak - baseline) * 0.1) / step) * step
    )
    x = lambda i: 175 + i * 500 / max(1, len(values) - 1)
    y = lambda value: 365 - (value - baseline) / (maximum - baseline) * 245
    points = " ".join(f"{x(i):.2f},{y(v):.2f}" for i, v in enumerate(values))
    parts = [
        '<svg class="chart" viewBox="0 0 820 470" role="img" aria-label="'
        + esc(visual["unit"])
        + '">'
    ]
    for tick in [baseline, (baseline + maximum) / 2, maximum]:
        yy = y(tick)
        parts.append(
            f'<line x1="85" x2="760" y1="{yy:.2f}" y2="{yy:.2f}" stroke="#d5e2df"/><text x="70" y="{yy + 9:.2f}" text-anchor="end" class="axis-label">{tick:g}</text>'
        )
    if visual.get("chart_type", "line") == "line":
        parts.append(
            f'<polyline class="draw-line" points="{points}" fill="none" stroke="#0f766e" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"/>'
        )
    for i, value in enumerate(values):
        xx, yy = x(i), y(value)
        if visual.get("chart_type") == "bar":
            parts.append(
                f'<rect class="chart-bar" x="{xx - 55:.2f}" y="{yy:.2f}" width="110" height="{365 - yy:.2f}" rx="5" fill="#0f766e"/>'
            )
        else:
            parts.append(
                f'<circle class="point" cx="{xx:.2f}" cy="{yy:.2f}" r="12" fill="#0f766e" stroke="#fff" stroke-width="5"/>'
            )
        parts.append(
            f'<text class="value-label" x="{xx:.2f}" y="{yy - 28:.2f}" text-anchor="middle">{value:g}</text><text class="axis-label" x="{xx:.2f}" y="425" text-anchor="middle">{esc(labels[i])}</text>'
        )
    return "".join(parts) + "</svg>"


def visual_html(scene):
    visual, kind = scene["visual"], scene["kind"]
    if kind == "receipt":
        entries = "".join(
            f'<div class="receipt-row"><span>{esc(x["label"])}</span><strong>{esc(x["value"])}</strong></div>'
            for x in visual["items"]
        )
        return f'<div class="receipt"><div class="receipt-title">THE SAME BASKET</div>{entries}<div class="receipt-stamp">ILLUSTRATIVE EXAMPLE</div></div>'
    if kind == "chart":
        return (
            '<div class="diagram-card"><div class="diagram-label">'
            + esc(visual["unit"])
            + "</div>"
            + chart_svg(visual)
            + '<div class="data-note">'
            + esc(visual["data_note"])
            + "</div></div>"
        )
    if kind == "equation":
        return (
            '<div class="equation-card">'
            + "".join(
                '<div class="equation"><span class="marker"></span><span>'
                + esc(line)
                + "</span></div>"
                for line in visual["equations"]
            )
            + "<p>"
            + esc(visual["note"])
            + "</p></div>"
        )
    if kind == "question":
        return (
            '<div class="options">'
            + "".join(
                f'<div class="option {"correct" if i == visual["correct"] else ""}"><b>{chr(65 + i)}</b><span>{esc(option)}</span></div>'
                for i, option in enumerate(visual["options"])
            )
            + "</div>"
        )
    return (
        '<div class="takeaway"><strong>'
        + esc(visual["term"])
        + '</strong><div class="marker-rule"></div><p>'
        + esc(visual["meaning"])
        + '</p><div class="cta">Free exam practice: profile link</div><span>parikshagpt.in · @parikshagpt</span></div>'
    )


def srt_time(seconds):
    ms = round(seconds * 1000)
    return (
        f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"
    )


def build(
    lesson_path: Path,
    output: Path,
    *,
    audio_meta=None,
    preview=False,
    aspect="portrait",
):
    lesson = validate(read_json(lesson_path))
    if output.resolve() == ROOT or any(
        output.resolve() == (ROOT / name) or (ROOT / name) in output.resolve().parents
        for name in ["assets", "examples", "tests"]
    ):
        raise StudioError("Choose a separate generated output directory.")
    audio = load_audio(audio_meta, lesson["language"])
    scenes, captions, duration = schedule(lesson, audio, preview)
    output.mkdir(parents=True, exist_ok=True)
    shutil.copytree(ROOT / "assets", output / "assets", dirs_exist_ok=True)
    for name in ["DESIGN.md", "studio.css", "timeline.js"]:
        shutil.copyfile(ROOT / name, output / name)
    for caption in captions:
        source = Path(caption["path"])
        target = output / "assets" / (caption["id"] + source.suffix.lower())
        if source.resolve() != target.resolve():
            shutil.copyfile(source, target)
        caption["asset"] = "assets/" + target.name
    # Rejoin asset names into each scene after copying; the renderer has no remote fetches.
    assets = {x["id"]: x.get("asset") for x in captions}
    # Planned reading cues are explicitly NOT audio-aligned subtitles.
    display_captions = list(captions)
    if not captions:
        for scene in scenes:
            cue_duration = (scene["duration"] - 0.9) / len(scene["lines"])
            for i, line in enumerate(scene["lines"]):
                start = scene["start"] + 0.65 + i * cue_duration
                display_captions.append(
                    {
                        "id": line["id"],
                        "text": line["text"],
                        "start": round(start, 3),
                        "end": round(start + cue_duration - 0.1, 3),
                    }
                )
    sections = []
    for i, scene in enumerate(scenes):
        caption_block = ""
        sections.append(
            f'<section id="scene-{scene["id"]}" class="scene kind-{scene["kind"]}"><div class="scene-content"><header class="brand" data-layout-allow-overlap><span class="brand-mark" aria-hidden="true"></span><b>ParikshaGPT</b><span>EXPLAINED / {i + 1:02}</span></header><main class="editorial-body" data-hold><div class="claim" data-layout-allow-overlap><p class="eyebrow">{esc(scene["label"])}</p><h1>{esc(scene["title"])}</h1></div><div class="visual-stage">{visual_html(scene)}</div></main><div class="caption-slot" data-hold>{caption_block}</div><footer data-layout-allow-overlap><span>Original practice · TGPSC / APPSC</span><span>{"SILENT VISUAL PREVIEW" if not captions else "@parikshagpt"}</span></footer></div></section>'
        )
    audio_html = "".join(
        f'<audio id="audio-{x["id"]}" src="{assets[x["id"]]}" data-start="{x["start"]}" data-duration="{x["duration"]}" data-track-index="2" data-volume="1"></audio>'
        for x in captions
    )
    caption_html = "".join(
        f'<div id="caption-{x["id"]}" class="caption" lang="{lesson["language"]}">{esc(x["text"])}</div>'
        for x in display_captions
    )
    width, height = (1080, 1920) if aspect == "portrait" else (1920, 1080)
    config = {
        "scenes": [
            {k: s[k] for k in ["id", "kind", "start", "end", "duration"]}
            for s in scenes
        ],
        "captions": [
            {k: x[k] for k in ["id", "start", "end"]} for x in display_captions
        ],
    }
    payload = json.dumps(config, ensure_ascii=False).replace("</", "<\\/")
    template = (ROOT / "template.html").read_text()
    replacements = {
        "{{WIDTH}}": str(width),
        "{{HEIGHT}}": str(height),
        "{{DURATION}}": str(duration),
        "{{TITLE}}": esc(lesson["title"]),
        "{{ASPECT}}": aspect,
        "{{SECTIONS}}": "".join(sections),
        "{{AUDIO}}": audio_html,
        "{{CAPTIONS}}": caption_html,
        "{{CONFIG}}": payload,
    }
    for key, value in replacements.items():
        template = template.replace(key, value)
    (output / "index.html").write_text(template, encoding="utf-8")
    (output / "speech-request.json").write_text(
        json.dumps(speech_request(lesson), ensure_ascii=False, indent=2)
    )
    (output / "captions.srt").write_text(
        "\n\n".join(
            f"{i + 1}\n{srt_time(x['start'])} --> {srt_time(x['end'])}\n{x['text']}"
            for i, x in enumerate(captions)
        ),
        encoding="utf-8",
    )
    (output / "post.txt").write_text(
        lesson["title"]
        + "\n\n"
        + lesson.get("post_caption", lesson["source_note"])
        + "\n\nFree practice through the profile link. #ParikshaGPT #TGPSC #APPSC\n"
    )
    manifest = {
        "lesson_id": lesson["id"],
        "language": lesson["language"],
        "status": "visual_preview" if preview else "awaiting_render_checks",
        "has_audio": bool(captions),
        "caption_timing": "measured_audio_segments"
        if captions
        else "planned_reading_cues_no_audio",
        "aspect": aspect,
        "duration": duration,
        "review": lesson["review"],
        "lesson_sha256": hashlib.sha256(lesson_path.read_bytes()).hexdigest(),
        "source_note": lesson["source_note"],
        "provider_called": False,
        "published": False,
        "scenes": config["scenes"],
    }
    (output / "job.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2))
    return manifest


def render(output: Path, video: Path):
    npx = shutil.which("npx")
    if not npx:
        raise StudioError("Node.js/npx is needed for HyperFrames checks and rendering.")
    # Each is an argv list; lesson content is never executed as shell code.
    subprocess.run(
        [npx, "--yes", f"hyperframes@{VERSION}", "check", str(output)], check=True
    )
    subprocess.run(
        [
            npx,
            "--yes",
            f"hyperframes@{VERSION}",
            "render",
            str(output),
            "--fps",
            "30",
            "--quality",
            "high",
            "--workers",
            "4",
            "--output",
            str(video.resolve()),
        ],
        check=True,
    )
    job = read_json(output / "job.json")
    job["status"] = (
        "rendered_visual_preview"
        if job["status"] == "visual_preview"
        else "ready_for_manual_publish"
    )
    job["video"] = video.name
    (output / "job.json").write_text(json.dumps(job, ensure_ascii=False, indent=2))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)
    validate_parser = sub.add_parser("validate")
    validate_parser.add_argument("lesson", type=Path)
    speech = sub.add_parser("speech-request")
    speech.add_argument("lesson", type=Path)
    speech.add_argument("--out", required=True, type=Path)
    voice = sub.add_parser("narrate")
    voice.add_argument("lesson", type=Path)
    voice.add_argument("--adapter", required=True, type=Path)
    voice.add_argument("--out", required=True, type=Path)
    for name in ["build", "batch"]:
        p = sub.add_parser(name)
        p.add_argument("input", type=Path)
        p.add_argument("--out", required=True, type=Path)
        p.add_argument(
            "--preview",
            action="store_true",
            help="Explicitly allow silent/unapproved visual drafts; never publish-ready.",
        )
        p.add_argument("--render", action="store_true")
        p.add_argument(
            "--aspect", choices=["portrait", "landscape"], default="portrait"
        )
        if name == "build":
            p.add_argument("--audio-meta", type=Path)
    args = parser.parse_args(argv)
    try:
        if args.command == "validate":
            lesson = validate(read_json(args.lesson))
            print(f"Valid lesson: {lesson['id']}; review={lesson['review']['status']}")
        elif args.command == "speech-request":
            args.out.parent.mkdir(parents=True, exist_ok=True)
            args.out.write_text(
                json.dumps(
                    speech_request(read_json(args.lesson)), ensure_ascii=False, indent=2
                )
            )
            print(args.out)
        elif args.command == "narrate":
            print(narrate(args.lesson, args.adapter, args.out))
        elif args.command == "build":
            job = build(
                args.input,
                args.out,
                audio_meta=args.audio_meta,
                preview=args.preview,
                aspect=args.aspect,
            )
            if args.render:
                render(args.out, args.out / "review.mp4")
            print(
                json.dumps(
                    {
                        "lesson_id": job["lesson_id"],
                        "output": str(args.out),
                        "preview": args.preview,
                    }
                )
            )
        else:
            queue = read_json(args.input)
            if not isinstance(queue, dict) or not isinstance(
                queue.get("lessons"), list
            ):
                raise StudioError("Queue needs a lessons list.")
            used = set()
            results = []
            for entry in queue["lessons"]:
                source = (args.input.parent / entry["lesson"]).resolve()
                lesson = validate(read_json(source))
                if lesson["id"] in used:
                    raise StudioError("Duplicate lesson in queue.")
                used.add(lesson["id"])
                if not args.preview and lesson["review"]["status"] != "approved":
                    results.append({"id": lesson["id"], "status": "skipped_unapproved"})
                    continue
                audio_meta = (
                    (args.input.parent / entry["audio_meta"]).resolve()
                    if entry.get("audio_meta")
                    else None
                )
                destination = args.out / lesson["id"]
                job = build(
                    source,
                    destination,
                    audio_meta=audio_meta,
                    preview=args.preview,
                    aspect=args.aspect,
                )
                if args.render:
                    render(destination, destination / "review.mp4")
                results.append(
                    {
                        "id": lesson["id"],
                        "status": read_json(destination / "job.json")["status"],
                    }
                )
            args.out.mkdir(parents=True, exist_ok=True)
            (args.out / "batch-report.json").write_text(json.dumps(results, indent=2))
            print(json.dumps(results))
    except (StudioError, OSError, subprocess.SubprocessError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
