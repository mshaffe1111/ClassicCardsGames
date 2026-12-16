#!/usr/bin/env python3
"""
1-Second Read-Only Studio Floor Pulse Monitor.
Prints all 7 active visible studio pods' last activity age, stall alerts (>=8m during ACTIVE wave),
context compaction count, playbook presence, and open *QUEUE*.md count + next item.
"""

import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path

BRAIN_DIR = Path.home() / ".gemini" / "antigravity" / "brain"
STATE_PATH = Path(__file__).resolve().parent.parent / "sprint_state.json"

PODS = [
    ("Lead",      "ffcb9624-e3f2-432e-88c8-ad8f7e6c2fb6"),
    ("Graphics",  "990a9287-ff38-41c2-b9a4-c7623e5eb914"),
    ("Gameplay",  "b01840e6-ce91-4d7d-b3af-bcc807b39bd4"),
    ("MobileUI",  "e769921b-c8a5-45d8-9fe6-bf331ea7e97f"),
    ("Broadcast", "7e20b448-5d25-4621-806a-18b01fad072a"),
    ("Audio",     "086ef4f8-4f3e-4912-b2af-b061157d9713"),
    ("Auditor",   "b80bf3d8-9941-46ee-a0d0-1c982952d86b"),
]


def parse_iso(ts: str):
    if not ts:
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except Exception:
        return None


def pod_summary(name: str, cid: str, active_mode: bool):
    pdir = BRAIN_DIR / cid
    tp = pdir / ".system_generated" / "logs" / "transcript.jsonl"
    age_str = "missing"
    stall = ""
    checkpoints = 0
    if tp.exists():
        raw = tp.read_bytes()
        checkpoints = raw.count(b'"type":"CHECKPOINT"') + raw.count(b'"type": "CHECKPOINT"')
        tail = raw[-16384:].decode("utf-8", errors="ignore").splitlines()
        last_ts = None
        for ln in reversed(tail):
            m = re.search(r'"created_at"\s*:\s*"([^"]+)"', ln)
            if m:
                last_ts = parse_iso(m.group(1))
                if last_ts:
                    break
        if last_ts:
            mins = (datetime.now(timezone.utc) - last_ts).total_seconds() / 60.0
            age_str = f"{mins:5.1f}m"
            if active_mode and mins >= 8.0:
                stall = "STALL>=8m!"

    qfiles = sorted([p for p in pdir.glob("*.md") if "queue" in p.name.lower()], key=lambda p: p.stat().st_mtime, reverse=True) if pdir.exists() else []
    qname = qfiles[0].name if qfiles else "MISSING"
    open_items = []
    open_re = re.compile(r"^(?:\s*[-*]\s*\[\s\]\s*|\s*#{1,6}\s*`?\[\s\]\s*)(.+?)\s*$")
    if qfiles:
        for ln in qfiles[0].read_text(encoding="utf-8", errors="ignore").splitlines():
            m = open_re.match(ln)
            if m:
                open_items.append(m.group(1).replace("`", "").strip())
    next_q = (open_items[0][:46] + "...") if open_items and len(open_items[0]) > 49 else (open_items[0] if open_items else "ALL DONE")
    return f"{name:10s} | {cid[:8]} | {age_str:>7s} | CP={checkpoints:2d} | Open={len(open_items):2d} | {qname:24s} | {stall:10s} | {next_q}"


def main():
    state = json.loads(STATE_PATH.read_text(encoding="utf-8")) if STATE_PATH.exists() else {"mode": "UNKNOWN"}
    mode = str(state.get("mode", "UNKNOWN")).upper()
    print(f"=== CLASSIC CARD GAMES FLOOR PULSE | MODE={mode} | WAVE={state.get('wave', '')} ===")
    print("Pod        | ID       | LastAct | Comp  | Open    | Queue File               | Alert      | Next Item")
    print("-" * 126)
    for name, cid in PODS:
        print(pod_summary(name, cid, mode == "ACTIVE"))


if __name__ == "__main__":
    main()
