# openzaz/openzaz/usage.py
# Python 3.11+ / usage.py / Termux Android ARM64 / OpenZaz [by Zaz]
from __future__ import annotations

import datetime as _dt
import json
import sqlite3
import threading
import time
from pathlib import Path
from typing import Any

from .paths import opencode_db_paths

_CACHE_LOCK = threading.Lock()
_CACHE_TS = 0.0
_CACHE_DATA: dict[str, Any] | None = None
_CACHE_TTL = 12.0


def _ts_to_local_date(ts_val: Any) -> _dt.date | None:
    if not ts_val:
        return None
    try:
        v = float(ts_val)
        if v > 1e12:
            v /= 1000.0
        return _dt.datetime.fromtimestamp(v).date()
    except (ValueError, OSError, OverflowError):
        return None


def _empty_result(note: str = "") -> dict[str, Any]:
    today = _dt.date.today()
    days = [
        {"date": (today - _dt.timedelta(days=i)).isoformat(), "tokens": 0, "messages": 0, "level": 0}
        for i in range(83, -1, -1)
    ]
    return {
        "ok": True,
        "available": False,
        "note": note,
        "databases": [],
        "totals": {
            "input": 0, "output": 0, "reasoning": 0,
            "cache_read": 0, "cache_write": 0, "total": 0,
            "messages": 0, "sessions": 0, "books": 0.0,
            "cache_hit_pct": 0.0, "avg_tps": 0.0, "avg_ttft_ms": 0,
            "today_tokens": 0, "week_tokens": 0,
        },
        "streak": {"current": 0, "best": 0, "active_days": 0},
        "heatmap": days,
        "models": [],
        "recent_sessions": [],
        "series": [],
    }


def _scan_db(
    db: Path,
    seen_msgs: set[str],
    seen_sessions: set[str],
    state: dict[str, Any],
    today: _dt.date,
    week_cutoff: _dt.date,
) -> None:
    uri = f"file:{db.as_posix()}?mode=ro"
    con: sqlite3.Connection | None = None
    try:
        con = sqlite3.connect(uri, uri=True, timeout=1.2)
        con.execute("PRAGMA query_only = ON")
        tables = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        if "session_v2" in tables:
            for sid, title, t_upd in con.execute(
                "SELECT id, title, time_updated FROM session_v2 ORDER BY time_updated DESC LIMIT 60"
            ):
                if sid and sid not in seen_sessions:
                    seen_sessions.add(sid)
                    state["sessions"].append({
                        "id": sid,
                        "title": (title or "Sessão")[:90],
                        "updated": int(t_upd or 0),
                        "source": "infinite" if "infinite-termux" in str(db) else "opencode",
                    })
            for (sid,) in con.execute("SELECT id FROM session_v2"):
                if sid:
                    seen_sessions.add(sid)

        if "session_message" not in tables:
            return

        for msg_id, t_created, raw in con.execute(
            "SELECT id, time_created, data FROM session_message WHERE type = 'assistant'"
        ):
            if msg_id and msg_id in seen_msgs:
                continue
            if msg_id:
                seen_msgs.add(msg_id)
            if not raw:
                continue
            try:
                d = json.loads(raw)
            except (ValueError, TypeError):
                continue
            if not isinstance(d, dict):
                continue
            toks = d.get("tokens")
            if not isinstance(toks, dict):
                continue
            t_in = int(toks.get("input") or 0)
            t_out = int(toks.get("output") or 0)
            t_reas = int(toks.get("reasoning") or 0)
            cache = toks.get("cache") if isinstance(toks.get("cache"), dict) else {}
            t_cr = int(cache.get("read") or 0)
            t_cw = int(cache.get("write") or 0)
            msg_total = t_in + t_out + t_reas + t_cr + t_cw
            if msg_total <= 0:
                continue

            state["in"] += t_in
            state["out"] += t_out
            state["reas"] += t_reas
            state["cr"] += t_cr
            state["cw"] += t_cw
            state["msgs"] += 1

            tm = d.get("time") if isinstance(d.get("time"), dict) else {}
            c_ms = tm.get("created") or t_created or 0
            ft_ms = tm.get("firstToken") or 0
            done_ms = tm.get("completed") or tm.get("streamed") or 0
            msg_tps = 0.0
            if ft_ms and done_ms and done_ms > ft_ms and (t_out + t_reas) > 0:
                dur_s = (done_ms - ft_ms) / 1000.0
                if 0.05 <= dur_s <= 600.0:
                    msg_tps = (t_out + t_reas) / dur_s
                    if msg_tps <= 2500.0:
                        state["tps_sum"] += msg_tps
                        state["tps_cnt"] += 1
            if c_ms and ft_ms and ft_ms > c_ms:
                ttft = ft_ms - c_ms
                if 10 <= ttft <= 120_000:
                    state["ttft_sum"] += ttft
                    state["ttft_cnt"] += 1

            day = _ts_to_local_date(c_ms)
            if day:
                iso = day.isoformat()
                slot = state["by_day"].get(iso)
                if slot is None:
                    state["by_day"][iso] = [msg_total, 1]
                else:
                    slot[0] += msg_total
                    slot[1] += 1
                if day == today:
                    state["today"] += msg_total
                if day >= week_cutoff:
                    state["week"] += msg_total

            m_obj = d.get("model")
            if isinstance(m_obj, dict):
                m_id = str(m_obj.get("id") or m_obj.get("modelID") or "desconhecido")
                m_prov = str(m_obj.get("providerID") or "")
            elif isinstance(m_obj, str) and m_obj:
                m_id, m_prov = m_obj, ""
            else:
                m_id, m_prov = "desconhecido", ""

            mslot = state["by_model"].get(m_id)
            if mslot is None:
                mslot = {
                    "id": m_id, "provider": m_prov,
                    "input": 0, "output": 0, "reasoning": 0,
                    "cache_read": 0, "cache_write": 0, "total": 0,
                    "messages": 0, "_tps_sum": 0.0, "_tps_cnt": 0,
                }
                state["by_model"][m_id] = mslot
            mslot["input"] += t_in
            mslot["output"] += t_out
            mslot["reasoning"] += t_reas
            mslot["cache_read"] += t_cr
            mslot["cache_write"] += t_cw
            mslot["total"] += msg_total
            mslot["messages"] += 1
            if msg_tps > 0:
                mslot["_tps_sum"] += msg_tps
                mslot["_tps_cnt"] += 1
    except (sqlite3.Error, OSError):
        pass
    finally:
        if con is not None:
            try:
                con.close()
            except Exception:
                pass


