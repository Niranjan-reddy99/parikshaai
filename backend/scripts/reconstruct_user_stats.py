import os
import sys
import time
from datetime import datetime, timezone, timedelta
from dotenv import load_dotenv

# Ensure backend/ is in path
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from config import supabase

def reconstruct_stats():
    print("🚀 Starting user stats cache reconstruction/backfill script...")
    
    # 1. Fetch all user attempts from Supabase
    all_attempts = []
    offset = 0
    batch_size = 1000
    
    print("📥 Fetching all user attempts from 'user_attempts' table...")
    while True:
        try:
            res = supabase.table("user_attempts").select(
                "firebase_uid, is_correct, subject, attempted_at"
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
        print("ℹ️ No attempts found to reconstruct. Exiting.")
        return

    # 2. Group by firebase_uid
    print("⚙️ Grouping attempts by user ID...")
    user_attempts_map = {}
    for row in all_attempts:
        uid = str(row.get("firebase_uid") or "").strip()
        if not uid:
            continue
        if uid not in user_attempts_map:
            user_attempts_map[uid] = []
        user_attempts_map[uid].append(row)

    print(f"⚙️ Aggregating statistics for {len(user_attempts_map)} users...")
    
    records_to_upsert = []
    for uid, attempts in user_attempts_map.items():
        by_subj = {}
        daily = {}
        xp = 0
        last_active = None
        
        # Sort attempts by attempted_at to calculate streaks
        attempts_sorted = []
        for a in attempts:
            ts = a.get("attempted_at")
            if not ts:
                continue
            try:
                dt = datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(timezone.utc)
            except Exception:
                continue
            attempts_sorted.append((dt, a))
            
        attempts_sorted.sort(key=lambda x: x[0])
        
        # Aggregate statistics
        for dt, a in attempts_sorted:
            subj = str(a.get("subject") or "General").strip()
            is_correct = bool(a.get("is_correct"))
            points = 10 if is_correct else 2
            
            if subj not in by_subj:
                by_subj[subj] = {"correct": 0, "incorrect": 0, "total": 0}
            
            by_subj[subj]["total"] += 1
            if is_correct:
                by_subj[subj]["correct"] += 1
                xp += points
            else:
                by_subj[subj]["incorrect"] += 1
                xp += points
                
            d_str = dt.date().isoformat()
            daily[d_str] = daily.get(d_str, 0) + 1
            
            if last_active is None or dt > last_active:
                last_active = dt
                
        # Calculate daily active streak
        active_dates_sorted = sorted(list(set(daily.keys())), reverse=True)
        streak = 0
        if active_dates_sorted:
            try:
                today = datetime.now(timezone.utc).date()
                last_date = datetime.fromisoformat(active_dates_sorted[0]).date()
                # A streak is maintained if they were active today or yesterday
                if (today - last_date).days <= 1:
                    streak = 1
                    current_date = last_date
                    for next_date_str in active_dates_sorted[1:]:
                        next_date = datetime.fromisoformat(next_date_str).date()
                        if (current_date - next_date).days == 1:
                            streak += 1
                            current_date = next_date
                        elif (current_date - next_date).days == 0:
                            continue
                        else:
                            break
            except Exception:
                streak = 1

        records_to_upsert.append({
            "firebase_uid": uid,
            "by_subject": by_subj,
            "streak": streak,
            "last_active": last_active.date().isoformat() if last_active else None,
            "xp": xp,
            "total_answered": len(attempts_sorted),
            "daily_activity": daily,
            "updated_at": datetime.now(timezone.utc).isoformat()
        })

    print(f"📤 Uploading {len(records_to_upsert)} stats records to 'user_stats_cache' table...")
    
    chunk_size = 200
    uploaded = 0
    for i in range(0, len(records_to_upsert), chunk_size):
        chunk = records_to_upsert[i:i + chunk_size]
        try:
            supabase.table("user_stats_cache").upsert(chunk).execute()
            uploaded += len(chunk)
            print(f"   Uploaded {uploaded}/{len(records_to_upsert)} rows...")
        except Exception as e:
            print(f"❌ Error uploading chunk starting at index {i}: {e}")
            sys.exit(1)
            
    print("🎉 User stats cache reconstruction/backfill completed successfully!")

if __name__ == "__main__":
    reconstruct_stats()
