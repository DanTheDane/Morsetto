#!/usr/bin/env python3
"""Runs the app without window and sound, presses keys by script, and checks the tones it plays.

usage: smoke_test.py path/to/Morserino-32 [folder for logs, settings and screenshots]
"""
import os
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

APP = os.path.abspath(sys.argv[1])
MENU = 5000  # ms: the start-up screens are over and the menu waits for a key


def run(folder, script, files=None):
    """script: list of (ms after MENU, "what[:hold]"). Returns the tones as [(ms of silence before, ms, Hz)]."""
    os.makedirs(folder, exist_ok=True)
    for name, text in (files or {}).items():
        with open(os.path.join(folder, name), "w") as f:
            f.write(text)
    env = dict(os.environ, SDL_VIDEODRIVER="dummy", M32_MUTE="1", M32_TONES="1", M32_DATA=folder,
               M32_SCRIPT=" ".join(f"{MENU + at}:{what}" for at, what in script))
    done = subprocess.run([APP], env=env, capture_output=True, text=True, errors="replace", timeout=60)
    with open(os.path.join(folder, "log.txt"), "w") as f:
        f.write(done.stderr)
    assert done.returncode == 0, f"exit code {done.returncode}"
    edges = re.findall(r"^(GAP|TONE) ([\d.]+) (\d+)$", done.stderr, re.M)
    return [(float(gap), float(tone), int(hz)) for (_, gap, _), (_, tone, hz) in zip(edges[::2], edges[1::2])]


def near(ms, *wanted):
    return any(abs(ms - w) <= 0.1 * w + 3 for w in wanted)


def morse(tones):
    return "".join("." if near(t, 80) else "-" if near(t, 240) else "?" for _, t, _ in tones if t > 30)


def test_keyer(folder):
    """CW Keyer at the default 15 wpm: the [ key sends dits, the ] key dahs, both together alternate."""
    tones = run(folder, [(0, "b"), (1500, "l:20"), (2500, "r:20"), (3500, "l:900"), (3520, "r:880"), (6000, "s"), (6100, "q")])
    sent = morse(tones)
    assert sent.startswith(".-.-.-"), sent
    assert "?" not in sent, tones


def test_short_tap(folder):
    """A 1 ms tap still sends its element."""
    tones = run(folder, [(0, "b"), (1500, "l:1"), (2500, "r:1"), (3500, "l:1"), (4500, "q")])
    assert morse(tones) == ".-.", tones


def test_keys_file(folder):
    """keys.txt chooses the paddle keys: here [ and ] swapped, one of them by its Danish name, and one mistake."""
    tones = run(folder, [(0, "b"), (1500, "l:20"), (2500, "r:20"), (3500, "q")],
                {"keys.txt": "# swapped\ndits = ¨, Space\ndahs = Nonsense, [\n"})
    assert morse(tones) == "-.", tones
    with open(os.path.join(folder, "log.txt")) as f:
        assert "in use: Nonsense" in f.read()


def test_keys_file_fallback(folder):
    """A keys.txt without a usable key leaves the original ones; a missing one is written, and reads back the same."""
    press = [(0, "b"), (1500, "l:20"), (2500, "r:20"), (3500, "q")]
    assert morse(run(folder, press, {"keys.txt": "dits = Return\n"})) == ".-"
    os.remove(os.path.join(folder, "keys.txt"))
    for _ in range(2):
        assert morse(run(folder, press)) == ".-"
        with open(os.path.join(folder, "log.txt")) as f:
            assert "keys.txt" not in f.read()
    assert os.path.exists(os.path.join(folder, "keys.txt"))


def test_generator(folder):
    """CW Generator, Random: runs by itself with exact element lengths."""
    tones = run(folder, [(0, "u"), (400, "b"), (900, "b"), (4000, "b"), (14000, "s"), (14100, "q")])
    sent = morse(tones)
    assert len(sent) > 15 and "?" not in sent, tones


def echo(folder, answer):
    """Echo Trainer, File Player: the prompt is known - an "e", 10.1 s after MENU (first comes "vvv <ka>").
    Returns the pitches of the two-note OK or ERR signal after the answer."""
    script = [(0, "u"), (300, "u"), (700, "b"), (1100, "d"), (1500, "d"), (2000, "b"), (5000, "b"),
              (10700, answer), (13000, "s"), (13100, "q")]
    tones = run(folder, script, {"player.txt": "e e e e e e e e"})
    for (_, a, hz1), (_, b, hz2) in zip(tones, tones[1:]):
        if near(a, 100) and near(b, 197):
            return hz1, hz2
    raise AssertionError(tones)


def test_echo_right(folder):
    """The right answer gets the rising OK signal."""
    assert echo(folder, "l:20") == (440, 587)


def test_echo_wrong(folder):
    """A wrong one gets the falling ERR signal."""
    assert echo(folder, "r:20") == (366, 330)


def test_settings_survive(folder):
    """The speed set in CW Keyer is still there after quitting and starting again."""
    faster = [(0, "b")] + [(1500 + 300 * i, "u") for i in range(5)] + [(3500, "e"), (4500, "q")]
    run(folder, faster)
    tones = run(folder, [(0, "b"), (1500, "l:20"), (2500, "q")])
    lengths = [t for _, t, _ in tones if t > 30]
    assert len(lengths) == 1 and near(lengths[0], 60), tones      # 20 wpm


def test_sleep_quits(folder):
    """Go To Sleep, one step left of CW Keyer, ends the app."""
    run(folder, [(0, "d"), (500, "s"), (600, "b")])


def main():
    base = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else tempfile.mkdtemp(prefix="m32-test-")
    tests = {name: f for name, f in globals().items() if name.startswith("test_")}
    failed = 0
    with ThreadPoolExecutor(8) as pool:
        jobs = {name: pool.submit(f, os.path.join(base, name)) for name, f in tests.items()}
        for name, job in jobs.items():
            error = job.exception()
            failed += error is not None
            print("FAIL" if error else "ok  ", name, repr(error)[:600] if error else "")
    print(f"{len(tests) - failed} of {len(tests)} passed; logs and screenshots in {base}")
    return failed > 0


if __name__ == "__main__":
    sys.exit(main())
