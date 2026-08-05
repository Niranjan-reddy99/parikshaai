"""
One-off: re-run just the PYQ-linking step for existing current_affairs_items rows
using their already-stored embedding, after a threshold recalibration. Avoids
re-spending on tagging/summary/embedding generation for a pure linking re-run.
"""
from config import supabase
from current_affairs_pipeline import find_linked_questions

items = (
    supabase.table("current_affairs_items")
    .select("id, title, embedding")
    .eq("needs_review", False)
    .execute()
    .data
)

for item in items:
    linked_ids = find_linked_questions(supabase, item["embedding"])
    supabase.table("current_affairs_items").update({"linked_question_ids": linked_ids}).eq("id", item["id"]).execute()
    print(f"{item['title'][:60]:60} -> {len(linked_ids)} linked PYQ(s)")
