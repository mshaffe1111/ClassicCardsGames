#!/usr/bin/env python3
"""
Classic Card Games — Mechanical Anti-Idle, Post-Compression, Lead-PM Cadence & Safety-Gate Hooks.
Implements official Antigravity hooks.json contracts (SessionStart, PreInvocation, PreToolUse, Stop).
Always exits 0 with strict camelCase JSON on stdout (fail-open except explicit PreToolUse 'deny').
"""

import json
import re
import shutil
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

AGENTS_DIR = Path(__file__).resolve().parent.parent
SPRINT_STATE_PATH = AGENTS_DIR / "sprint_state.json"
RELEASE_RECEIPT_PATH = AGENTS_DIR / "release_gate_receipt.json"
NORTH_STAR_GATE_PATH = AGENTS_DIR / "north_star_gate_report.json"
BRAIN_DIR = Path.home() / ".gemini" / "antigravity" / "brain"

LEAD_PREFIX = "ffcb9624"

ACTIVE_PEERS = [
    ("Graphics",  "990a9287-ff38-41c2-b9a4-c7623e5eb914"),
    ("Gameplay",  "b01840e6-ce91-4d7d-b3af-bcc807b39bd4"),
    ("MobileUI",  "e769921b-c8a5-45d8-9fe6-bf331ea7e97f"),
    ("Broadcast", "7e20b448-5d25-4621-806a-18b01fad072a"),
    ("Audio",     "086ef4f8-4f3e-4912-b2af-b061157d9713"),
    ("Auditor",   "b80bf3d8-9941-46ee-a0d0-1c982952d86b"),
]

RETIRED_IDS = (
    "4420c2d0",
    "b053ef7a",
    "821c495a",
    "f962dc15",
    "de9e10d6",
    "89d294c0",
)

SELF_RATING_PATTERNS = [
    re.compile(r"\b(?:my|our|this|final|cold|overall)?\s*(?:self[- ]?rating|self[- ]?grade|scorecard|score|rating|grade|certification|certified(?:\s+cold)?)\s*(?:is|at|:|=|-)?\s*\d{2,3}(?:\.\d+)?\s*/\s*100\b", re.I),
    re.compile(r"\b(?:i|we)\s+(?:rate|grade|score|put)\s+(?:this(?:\s+(?:build|release|game|pass|slice|audio|ui|lane))?|it|myself|ourselves|the\s+(?:build|game|release))\s+(?:at\s+)?\d{2,3}(?:\.\d+)?\s*/\s*100\b", re.I),
    re.compile(r"\b\d{2,3}(?:\.\d+)?\s*/\s*100\s*(?:—|-|:)?\s*(?:GO|PASS|SHIP|CERTIFIED|FLAGSHIP)\b", re.I),
]

# Banned hype adjectives & premature-victory claims when North Star Sample Gate is still FAIL
HYPE_CLAIM_RE = re.compile(
    r"\b(?:(?:looks?|is|feels?|are|truly|absolutely|utterly|pure|genuine)\s+(?:stunning|gorgeous|a\s+masterpiece|museum[- ]grade|espn\s+perfection|jaw[- ]dropping|flagship(?:\s+perfection)?)|(?:rated?|scored?|feels?|is|at)\s+10\s*/\s*10)\b",
    re.I,
)

PREMATURE_VICTORY_RE = re.compile(
    r"\b(?:1\s+(?:surgical\s+)?polish\s+pass\s+(?:away|puts)|one\s+surgical\s+polish\s+pass|ready\s+for\s+producer\s+gate|gate\s+[ab]\s*(?:=|:)?\s*pass|close\s+to\s+\$30|massive\s+(?:visual\s+)?leap)\b",
    re.I,
)


def summarize_north_star_gate() -> tuple[bool, str]:
    """Reads live .agents/north_star_gate_report.json so every pod sees exact failing sample gaps."""
    rep = read_json_safe(NORTH_STAR_GATE_PATH, None)
    if not isinstance(rep, dict):
        return False, "NORTH STAR SAMPLE GATE: MISSING (run scripts/north_star_visual_gate.py against docs/north_star_benchmarks/!)"
    passed = bool(rep.get("overallPass", False))
    bid = rep.get("buildId", "unknown")
    fails = rep.get("failedChecks") or []
    if passed and not fails:
        return True, f"NORTH STAR SAMPLE GATE: PASS (build={bid}, 0 sample gaps)"
    top_gaps = " | ".join(str(x)[:110] for x in fails[:4])
    more = f" (+{len(fails) - 4} more)" if len(fails) > 4 else ""
    return False, f"NORTH STAR SAMPLE GATE = FAIL ({len(fails)} gaps on build={bid}): {top_gaps}{more}"

