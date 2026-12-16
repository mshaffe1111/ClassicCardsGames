#!/usr/bin/env python3
"""
Classic Card Games — Mechanical Anti-Idle, Post-Compression & Anti-Self-Rating Hooks.
Implements official Antigravity hooks.json contracts (SessionStart, PreInvocation, Stop).
Always exits 0 with strict camelCase JSON on stdout (fail-open, <50ms, Python stdlib only).
"""

import json
import os
import re
import sys
import time
from pathlib import Path

AGENTS_DIR = Path(__file__).resolve().parent.parent
SPRINT_STATE_PATH = AGENTS_DIR / "sprint_state.json"

SELF_RATING_PATTERNS = [
    re.compile(r"\b(?:my|our|this|final|cold|overall)?\s*(?:self[- ]?rating|self[- ]?grade|scorecard|score|rating|grade|certification|certified(?:\s+cold)?)\s*(?:is|at|:|=|-)?\s*\d{2,3}(?:\.\d+)?\s*/\s*100\b", re.I),
    re.compile(r"\b(?:i|we)\s+(?:rate|grade|score|put)\s+(?:this(?:\s+(?:build|release|game|pass|slice|audio|ui|lane))?|it|myself|ourselves|the\s+(?:build|game|release))\s+(?:at\s+)?\d{2,3}(?:\.\d+)?\s*/\s*100\b", re.I),
    re.compile(r"\b\d{2,3}(?:\.\d+)?\s*/\s*100\s*(?:—|-|:)?\s*(?:GO|PASS|SHIP|CERTIFIED|FLAGSHIP)\b", re.I),
]

OPEN_QUEUE_RE = re.compile(r"^(?:\s*[-*]\s*\[\s\]\s*|\s*#{1,6}\s*`?\[\s\]\s*)(.+?)\s*$")

ESCAPE_TOKENS = (
    "AWAITING_PRODUCER",
    "BLOCKED_ON_PRODUCER",
    "YIELD_TO_PRODUCER",
)


def read_json_safe(path: Path, default):
    try:
        if path.exists():
            return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        pass
    return default


def write_json_safe(path: Path, obj):
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(obj, indent=2), encoding="utf-8")
    except Exception:
        pass


def find_queue_status(artifact_dir: str):
    """Scan artifactDirectoryPath for any *QUEUE*.md file and count unchecked '- [ ]' items."""
    if not artifact_dir:
        return None, 0, ""
    adir = Path(artifact_dir)
    if not adir.exists():
        return None, 0, ""
    candidates = sorted(
        [p for p in adir.glob("*.md") if "queue" in p.name.lower()],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )
    if not candidates:
        return None, 0, ""
    qfile = candidates[0]
    try:
        text = qfile.read_text(encoding="utf-8", errors="ignore")
    except Exception:
        return qfile.name, 0, ""
    unchecked = []
    for line in text.splitlines():
        m = OPEN_QUEUE_RE.match(line)
        if m:
            unchecked.append(m.group(1).replace("`", "").strip())
    next_item = unchecked[0][:140] if unchecked else ""
    return qfile.name, len(unchecked), next_item


def find_playbook_name(artifact_dir: str):
    if not artifact_dir:
        return ""
    adir = Path(artifact_dir)
    if not adir.exists():
        return ""
    for pat in ("*MANIFESTO*.md", "*PLAYBOOK*.md", "*ANCHOR*.md"):
        hits = list(adir.glob(pat))
        if hits:
            return hits[0].name
    return ""


def inspect_transcript(transcript_path: str):
    """Return (checkpoint_count, last_assistant_text) quickly by scanning transcript.jsonl."""
    if not transcript_path:
        return 0, ""
    tp = Path(transcript_path)
    if not tp.exists():
        return 0, ""
    checkpoints = 0
    last_assistant = ""
    try:
        # Fast byte scan for CHECKPOINT count + tail parse for last assistant message
        raw = tp.read_bytes()
        checkpoints = raw.count(b'"type":"CHECKPOINT"') + raw.count(b'"type": "CHECKPOINT"')
        tail_bytes = raw[-65536:] if len(raw) > 65536 else raw
        for line in reversed(tail_bytes.decode("utf-8", errors="ignore").splitlines()):
            line = line.strip()
            if not line or '"PLANNER_RESPONSE"' not in line:
                continue
            try:
                obj = json.loads(line)
                if obj.get("type") == "PLANNER_RESPONSE":
                    content = obj.get("content") or ""
                    if isinstance(content, str) and content.strip():
                        last_assistant = content
                        break
            except Exception:
                continue
    except Exception:
        pass
    return checkpoints, last_assistant


