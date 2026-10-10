"""Best-effort stale-job maintenance, run after the server starts."""


def reset_stuck_jobs(supabase) -> None:
    """Fail interrupted jobs without retrying stale work automatically."""
    try:
        _stuck_jobs = (
            supabase.table("jobs")
            .select("id, pdf_path, paper_id, exam_name, exam_year")
            .eq("status", "processing")
            .execute()
            .data or []
        )
        for _sj in _stuck_jobs:
            _sjid = _sj["id"]
            try:
                supabase.table("jobs").update({
                    "status": "failed",
                    "progress": 0,
                    "error_log": "Server restarted mid-job — marked failed to avoid stale auto-resume. Retry intentionally or re-upload.",
                }).eq("id", _sjid).execute()
                print(f"[startup] Job {_sjid[:8]}: marked failed instead of auto-requeue")
            except Exception as _re:
                supabase.table("jobs").update({
                    "status": "failed",
                    "error_log": f"Server restarted — could not reset stale job cleanly ({_re}). Please retry or re-upload.",
                    "progress": 0,
                }).eq("id", _sjid).execute()
                print(f"[startup] Job {_sjid[:8]}: reset failed — {_re}")

        if not _stuck_jobs:
            pass  # no stuck jobs on clean start
    except Exception as _e:
        print(f"[startup] Could not handle stuck jobs: {_e}")