OPEN_QUEUE_RE = re.compile(r"^(?:\s*[-*]\s*\[\s\]\s*|\s*#{1,6}\s*`?\[\s\]\s*)(.+?)\s*$")

ESCAPE_TOKEN_RE = re.compile(
    r"^\s*(?:\*\*|`)?(?:STATUS:\s*)?(?:AWAITING_PRODUCER|BLOCKED_ON_PRODUCER|YIELD_TO_PRODUCER)\b",
    re.M,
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


def parse_iso(ts: str):
    if not ts:
        return None
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00"))
    except Exception:
        return None


def find_queue_status(artifact_dir: str):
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


CANONICAL_PLAYBOOKS = {
    "ffcb9624": ".agents/playbooks/lead.md",
    "990a9287": ".agents/playbooks/graphics.md",
    "b01840e6": ".agents/playbooks/gameplay.md",
    "e769921b": ".agents/playbooks/mobile_ui.md",
    "7e20b448": ".agents/playbooks/broadcast.md",
    "086ef4f8": ".agents/playbooks/audio.md",
    "b80bf3d8": ".agents/playbooks/auditor.md",
}


def find_playbook_name(artifact_dir: str, conv_id: str = ""):
    for prefix, relpath in CANONICAL_PLAYBOOKS.items():
        if conv_id and conv_id.startswith(prefix):
            return relpath
    if not artifact_dir:
        return ".agents/playbooks/"
    adir = Path(artifact_dir)
    if not adir.exists():
        return ".agents/playbooks/"
    for pat in ("*MANIFESTO*.md", "*PLAYBOOK*.md", "*ANCHOR*.md"):
        hits = list(adir.glob(pat))
        if hits:
            return hits[0].name
    return ".agents/playbooks/"


def inspect_transcript(transcript_path: str):
    if not transcript_path:
        return 0, ""
    tp = Path(transcript_path)
    if not tp.exists():
        return 0, ""
    checkpoints = 0
    last_assistant = ""
    try:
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


def build_compact_floor_pulse(stall_mins: float = 8.0, frozen_pods=None):
    """Fast (<15ms) live floor summary for Lead auto-injection during ACTIVE waves."""
    frozen_pods = frozen_pods or []
    now = datetime.now(timezone.utc)
    stalls = []
    summary_parts = []
    for name, cid in ACTIVE_PEERS:
        if any(fp and cid.startswith(fp) for fp in frozen_pods):
            summary_parts.append(f"{name}:FROZEN")
            continue
        pdir = BRAIN_DIR / cid
        tp = pdir / ".system_generated" / "logs" / "transcript.jsonl"
        mins = None
        state_tag = ""
        if tp.exists():
            try:
                # Read only last 16KB for speed
                size = tp.stat().st_size
                with tp.open("rb") as f:
                    if size > 16384:
                        f.seek(size - 16384)
                    tail = f.read().decode("utf-8", errors="ignore").splitlines()
                has_bg_running = False
                last_parsed = None
                for ln in reversed(tail):
                    if '"status":"RUNNING"' in ln or '"status": "RUNNING"' in ln:
                        has_bg_running = True
                    if last_parsed is None:
                        m = re.search(r'"created_at"\s*:\s*"([^"]+)"', ln)
                        if m:
                            ts = parse_iso(m.group(1))
                            if ts:
                                mins = (now - ts).total_seconds() / 60.0
                                try:
                                    last_parsed = json.loads(ln)
                                except Exception:
                                    last_parsed = {}
                if isinstance(last_parsed, dict):
                    ltype = last_parsed.get("type", "")
                    ltc = len(last_parsed.get("tool_calls") or [])
                    if ltype == "PLANNER_RESPONSE" and ltc == 0:
                        state_tag = ":WAIT-BG" if has_bg_running else ":IDLE-STOP"
            except Exception:
                pass
        _, qcount, _ = find_queue_status(str(pdir))
        age_txt = f"{mins:.0f}m" if mins is not None else "?"
        is_idle_stop = (state_tag == ":IDLE-STOP" and mins is not None and mins >= 2.0)
        flag = "!" if ((mins is not None and mins >= stall_mins) or is_idle_stop) else ""
        summary_parts.append(f"{name}:{age_txt}{state_tag}{flag}(Q={qcount})")
        if flag:
            stalls.append(f"{name}({cid[:8]}, {age_txt}{state_tag}, Q={qcount})")
    return ", ".join(summary_parts), stalls


def handle_session_start(payload: dict, state: dict):
    mode = str(state.get("mode", "PARKED")).upper()
    wave = state.get("wave", "Classic Card Games")
    conv_id = str(payload.get("conversationId", ""))
    qname, qcount, qnext = find_queue_status(payload.get("artifactDirectoryPath", ""))
    pb = find_playbook_name(payload.get("artifactDirectoryPath", ""), conv_id)
    msg = (
        f"[STUDIO BOOT ANCHOR] Wave='{wave}' | Mode={mode}. "
        f"Mandatory anchors: AGENTS.md (§1-§6, zero truncation), docs/north_star_benchmarks/ (14 plates + Bible), & .agents/gold_exemplars.md (live Gold Wins). "
        f"Playbook={pb or 'create/read yours'}; Queue={qname or 'create <LANE>_WORK_QUEUE.md'} ({qcount} open"
        + (f"; next: {qnext}" if qnext else "")
        + "). LAWS: (1) ZERO /100 self-ratings, ZERO hype, DEFECTS FIRST. "
        "(2) Finish queue while ACTIVE -> auto-hunt the biggest remaining craft gap, refill queue, & keep improving. "
        "(3) Spot ANY fault in another AI's work/process -> immediately message BOTH that pod AND Lead (ffcb9624)."
    )
    return {"injectSteps": [{"systemMessage": {"systemMessage": msg}}]}


def handle_pre_invocation(payload: dict, state: dict):
    # Do NOT gate on invocationNum == 0: active pods stay inside 100+ step turns for 30-60m,
    # so gating on 0 silently disables mid-turn Post-Compression Re-Anchor, 50-step Anti-Drift,
    # and Lead's live Floor Pulse! All injections below are strictly idempotent via .hook_state.json.
    conv_id = str(payload.get("conversationId", "unknown"))
    adir = payload.get("artifactDirectoryPath", "")
    tpath = payload.get("transcriptPath", "")
    steps = int(payload.get("initialNumSteps", 0) or 0)
    mode = str(state.get("mode", "PARKED")).upper()
    drift_interval = int(state.get("driftStepInterval", 50) or 50)
    pulse_mins = float(state.get("leadFloorPulseMinutes", 6) or 6)
    daily_mins = float(state.get("leadDailyMinutes", 25) or 25)
    now_ts = int(time.time())

    hook_state_path = (Path(adir) / "scratch" / ".hook_state.json") if adir else None
    hstate = read_json_safe(hook_state_path, {}) if hook_state_path else {}
    rec = hstate.get(conv_id, {})

    # Fast-path throttle on inner tool steps when neither compaction nor timers can fire,
    # while ALWAYS checking every 20s (or on invocationNum == 0 / drift bucket boundary).
    inv_num = int(payload.get("invocationNum", 0) or 0)
    last_checked = int(rec.get("updatedAt", 0) or 0)
    last_bucket = int(rec.get("lastDriftBucket", steps // max(1, drift_interval)))
    curr_bucket = steps // max(1, drift_interval)
    if inv_num != 0 and curr_bucket == last_bucket and (now_ts - last_checked) < 20:
        return {}

    checkpoints, _ = inspect_transcript(tpath)
    last_cp = rec.get("lastCheckpointCount")

    qname, qcount, qnext = find_queue_status(adir)
    pb = find_playbook_name(adir, conv_id)

    injections = []

    # 1) Post-Compression Re-Anchor (every pod) or 50-step Anti-Drift Pulse (ACTIVE)
    reason_tag = None
    if last_cp is not None and checkpoints > int(last_cp):
        reason_tag = f"POST-COMPRESSION RE-ANCHOR (CHECKPOINT #{checkpoints} DETECTED)"
    elif mode == "ACTIVE" and curr_bucket > last_bucket:
        reason_tag = f"ACTIVE-WAVE ANTI-DRIFT PULSE (step {steps})"

    if reason_tag:
        lead_extra = (
            " 6) LEAD PM RULES: Use 4-line surgical briefs, reject zero-screenshot PRs, pin verified wins to .agents/gold_exemplars.md, and never deploy without fresh release_gate_receipt.json & passing north_star_gate_report.json."
            if conv_id.startswith(LEAD_PREFIX)
            else ""
        )
        _, gate_summary = summarize_north_star_gate()
        msg = (
            f"[{reason_tag}] Studio Mode={mode} | Wave='{state.get('wave', '')}'. "
            f"LIVE BENCHMARK STATUS -> {gate_summary}. "
            f"1) Re-read {pb or 'your Playbook'}, {qname or 'your *QUEUE*.md'}, .agents/gold_exemplars.md, & docs/north_star_benchmarks/ before acting. "
            f"2) Queue status: {qcount} unchecked item(s)"
            + (f" — NEXT: {qnext}." if qnext else " (EMPTY — if ACTIVE, immediately attack the #1 failing gap in north_star_gate_report.json & refill Q items!).")
            + " 3) ZERO /100 self-ratings, ZERO hype, ZERO fine-tuning patchwork while North Star Sample Gate is FAIL — attack structural visual/camera/UI/audio gaps FIRST. "
            "4) Compare live crops pixel-for-pixel via scripts/north_star_visual_gate.py against docs/north_star_benchmarks/ (01b/02b/03c/04b/05-09). "
            "5) Spot ANY flaw in a peer AI's output/process -> do NOT hesitate: notify BOTH that pod AND Lead (ffcb9624) immediately."
            + lead_extra
        )
        injections.append({"systemMessage": {"systemMessage": msg}})

    # 1b) Global Disk-Low Guard (< 2.5 GB free on C: alerts ANY pod before Playwright hits ENOSPC!)
    if mode == "ACTIVE":
        try:
            free_gb = shutil.disk_usage(str(AGENTS_DIR)).free / (1024 ** 3)
            last_disk_warn = int(rec.get("lastDiskWarnAt", 0) or 0)
            if free_gb < 2.5 and (now_ts - last_disk_warn) >= 300:
                injections.append({
                    "systemMessage": {
                        "systemMessage": (
                            f"[DISK-LOW GUARD] Only {free_gb:.2f} GB free on C: (<2.5 GB)! "
                            "Delete orphaned _edge_* / playwright browser profiles immediately and reuse ONE --disk-cache-size=1048576 profile deleted in finally."
                        )
                    }
                })
                rec["lastDiskWarnAt"] = now_ts
        except Exception:
            pass

    # 2) Lead-Specific Auto Floor Pulse & Visual/Ear Daily Enforcement (ACTIVE wave only!)
    if mode == "ACTIVE" and conv_id.startswith(LEAD_PREFIX):
        last_pulse = int(rec.get("lastLeadFloorPulseAt", 0) or 0)
        last_daily = int(rec.get("lastLeadDailyAt", 0) or 0)
        if last_pulse == 0:
            rec["lastLeadFloorPulseAt"] = now_ts
        elif (now_ts - last_pulse) >= int(pulse_mins * 60):
            summary, stalls = build_compact_floor_pulse(
                stall_mins=float(state.get("stallAlertMinutes", 8) or 8),
                frozen_pods=state.get("frozenPods", []),
            )
            stall_txt = (
                f" STALL/IDLE-STOP ALERTS: {'; '.join(stalls)} — check/nudge immediately!"
                if stalls
                else f" No >={int(float(state.get('stallAlertMinutes', 5) or 5))}m stalls or IDLE-STOPs detected."
            )
            disk_alert = ""
            try:
                free_gb = shutil.disk_usage(str(AGENTS_DIR)).free / (1024 ** 3)
                if free_gb < 3.0:
                    disk_alert = f" DISK-LOW ALERT: {free_gb:.2f} GB free (<3.0 GB) — purge orphaned Edge/Playwright caches immediately!"
            except Exception:
                pass
            injections.append({
                "systemMessage": {
                    "systemMessage": f"[LEAD AUTO FLOOR PULSE] {summary}.{stall_txt}{disk_alert}"
                }
            })
            rec["lastLeadFloorPulseAt"] = now_ts

        if last_daily == 0:
            rec["lastLeadDailyAt"] = now_ts
        elif (now_ts - last_daily) >= int(daily_mins * 60):
            injections.append({
                "systemMessage": {
                    "systemMessage": (
                        "[LEAD AUTO VISUAL/EAR DAILY & $30 AESTHETIC KILL-CHECK] "
                        "Open live :4173 GPU PNGs literally side-by-side against docs/north_star_benchmarks/ (02b/04b/05-09) AND listen to raw MP3s via read_file. "
                        "Ask cold: 'Would a buyer pay $30 or $1.49?' BAN celebrating '0px overlap' while materials, lighting, cast shadows, sculpted brass HUD, or 85%+ Straight-On 0° Multi-Camera cuts remain below North Star! "
                        "Pin verified $30 wins to .agents/gold_exemplars.md and reject gaps back to owners immediately."
                    )
                }
            })
            rec["lastLeadDailyAt"] = now_ts

    rec["lastCheckpointCount"] = checkpoints
    rec["lastDriftBucket"] = curr_bucket
    rec["updatedAt"] = now_ts
    if hook_state_path:
        hstate[conv_id] = rec
        write_json_safe(hook_state_path, hstate)

    if not injections:
        return {}
    return {"injectSteps": injections, "terminationBehavior": ""}


def handle_pre_tool_use(payload: dict, state: dict):
    tool = payload.get("toolCall") or {}
    tname = str(tool.get("name", ""))
    args = tool.get("args") or {}

    # 1) Hard Archived-Agent Firewall: never message inactive/archived IDs (even after compression!)
    if tname == "send_message":
        recip = str(args.get("Recipient", "")).strip()
        for rid in RETIRED_IDS:
            if recip.startswith(rid):
                return {
                    "decision": "deny",
                    "reason": (
                        f"ARCHIVED-AGENT FIREWALL: Recipient '{recip}' is an inactive/archived seat ({rid}). "
                        "Consult AGENTS.md §3 for the active visible 7-seat roster."
                    ),
                }
        return {"decision": "allow"}

    # 1b) Active-Wave Timer-Nap Firewall (blocks >180s passive sleeps AND chained back-to-back sleeps!)
    conv_id = str(payload.get("conversationId", ""))
    adir = payload.get("artifactDirectoryPath", "")
    hook_state_path = (Path(adir) / "scratch" / ".hook_state.json") if adir else None

    if tname in ("run_command", "edit_file", "write_file") and hook_state_path and conv_id:
        try:
            hs = read_json_safe(hook_state_path, {})
            rec = hs.get(conv_id, {})
            if rec.get("consecutiveSchedules", 0) != 0:
                rec["consecutiveSchedules"] = 0
                hs[conv_id] = rec
                write_json_safe(hook_state_path, hs)
        except Exception:
            pass

    if tname == "schedule":
        mode = str(state.get("mode", "PARKED")).upper()
        frozen_pods = [str(x) for x in state.get("frozenPods", [])]
        is_frozen = any(fp and conv_id.startswith(fp) for fp in frozen_pods)
        is_lead = conv_id.startswith(LEAD_PREFIX)
        dur = args.get("DurationSeconds")
        if mode == "ACTIVE" and not is_frozen and dur is not None:
            try:
                dur_val = int(dur)
            except Exception:
                dur_val = 0
            if dur_val > 180:
                return {
                    "decision": "deny",
                    "reason": (
                        f"TIMER-NAP FIREWALL (AGENTS.md §1): schedule(DurationSeconds={dur_val}) > 180s is blocked during ACTIVE waves unless your seat is in frozenPods. "
                        "Do NOT sleep in 10-15m polling loops — immediately audition/inspect your weakest remaining raw asset, scene, or mechanic cold!"
                    ),
                }
            if not is_lead and hook_state_path and conv_id:
                hs = read_json_safe(hook_state_path, {})
                rec = hs.get(conv_id, {})
                consec = int(rec.get("consecutiveSchedules", 0) or 0)
                if consec >= 1:
                    return {
                        "decision": "deny",
                        "reason": (
                            "TIMER-NAP CHAIN FIREWALL (AGENTS.md §1): Back-to-back schedule() calls without doing real audit/build work in between are blocked during ACTIVE waves. "
                            "Immediately inspect your weakest remaining raw asset, live frame, or interactive mechanic cold instead of chaining timers!"
                        ),
                    }
                rec["consecutiveSchedules"] = consec + 1
                hs[conv_id] = rec
                write_json_safe(hook_state_path, hs)
        return {"decision": "allow"}

    # 1c) AGENTS.md Hard Byte-Cap Guard (prevents silent >24KB Antigravity rule truncation!)
    if tname in ("edit_file", "write_file"):
        target_path = str(args.get("Path", "")).replace("\\", "/")
        if target_path.lower().endswith("/agents.md") or target_path.lower() == "agents.md":
            p = Path(args.get("Path", ""))
            projected = 0
            if tname == "write_file":
                projected = len(str(args.get("Content", "")).encode("utf-8"))
            elif p.exists():
                cur = p.read_text(encoding="utf-8", errors="ignore")
                edits = args.get("Edits") or ([{"Target": args.get("Target", ""), "Replacement": args.get("Replacement", "")}] if args.get("Target") else [])
                new_text = cur
                for ed in edits:
                    t_s = str(ed.get("Target", ""))
                    r_s = str(ed.get("Replacement", ""))
                    if t_s:
                        new_text = new_text.replace(t_s, r_s)
                projected = len(new_text.encode("utf-8"))
            if projected > 21500:
                return {
                    "decision": "deny",
                    "reason": (
                        f"AGENTS.MD SIZE CAP FIREWALL: Projected AGENTS.md size is {projected} bytes (> 21,500 byte safety cap; Antigravity truncates > 24,000 bytes). "
                        "Keep AGENTS.md ultra-dense (<20KB) and put lengthy details in .agents/playbooks/*.md or docs/north_star_benchmarks/."
                    ),
                }
        return {"decision": "allow"}

    # 2) Hard Live-Deploy Sensory & Aesthetic Release Gate (covers both git push gh-pages AND deploy scripts!)
    if tname == "run_command":
        cmd = str(args.get("CommandLine", ""))
        is_gh_pages_push = bool(
            re.search(r"\bgit\s+push\b[^\n;]*\bgh-pages\b", cmd, re.I)
            or re.search(r"deploy[^\n;\s]*gh[_-]pages", cmd, re.I)
        )
        if is_gh_pages_push:
            receipt = read_json_safe(RELEASE_RECEIPT_PATH, None)
            now_ts = int(time.time())
            problems = []
            if not isinstance(receipt, dict):
                problems.append("missing .agents/release_gate_receipt.json")
            else:
                ts = int(receipt.get("verifiedAtEpoch", 0) or 0)
                if now_ts - ts > 2700:
                    problems.append("receipt older than 45m (re-verify current dist/ live!)")
                if int(receipt.get("venuesInspected", 0) or 0) < 6:
                    problems.append(f"venuesInspected={receipt.get('venuesInspected', 0)} (< 6 venues)")
                if not receipt.get("rawAudioEarChecked"):
                    problems.append("rawAudioEarChecked != true")
                if int(receipt.get("tscErrors", 1)) != 0:
                    problems.append(f"tscErrors={receipt.get('tscErrors')}")
                if not receipt.get("vitestPassed"):
                    problems.append("vitestPassed != true")
                if not receipt.get("auditorInteractiveSignOff"):
                    problems.append("auditorInteractiveSignOff != true (all 8 games must be played interactively!)")
                if not receipt.get("aestheticParityChecked"):
                    problems.append("aestheticParityChecked != true (side-by-side 01b/02b/03c/04b visual-craft gate required!)")
                if int(receipt.get("castInspected", 0) or 0) < 10:
                    problems.append(f"castInspected={receipt.get('castInspected', 0)} (< 10 cast)")
                if int(receipt.get("decksInspected", 0) or 0) < 10:
                    problems.append(f"decksInspected={receipt.get('decksInspected', 0)} (< 10 decks)")
                if int(receipt.get("gamesPlayed", 0) or 0) < 8:
                    problems.append(f"gamesPlayed={receipt.get('gamesPlayed', 0)} (< 8 games)")
                if not receipt.get("safeAreaTested"):
                    problems.append("safeAreaTested != true (Pixel 11 Pro XL 48px/24px safe-area check required!)")
                if not receipt.get("mixedAudioVerified"):
                    problems.append("mixedAudioVerified != true (real-gain phone-speaker mixed audio check required!)")
                if not receipt.get("zeroHandClips"):
                    problems.append("zeroHandClips != true (400% hand-wrap crop zero-clip check required!)")
            ns_ok, ns_summary = summarize_north_star_gate()
            ns_rep = read_json_safe(NORTH_STAR_GATE_PATH, None)
            if not ns_ok:
                problems.append(ns_summary)
            elif isinstance(ns_rep, dict) and (now_ts - int(ns_rep.get("generatedAtEpoch", 0) or 0)) > 2700:
                problems.append("north_star_gate_report.json older than 45m (re-run scripts/north_star_visual_gate.py!)")
            if problems:
                return {
                    "decision": "deny",
                    "reason": (
                        "RELEASE GATE FIREWALL (AGENTS.md §1): Blocked gh-pages deploy because sensory/aesthetic release gate is incomplete: "
                        + "; ".join(problems)
                        + ". Inspect ALL 6 venues + side-by-side 02b/04b aesthetic parity + raw MP3s + 8-game interactive play + tsc/Vitest, and stamp .agents/release_gate_receipt.json first."
                    ),
                }
        return {"decision": "allow"}

    return {"decision": "allow"}


def handle_stop(payload: dict, state: dict):
    term_reason = str(payload.get("terminationReason", ""))
    fully_idle = bool(payload.get("fullyIdle", False))
    exec_num = int(payload.get("executionNum", 0) or 0)
    cont_active = bool(payload.get("continuationActive", False))
    conv_id = str(payload.get("conversationId", ""))
    adir = payload.get("artifactDirectoryPath", "")
    tpath = payload.get("transcriptPath", "")

    if term_reason != "NO_TOOL_CALL" or not fully_idle:
        return {}

    # Never trap ephemeral helper subagents (e.g., image-generator) in studio Stop hooks —
    # enforce anti-idle / anti-hype strictly on the 7 core visible studio seats!
    core_seat_prefixes = (LEAD_PREFIX,) + tuple(cid[:8] for _, cid in ACTIVE_PEERS)
    if conv_id and not any(conv_id.startswith(p) for p in core_seat_prefixes):
        return {}

    mode = str(state.get("mode", "PARKED")).upper()
    frozen_pods = [str(x) for x in state.get("frozenPods", [])]
    max_continues = int(state.get("maxAutoContinuesPerTurn", 8) or 8)

    _, last_msg = inspect_transcript(tpath)

    # 1) Anti-Self-Rating & Anti-Hype Catch (ACTIVE wave, single-shot only so it never loops)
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
        if HYPE_CLAIM_RE.search(last_msg):
            return {
                "decision": "continue",
                "reason": (
                    "ANTI-HYPE HOOK VIOLATION (AGENTS.md §1): Remove banned hype adjectives ('stunning', 'gorgeous', 'masterpiece', 'ESPN perfection', etc.). "
                    "Replace with evidence-anchored facts (or pin a specific verified win to .agents/gold_exemplars.md) and lead with DEFECTS FIRST."
                ),
            }
        ns_ok, ns_summary = summarize_north_star_gate()
        if not ns_ok and PREMATURE_VICTORY_RE.search(last_msg):
            return {
                "decision": "continue",
                "reason": (
                    f"NORTH STAR SAMPLE-GATE ANTI-DELTA-BIAS FIREWALL: Blocked premature victory / 'close to $30' claim because {ns_summary}. "
                    "Stop celebrating incremental deltas! Attack the exact failing sample gaps above until scripts/north_star_visual_gate.py passes!"
                ),
            }

    # 2) Anti-Idle & Auto-Hunt Self-Refill Circuit Breaker (ACTIVE wave only)
    if mode != "ACTIVE":
        return {}
    if any(fp and conv_id.startswith(fp) for fp in frozen_pods):
        return {}
    if exec_num >= max_continues:
        return {}
    # Require explicit line-anchored status marker so quoting BLOCKED_ON_PRODUCER in prose never bypasses Stop!
    if last_msg and ESCAPE_TOKEN_RE.search(last_msg):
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
        elif event == "PreToolUse":
            out = handle_pre_tool_use(payload, state)
        elif event == "Stop":
            out = handle_stop(payload, state)
        else:
            out = {}

        sys.stdout.write(json.dumps(out))
    except Exception:
        sys.stdout.write("{}")


if __name__ == "__main__":
    main()
