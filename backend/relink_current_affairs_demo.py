"""
One-off: re-run just the PYQ-linking step for existing current_affairs_items rows
using their already-stored embedding, after a threshold/verification recalibration.
Avoids re-spending on tagging/summary/embedding generation for a pure linking re-run.
"""
from config import supabase
from current_affairs_pipeline import find_linked_questions, verify_linked_questions

items = (
    supabase.table("current_affairs_items")
    .select("id, title, summary, embedding")
    .eq("needs_review", False)
    .execute()
    .data
)

for item in items:
    candidates = find_linked_questions(supabase, item["embedding"])
    linked_ids = verify_linked_questions(supabase, item["title"], item["summary"], candidates)
    supabase.table("current_affairs_items").update({"linked_question_ids": linked_ids}).eq("id", item["id"]).execute()
    print(f"{item['title'][:60]:60} -> {len(linked_ids)} linked PYQ(s)")
