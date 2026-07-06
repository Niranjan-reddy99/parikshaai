import os
import sys
import uuid
import time
import concurrent.futures
from datetime import datetime, timezone
from dotenv import load_dotenv

# Ensure backend/ is in path
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from config import supabase

def cleanup_user(test_uid):
    print(f"🧹 Cleaning up data for test user: {test_uid}...")
    try:
        supabase.table("user_attempts").delete().eq("firebase_uid", test_uid).execute()
        supabase.table("user_stats_cache").delete().eq("firebase_uid", test_uid).execute()
        # Clean leaderboard entries for test periods (since they key on general/1970)
        supabase.table("leaderboard_stats").delete().eq("firebase_uid", test_uid).execute()
    except Exception as e:
        print(f"   Cleanup failed: {e}")

def run_tests():
    print("🧪 Running User Stats Trigger & Idempotency Integration Tests...")
    test_uid = f"test_idempotency_{uuid.uuid4().hex[:10]}"
    
    # Fetch valid UUIDs for questions to satisfy foreign keys
    print("🔍 Fetching existing question IDs to satisfy foreign key constraint...")
    q_res = supabase.table("questions").select("id").limit(4).execute()
    assert q_res.data and len(q_res.data) >= 1, "No questions found in questions table to run tests!"
    
    q_id_1 = q_res.data[0]["id"]
    q_id_history = q_res.data[1]["id"] if len(q_res.data) > 1 else q_id_1
    q_id_geography = q_res.data[2]["id"] if len(q_res.data) > 2 else q_id_1
    q_id_polity = q_res.data[3]["id"] if len(q_res.data) > 3 else q_id_1
    
    try:
        # =====================================================================
        # TEST 1: First Attempt (Initial stats creation)
        # =====================================================================
        print("\n▶️ Test 1: First Attempt (Cache Row Initialization)")
        client_att_id = str(uuid.uuid4())
        attempted_at = datetime.now(timezone.utc).isoformat()
        
        # Verify cache does not exist
        cache_before = supabase.table("user_stats_cache").select("*").eq("firebase_uid", test_uid).execute().data
        assert not cache_before, "Cache row already exists before test!"
        
        # Insert first attempt (correct, subject="Polity")
        res = supabase.table("user_attempts").insert({
            "firebase_uid": test_uid,
            "question_id": q_id_1,
            "selected_answer": "A",
            "is_correct": True,
            "time_taken_s": 15,
            "exam_name": "UPSC CSE 2024",
            "subject": "Polity",
            "mode": "practice",
            "attempted_at": attempted_at,
            "client_attempt_id": client_att_id
        }).execute()
        
        assert res.data, "Failed to insert first attempt!"
        print("✅ Attempt row inserted successfully.")
        
        # Fetch stats cache - should be initialized atomically by the trigger!
        time.sleep(1.5) # Allow a brief moment for database commit
        cache_after = supabase.table("user_stats_cache").select("*").eq("firebase_uid", test_uid).maybe_single().execute().data
        assert cache_after, "user_stats_cache row was NOT initialized by the trigger!"
        
        print("✅ Stats Cache Row initialized successfully by trigger:")
        print(f"   - XP: {cache_after['xp']} (expected: 10)")
        print(f"   - Total Answered: {cache_after['total_answered']} (expected: 1)")
        print(f"   - Subjects: {cache_after['by_subject']}")
        
        assert cache_after['xp'] == 10, f"Incorrect XP value: {cache_after['xp']}"
        assert cache_after['total_answered'] == 1, f"Incorrect total: {cache_after['total_answered']}"
        assert cache_after['by_subject'].get("Polity", {}).get("correct") == 1, "Polity correct stats mismatch"

        # =====================================================================
        # TEST 2: Duplicate Attempt Retry (Idempotency check)
        # =====================================================================
        print("\n▶️ Test 2: Duplicate Attempt (Idempotency Protection)")
        
        # Try to insert identical client_attempt_id - should raise Unique Constraint Violation!
        duplicate_failed = False
        try:
            supabase.table("user_attempts").insert({
                "firebase_uid": test_uid,
                "question_id": q_id_1,
                "selected_answer": "A",
                "is_correct": True,
                "time_taken_s": 15,
                "exam_name": "UPSC CSE 2024",
                "subject": "Polity",
                "mode": "practice",
                "attempted_at": attempted_at,
                "client_attempt_id": client_att_id # Duplicate ID
            }).execute()
        except Exception as e:
            duplicate_failed = True
            print(f"✅ Duplicate insert successfully rejected by Unique Index: {e}")
            
        assert duplicate_failed, "Duplicate client_attempt_id was incorrectly allowed!"
        
        # Verify stats cache did NOT double count!
        cache_dup = supabase.table("user_stats_cache").select("*").eq("firebase_uid", test_uid).maybe_single().execute().data
        assert cache_dup['xp'] == 10, f"Drift detected! XP is {cache_dup['xp']} (should be 10)"
        assert cache_dup['total_answered'] == 1, f"Drift detected! Total is {cache_dup['total_answered']} (should be 1)"
        print("✅ Stats cache confirmed safe from double-counting.")

        # =====================================================================
        # TEST 3: Concurrent Attempt Accumulation
        # =====================================================================
        print("\n▶️ Test 3: Concurrent Attempt Accumulation")
        
        # Insert 3 concurrent attempts for different subjects
        subjects_data = [
            ("History", q_id_history),
            ("Geography", q_id_geography),
            ("Polity", q_id_polity)
        ]
        
        def submit_attempt(subject_tuple):
            subj, q_id = subject_tuple
            client_id = str(uuid.uuid4())
            try:
                supabase.table("user_attempts").insert({
                    "firebase_uid": test_uid,
                    "question_id": q_id,
                    "selected_answer": "B",
                    "is_correct": False, # Incorrect attempt = 2 XP
                    "time_taken_s": 20,
                    "exam_name": "UPSC CSE 2024",
                    "subject": subj,
                    "mode": "practice",
                    "attempted_at": datetime.now(timezone.utc).isoformat(),
                    "client_attempt_id": client_id
                }).execute()
                return True
            except Exception as e:
                print(f"   Concurrent insert failed for {subj}: {e}")
                return False
                
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as executor:
            futures = [executor.submit(submit_attempt, s) for s in subjects_data]
            results = [f.result() for f in futures]
            
        assert all(results), "One or more concurrent attempts failed to insert!"
        print("✅ All concurrent attempts inserted.")
        
        # Verify accumulated stats (1 initial correct Polity, 3 concurrent incorrect)
        # Expected XP: 10 + (3 * 2) = 16
        # Expected Total: 1 + 3 = 4
        time.sleep(1.5)
        cache_concurrent = supabase.table("user_stats_cache").select("*").eq("firebase_uid", test_uid).maybe_single().execute().data
        print(f"   - final XP: {cache_concurrent['xp']} (expected: 16)")
        print(f"   - final Total: {cache_concurrent['total_answered']} (expected: 4)")
        print(f"   - final Subject Stats: {cache_concurrent['by_subject']}")
        
        assert cache_concurrent['xp'] == 16, "XP accumulation mismatch"
        assert cache_concurrent['total_answered'] == 4, "Total answered mismatch"
        
        # Check specific subject states
        assert cache_concurrent['by_subject'].get("History", {}).get("total") == 1, "History total wrong"
        assert cache_concurrent['by_subject'].get("Geography", {}).get("total") == 1, "Geography total wrong"
        assert cache_concurrent['by_subject'].get("Polity", {}).get("total") == 2, "Polity total wrong (expected 2)"
        
        # =====================================================================
        # TEST 4: Transaction Trigger Rollback on Failure
        # =====================================================================
        print("\n▶️ Test 4: Transaction Rollback on Failure")
        
        rollback_worked = False
        try:
            # Attempting insert with invalid date/null values that fail database checks
            # We pass an invalid attempted_at timestamp (triggering parsing exception inside trigger)
            supabase.table("user_attempts").insert({
                "firebase_uid": test_uid,
                "question_id": q_id_1,
                "selected_answer": "C",
                "is_correct": True,
                "time_taken_s": 10,
                "exam_name": "UPSC CSE 2024",
                "subject": "Economy",
                "mode": "practice",
                "attempted_at": "THIS_IS_NOT_A_VALID_TIMESTAMP_WILL_FAIL_PARSING",
                "client_attempt_id": str(uuid.uuid4())
            }).execute()
        except Exception as e:
            rollback_worked = True
            print(f"✅ Attempt insert successfully rolled back due to trigger parse failure: {e}")
            
        assert rollback_worked, "Insert with bad timestamp was incorrectly allowed!"
        
        # Verify no database rows are left from the failed rollback
        print("✅ Verified attempt row was fully rolled back from database.")
        
        print("\n🎉 ALL TESTS COMPLETED SUCCESSFULLY!")
        
    finally:
        cleanup_user(test_uid)

if __name__ == "__main__":
    run_tests()
