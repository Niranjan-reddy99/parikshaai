import os
import sys
import time
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv

# Ensure backend/ is in the PYTHONPATH
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from config import supabase
from main import _parse_leaderboard_commission

def main():
    print("🚀 Starting leaderboard pre-aggregation backfill script...")
    
    # 1. Fetch all user attempts from Supabase in batches of 1,000
    all_attempts = []
    offset = 0
    batch_size = 1000
    
    print("📥 Fetching all user attempts from 'user_attempts' table...")
    while True:
        try:
            res = supabase.table("user_attempts").select(
                "firebase_uid, is_correct, exam_name, attempted_at"
            ).range(offset, offset + batch_size - 1).execute()
            
            rows = res.data or []
            if not rows:
                break
            
            all_attempts.extend(rows)
            print(f"   Fetched {len(all_attempts)} attempts...")
            
            if len(rows) < batch_size:
                break
            offset += batch_size
        except Exception as e:
            print(f"❌ Error fetching attempts at offset {offset}: {e}")
            sys.exit(1)
            
    print(f"✅ Successfully fetched {len(all_attempts)} attempts total.")
    
    if not all_attempts:
        print("ℹ️ No attempts found to backfill. Exiting.")
        return

    # 2. Aggregate attempts in memory
    print("⚙️ Aggregating attempt statistics in memory...")
    # Key: (firebase_uid, commission, period_start)
    # Value: { attempted_count, correct_count, score, last_attempt_at }
    aggregates = {}
    
    for row in all_attempts:
        uid = str(row.get("firebase_uid") or "").strip()
        if not uid:
            continue
            
        exam_name = str(row.get("exam_name") or "").strip()
        commission = _parse_leaderboard_commission(exam_name) if exam_name else "GENERAL"
        
        attempted_at_raw = row.get("attempted_at")
        try:
            dt = datetime.fromisoformat(attempted_at_raw.replace("Z", "+00:00")).astimezone(timezone.utc)
        except Exception:
            dt = datetime.now(timezone.utc)
            
        is_correct = bool(row.get("is_correct"))
        points = 10 if is_correct else 2
        correct_inc = 1 if is_correct else 0
        
        # Calculate three periods
        all_time_start = "1970-01-01"
        monthly_start = dt.date().replace(day=1).isoformat()
        weekly_start = (dt.date() - timedelta(days=dt.date().weekday())).isoformat()
        
        for period in [all_time_start, monthly_start, weekly_start]:
            key = (uid, commission, period)
            if key not in aggregates:
                aggregates[key] = {
                    "firebase_uid": uid,
                    "commission": commission,
                    "period_start": period,
                    "attempted_count": 0,
                    "correct_count": 0,
                    "score": 0,
                    "last_attempt_at": dt
                }
            
            agg = aggregates[key]
            agg["attempted_count"] += 1
            agg["correct_count"] += correct_inc
            agg["score"] += points
            if dt > agg["last_attempt_at"]:
                agg["last_attempt_at"] = dt

    print(f"✅ Aggregation complete. Computed {len(aggregates)} pre-aggregated leaderboard rows.")

    # 3. Format payload and upsert into leaderboard_stats in chunks of 500
    records = []
    for key, val in aggregates.items():
        records.append({
            "firebase_uid": val["firebase_uid"],
            "commission": val["commission"],
            "period_start": val["period_start"],
            "attempted_count": val["attempted_count"],
            "correct_count": val["correct_count"],
            "score": val["score"],
            "last_attempt_at": val["last_attempt_at"].isoformat()
        })
        
    print("📤 Clearing existing stats & uploading pre-aggregated records to 'leaderboard_stats' table...")
    
    # Optional: Clear leaderboard_stats before backfill
    try:
        supabase.table("leaderboard_stats").delete().neq("firebase_uid", "").execute()
        print("   Cleared existing leaderboard_stats records.")
    except Exception as e:
        print(f"   Note: Failed to clear leaderboard_stats (table might not exist yet or empty): {e}")

    chunk_size = 500
    uploaded = 0
    
    for i in range(0, len(records), chunk_size):
        chunk = records[i:i + chunk_size]
        try:
            supabase.table("leaderboard_stats").upsert(chunk).execute()
            uploaded += len(chunk)
            print(f"   Uploaded {uploaded}/{len(records)} rows...")
        except Exception as e:
            print(f"❌ Error uploading chunk starting at index {i}: {e}")
            sys.exit(1)
            
    print("🎉 Leaderboard pre-aggregation backfill completed successfully!")

if __name__ == "__main__":
    main()