def handle_session_start(payload: dict, state: dict):
    mode = str(state.get("mode", "PARKED")).upper()
    wave = state.get("wave", "Classic Card Games")
    qname, qcount, qnext = find_queue_status(payload.get("artifactDirectoryPath", ""))
    pb = find_playbook_name(payload.get("artifactDirectoryPath", ""))
    msg = (
        f"[STUDIO BOOT ANCHOR] Wave='{wave}' | Mode={mode}. "
        f"Mandatory anchors: AGENTS.md (§1-§6, zero truncation), docs/north_star_benchmarks/ (14 plates + Bible), & .agents/gold_exemplars.md (live Gold Wins). "
        f"Playbook={pb or 'create/read yours'}; Queue={qname or 'create <LANE>_WORK_QUEUE.md'} ({qcount} open"
        + (f"; next: {qnext}" if qnext else "")
        + "). LAWS: (1) ZERO /100 self-ratings, ZERO hype, DEFECTS FIRST. "
        "(2) Finish queue while ACTIVE -> auto-hunt the biggest remaining craft gap, refill queue, & keep improving. "
        "(3) Spot ANY fault in another AI's work/process -> immediately message BOTH that pod AND Lead (ffcb9624)."
    )
    return {
        "injectSteps": [
            {"systemMessage": {"systemMessage": msg}}
        ]
    }


