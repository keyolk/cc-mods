import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).parents[1] / "bin" / "cc-pastes.py"
PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="


def user_row(text, images, ids=None, **extra):
    row = {
        "type": "user",
        "timestamp": "2026-12-03T17:12:23.000Z",
        "message": {"role": "user", "content": [{"type": "text", "text": text}] + [{"type": "image", "source": {"type": "base64", "media_type": "image/png", "data": d}} for d in images]},
        **extra,
    }
    if ids is not None:
        row["imagePasteIds"] = ids
    return json.dumps(row)


class PastesTest(unittest.TestCase):
    def run_script(self, rows, limit="20"):
        with tempfile.TemporaryDirectory() as d:
            src = pathlib.Path(d) / "t.jsonl"
            src.write_text("\n".join(rows) + "\n")
            out = pathlib.Path(d) / "out"
            r = subprocess.run([sys.executable, str(SCRIPT), str(src), str(out), limit], capture_output=True, text=True, check=True)
            got = [json.loads(line) for line in r.stdout.splitlines() if line.strip()]
            files = sorted(p.name for p in out.iterdir()) if out.exists() else []
            return got, files

    def test_only_pasted_images_are_written_with_their_number_and_time(self):
        rows = [
            user_row("[Image #3] the band clips", [PNG], ids=[3]),
            # A tool's screenshot carries no imagePasteIds: not a paste.
            user_row("", [PNG]),
            # A subagent's prompt is not the person's.
            user_row("[Image #9]", [PNG], ids=[9], isSidechain=True),
            "not json",
        ]
        got, files = self.run_script(rows)
        self.assertEqual([g["n"] for g in got], [3])
        self.assertEqual(got[0]["prompt"], "[Image #3] the band clips")
        self.assertEqual(got[0]["at"], 1796317943000)
        self.assertEqual(files, ["image-3.png"])

    def test_limit_keeps_the_newest_numbers(self):
        rows = [user_row(f"[Image #{n}]", [PNG], ids=[n]) for n in range(1, 6)]
        got, files = self.run_script(rows, limit="2")
        self.assertEqual([g["n"] for g in got], [4, 5])
        self.assertEqual(files, ["image-4.png", "image-5.png"])


if __name__ == "__main__":
    unittest.main()
