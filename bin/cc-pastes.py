#!/usr/bin/env python3
"""Pull the images a person pasted into a session out of its transcript.

usage: cc-pastes.py <transcript.jsonl> <out-dir> [limit]
       cc-pastes.py --stdin <dst.png> <media-type>   (base64 on stdin)

The hooks module cannot see images from before a compaction ($.session.messages
holds only what follows the summary), and a transcript is often over the 4 MiB
one $.fs read takes. This reads the jsonl line by line, keeps the user prompts
that carry imagePasteIds (pasted by the person, not a tool's screenshot), writes
each image as <out-dir>/image-<N>.png (converting JPEG and others: sips on a
Mac, Pillow elsewhere), and prints one JSON object per image on stdout:
{"n", "path", "prompt", "at", "bytes", "mediaType"}. An image already on disk is
listed, not written again.

--stdin writes one image the hooks module read with $.prompt.media: $.fs.write
takes text only, so the bytes come here as base64 and leave as a PNG.
"""

import base64
import json
import os
import shutil
import subprocess
import sys
from datetime import datetime

EXT = {"image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/gif": "gif", "image/webp": "webp"}


def to_png(src: str, dst: str) -> bool:
    if shutil.which("sips"):
        r = subprocess.run(["sips", "-s", "format", "png", src, "--out", dst], capture_output=True, timeout=30)
        return r.returncode == 0
    try:
        from PIL import Image  # warren workspaces have Pillow, not ImageMagick

        Image.open(src).save(dst, "PNG")
        return True
    except Exception as err:  # noqa: BLE001 - any decode failure skips this one image
        print(f"cc-pastes: {src}: {err}", file=sys.stderr)
        return False


def epoch_ms(stamp: str) -> int:
    try:
        return int(datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp() * 1000)
    except ValueError:
        return 0


def pastes(path: str):
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            if '"imagePasteIds"' not in line or '"image"' not in line:
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError:
                continue
            if row.get("type") != "user" or row.get("isSidechain"):
                continue
            content = (row.get("message") or {}).get("content")
            if not isinstance(content, list):
                continue
            ids = [int(i) for i in row.get("imagePasteIds") or [] if isinstance(i, int)]
            text = "\n".join(b.get("text", "") for b in content if isinstance(b, dict) and b.get("type") == "text")
            imgs = [b for b in content if isinstance(b, dict) and b.get("type") == "image" and (b.get("source") or {}).get("type") == "base64"]
            for i, b in enumerate(imgs):
                n = ids[i] if i < len(ids) else None
                if n is None:
                    continue
                yield n, text, epoch_ms(row.get("timestamp", "")), b["source"].get("media_type", "image/png"), b["source"].get("data", "")


def write_png(raw: bytes, media: str, dst: str) -> bool:
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    if media.lower() == "image/png":
        with open(dst, "wb") as f:
            f.write(raw)
        return True
    tmp = dst[: -len(".png")] + "." + EXT.get(media.lower(), "img")
    with open(tmp, "wb") as f:
        f.write(raw)
    ok = to_png(tmp, dst)
    os.remove(tmp)
    return ok


def main() -> int:
    if len(sys.argv) == 4 and sys.argv[1] == "--stdin":
        dst, media = sys.argv[2], sys.argv[3]
        raw = base64.b64decode(sys.stdin.read())
        if not write_png(raw, media, dst):
            return 1
        print(json.dumps({"path": dst, "bytes": len(raw)}))
        return 0
    if len(sys.argv) < 3:
        print(__doc__, file=sys.stderr)
        return 2
    src, out = sys.argv[1], sys.argv[2]
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else 20
    if not os.path.isfile(src):
        return 0
    found = {}
    for n, text, at, media, data in pastes(src):
        found[n] = (text, at, media, data)  # a later row for the same number wins
    keep = sorted(found)[-limit:]
    os.makedirs(out, exist_ok=True)
    for n in keep:
        text, at, media, data = found[n]
        dst = os.path.join(out, f"image-{n}.png")
        raw = base64.b64decode(data)
        if not os.path.exists(dst) and not write_png(raw, media, dst):
            continue
        print(json.dumps({"n": n, "path": dst, "prompt": text, "at": at, "bytes": len(raw), "mediaType": media}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