def handle_pre_invocation(payload: dict, state: dict):
    # Strictly run once per user/system turn (invocationNum == 0) to prevent per-tool bloat
    if int(payload.get("invocationNum", 0) or 0) != 0:
        return {}

    conv_id = str(payload.get("conversationId", "unknown"))
    adir = payload.get("artifactDirectoryPath", "")
    tpath = payload.get("transcriptPath", "")
    steps = int(payload.get("initialNumSteps", 0) or 0)
    mode = str(state.get("mode", "PARKED")).upper()
    drift_interval = int(state.get("driftStepInterval", 50) or 50)

    hook_state_path = (Path(adir) / "scratch" / ".hook_state.json") if adir else None
    hstate = read_json_safe(hook_state_path, {}) if hook_state_path else {}
    rec = hstate.get(conv_id, {})

    checkpoints, _ = inspect_transcript(tpath)
    last_cp = rec.get("lastCheckpointCount")
    last_bucket = int(rec.get("lastDriftBucket", steps // max(1, drift_interval)))
    curr_bucket = steps // max(1, drift_interval)

    qname, qcount, qnext = find_queue_status(adir)
    pb = find_playbook_name(adir)

    reason_tag = None
    if last_cp is not None and checkpoints > int(last_cp):
        reason_tag = f"POST-COMPRESSION RE-ANCHOR (CHECKPOINT #{checkpoints} DETECTED)"
    elif mode == "ACTIVE" and curr_bucket > last_bucket and qcount > 0:
        reason_tag = f"ACTIVE-WAVE ANTI-DRIFT PULSE (step {steps})"

    # Always update baseline so future compactions trigger cleanly
    rec["lastCheckpointCount"] = checkpoints
    rec["lastDriftBucket"] = curr_bucket
    rec["updatedAt"] = int(time.time())
    if hook_state_path:
        hstate[conv_id] = rec
        write_json_safe(hook_state_path, hstate)

    if not reason_tag:
        return {}

    msg = (
        f"[{reason_tag}] Studio Mode={mode} | Wave='{state.get('wave', '')}'. "
        f"1) Re-read {pb or 'your Playbook'}, {qname or 'your *QUEUE*.md'}, .agents/gold_exemplars.md, & docs/north_star_benchmarks/ before acting. "
        f"2) Queue status: {qcount} unchecked item(s)"
        + (f" — NEXT: {qnext}." if qnext else " (EMPTY — if ACTIVE, immediately hunt the biggest remaining craft gap & refill Q items!).")
        + " 3) ZERO /100 self-ratings, ZERO hype, DEFECTS FIRST (real Playwright PNGs / raw MP3s). "
        "4) Spot ANY flaw in a peer AI's output/process -> do NOT hesitate: notify BOTH that pod AND Lead (ffcb9624) immediately."
    )
    return {
        "injectSteps": [
            {"systemMessage": {"systemMessage": msg}}
        ],
        "terminationBehavior": "",
    }


def handle_stop(payload: dict, state: dict):
    term_reason = str(payload.get("terminationReason", ""))
    fully_idle = bool(payload.get("fullyIdle", False))
    exec_num = int(payload.get("executionNum", 0) or 0)
    cont_active = bool(payload.get("continuationActive", False))
    conv_id = str(payload.get("conversationId", ""))
    adir = payload.get("artifactDirectoryPath", "")
    tpath = payload.get("transcriptPath", "")

    # Never interfere with cancellations, errors, token limits, or active background tasks
    if term_reason != "NO_TOOL_CALL" or not fully_idle:
        return {}

    mode = str(state.get("mode", "PARKED")).upper()
    frozen_pods = [str(x) for x in state.get("frozenPods", [])]
    max_continues = int(state.get("maxAutoContinuesPerTurn", 2) or 2)

    _, last_msg = inspect_transcript(tpath)

    # 1) Anti-Self-Rating Catch (single-shot only, never loops)
    if not cont_active and last_msg and mode == "ACTIVE":
        for pat in SELF_RATING_PATTERNS:
            if pat.search(last_msg):
                return {
                    "decision": "continue",
                    "reason": (
                        "ZERO SELF-RATING HOOK VIOLATION (AGENTS.md §1): You emitted a numeric /100 self-rating or self-certification score. "
                        "Strip ALL /100 self-grades immediately (the Producer does all ratings) and replace with concrete DEFECTS & side-by-side North Star benchmark gaps."
                    ),
                }

    # 2) Anti-Idle Circuit Breaker (ACTIVE wave only; respects PARKED, frozenPods, max_continues, & Producer escape)
    if mode != "ACTIVE":
        return {}
    if any(fp and conv_id.startswith(fp) for fp in frozen_pods):
        return {}
    if exec_num >= max_continues:
        return {}
    if any(tok in last_msg for tok in ESCAPE_TOKENS):
        return {}

    qname, qcount, qnext = find_queue_status(adir)
    if qcount > 0:
        return {
            "decision": "continue",
            "reason": (
                f"ANTI-IDLE CIRCUIT BREAKER (AGENTS.md §1): Studio wave '{state.get('wave', '')}' is ACTIVE and your queue "
                f"({qname}) still has {qcount} unchecked item(s) — NEXT: {qnext}. "
                f"Do NOT stop politely and wait idle. Immediately execute the next queued item, verify cold with live GPU PNGs / raw audio, "
                f"and immediately notify BOTH peer + Lead (ffcb9624) if you spot any fault in another pod's process. "
                f"(Only include BLOCKED_ON_PRODUCER if genuinely blocked on a Producer decision.)"
            ),
        }

    # Queue is empty (qcount == 0) while sprint is STILL ACTIVE -> enforce Auto-Hunt & Self-Refill Law!
    return {
        "decision": "continue",
        "reason": (
            f"SPRINT STILL ACTIVE — AUTO-HUNT & SELF-REFILL LAW (AGENTS.md §1): Your queue ({qname or '*QUEUE*.md'}) has 0 unchecked items, "
            f"but wave '{state.get('wave', '')}' is STILL ACTIVE! Do NOT sit idle. "
            f"1) Immediately inspect the live build cold against docs/north_star_benchmarks/ & .agents/gold_exemplars.md to find what needs the MOST improvement next. "
            f"2) Append concrete next items (Q[n+1]..Q[n+3]) to your queue and start improving the #1 gap right now. "
            f"3) If you spot a fault or sloppy process in another AI's lane, notify BOTH that pod AND Lead (ffcb9624) immediately. "
            f"(Only stop when Lead sets sprint_state.json to PARKED, adds you to frozenPods, or you are genuinely BLOCKED_ON_PRODUCER.)"
        ),
    }


def main():
    try:
        raw = sys.stdin.read()
        payload = json.loads(raw) if raw.strip() else {}
        event = str(payload.get("hookEventName", ""))
        state = read_json_safe(SPRINT_STATE_PATH, {"mode": "PARKED"})

        if event == "SessionStart":
            out = handle_session_start(payload, state)
        elif event == "PreInvocation":
            out = handle_pre_invocation(payload, state)
        elif event == "Stop":
            out = handle_stop(payload, state)
        else:
            out = {}

        sys.stdout.write(json.dumps(out))
    except Exception:
        # Strict fail-open guarantee
        sys.stdout.write("{}")


if __name__ == "__main__":
    main()