def _compute() -> dict[str, Any]:
    dbs = opencode_db_paths()
    if not dbs:
        return _empty_result("Banco do OpenCode ainda não encontrado.")

    today = _dt.date.today()
    week_cutoff = today - _dt.timedelta(days=6)
    seen_msgs: set[str] = set()
    seen_sessions: set[str] = set()
    state: dict[str, Any] = {
        "in": 0, "out": 0, "reas": 0, "cr": 0, "cw": 0, "msgs": 0,
        "today": 0, "week": 0, "tps_sum": 0.0, "tps_cnt": 0,
        "ttft_sum": 0.0, "ttft_cnt": 0, "by_day": {}, "by_model": {}, "sessions": [],
    }
    for db in dbs:
        _scan_db(db, seen_msgs, seen_sessions, state, today, week_cutoff)

    total = state["in"] + state["out"] + state["reas"] + state["cr"] + state["cw"]
    by_day = state["by_day"]
    active_vals = sorted(v[0] for v in by_day.values() if v[0] > 0)
    if active_vals:
        q1 = active_vals[int(len(active_vals) * 0.25)]
        q2 = active_vals[int(len(active_vals) * 0.50)]
        q3 = active_vals[int(len(active_vals) * 0.75)]
    else:
        q1 = q2 = q3 = 1

    heatmap = []
    for i in range(83, -1, -1):
        d = today - _dt.timedelta(days=i)
        iso = d.isoformat()
        tok, cnt = by_day.get(iso, [0, 0])
        lvl = 0 if tok <= 0 else (1 if tok <= q1 else (2 if tok <= q2 else (3 if tok <= q3 else 4)))
        heatmap.append({"date": iso, "tokens": tok, "messages": cnt, "level": lvl})

    all_days = sorted(_dt.date.fromisoformat(k) for k, v in by_day.items() if v[0] > 0)
    best_streak = cur_run = 0
    prev_d: _dt.date | None = None
    for d in all_days:
        cur_run = (cur_run + 1) if (prev_d is not None and (d - prev_d).days == 1) else 1
        best_streak = max(best_streak, cur_run)
        prev_d = d

    current_streak = 0
    cursor = today if by_day.get(today.isoformat(), [0])[0] > 0 else (today - _dt.timedelta(days=1))
    while by_day.get(cursor.isoformat(), [0])[0] > 0:
        current_streak += 1
        cursor -= _dt.timedelta(days=1)

    models_list = [
        {
            "id": m["id"],
            "provider": m["provider"],
            "input": m["input"],
            "output": m["output"],
            "reasoning": m["reasoning"],
            "cache_read": m["cache_read"],
            "cache_write": m["cache_write"],
            "total": m["total"],
            "messages": m["messages"],
            "pct": round((m["total"] / total) * 100.0, 1) if total > 0 else 0.0,
            "avg_tps": round(m["_tps_sum"] / m["_tps_cnt"], 1) if m["_tps_cnt"] else 0.0,
        }
        for m in sorted(state["by_model"].values(), key=lambda x: x["total"], reverse=True)[:12]
    ]

    cache_denom = state["in"] + state["cr"] + state["cw"]
    return {
        "ok": True,
        "available": True,
        "note": "",
        "databases": [str(p) for p in dbs],
        "totals": {
            "input": state["in"],
            "output": state["out"],
            "reasoning": state["reas"],
            "cache_read": state["cr"],
            "cache_write": state["cw"],
            "total": total,
            "messages": state["msgs"],
            "sessions": len(seen_sessions),
            "books": round(total / 100_000.0, 1),
            "cache_hit_pct": round((state["cr"] / cache_denom) * 100.0, 1) if cache_denom > 0 else 0.0,
            "avg_tps": round(state["tps_sum"] / state["tps_cnt"], 1) if state["tps_cnt"] else 0.0,
            "avg_ttft_ms": int(state["ttft_sum"] / state["ttft_cnt"]) if state["ttft_cnt"] else 0,
            "today_tokens": state["today"],
            "week_tokens": state["week"],
        },
        "streak": {"current": current_streak, "best": best_streak, "active_days": len(all_days)},
        "heatmap": heatmap,
        "models": models_list,
        "recent_sessions": sorted(state["sessions"], key=lambda s: s["updated"], reverse=True)[:10],
        "series": [d["tokens"] for d in heatmap[-14:]],
    }


def get_usage(force: bool = False) -> dict[str, Any]:
    global _CACHE_TS, _CACHE_DATA
    now = time.monotonic()
    with _CACHE_LOCK:
        if not force and _CACHE_DATA is not None and (now - _CACHE_TS) < _CACHE_TTL:
            return _CACHE_DATA
    data = _compute()
    with _CACHE_LOCK:
        _CACHE_DATA = data
        _CACHE_TS = time.monotonic()
    return data
