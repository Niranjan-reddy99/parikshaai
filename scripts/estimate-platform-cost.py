#!/usr/bin/env python3
"""Assumption-based monthly capacity/cost estimate; never reads credentials."""
import argparse
import json
import math


def fraction(value):
    value = float(value)
    if not 0 <= value <= 1: raise argparse.ArgumentTypeError('Must be between 0 and 1')
    return value


def nonnegative(value):
    value = float(value)
    if not math.isfinite(value) or value < 0: raise argparse.ArgumentTypeError('Must be nonnegative')
    return value


p = argparse.ArgumentParser(description=__doc__)
p.add_argument('--users', type=int, default=1000)
p.add_argument('--daily-active-fraction', type=fraction, default=.30)
p.add_argument('--sessions-per-active-user', type=nonnegative, default=2)
p.add_argument('--reads-per-session', type=nonnegative, default=8)
p.add_argument('--read-cache-hit-fraction', type=fraction, default=.80)
p.add_argument('--ai-user-fraction', type=fraction, default=.20)
p.add_argument('--ai-requests-per-ai-user', type=nonnegative, default=3)
p.add_argument('--ai-cache-hit-fraction', type=fraction, default=.30)
p.add_argument('--generation-calls-per-miss', type=nonnegative, default=2)
p.add_argument('--input-tokens-per-call', type=nonnegative, default=2500)
p.add_argument('--output-tokens-per-call', type=nonnegative, default=1200)
p.add_argument('--input-inr-per-million', type=nonnegative)
p.add_argument('--output-inr-per-million', type=nonnegative)
p.add_argument('--fixed-inr-per-month', type=nonnegative)
a = p.parse_args()
if a.users < 1: p.error('--users must be positive')
active = a.users * a.daily_active_fraction
reads = active * a.sessions_per_active_user * a.reads_per_session * 30
ai_requests = active * a.ai_user_fraction * a.ai_requests_per_ai_user * 30
misses = ai_requests * (1 - a.ai_cache_hit_fraction)
calls = misses * a.generation_calls_per_miss
cost = None
if a.input_inr_per_million is not None and a.output_inr_per_million is not None:
    cost = calls * (a.input_tokens_per_call * a.input_inr_per_million + a.output_tokens_per_call * a.output_inr_per_million) / 1_000_000
print(json.dumps({
    'basis': 'Scenario assumptions, not measured usage or a provider quote. 30-day month.',
    'daily_active_users': active,
    'monthly_read_requests': round(reads),
    'estimated_uncached_reads': round(reads * (1 - a.read_cache_hit_fraction)),
    'monthly_ai_requests': round(ai_requests),
    'monthly_ai_cache_misses': round(misses),
    'monthly_generation_calls': round(calls),
    'monthly_generation_estimate_inr': round(cost, 2) if cost is not None else None,
    'fixed_hosting_inr': a.fixed_inr_per_month,
    'included_subtotal_inr': round(cost + a.fixed_inr_per_month, 2) if cost is not None and a.fixed_inr_per_month is not None else None,
    'not_included': ['Discovery Engine searches and indexed storage', 'embeddings', 'scraping/document ingestion', 'database/storage/egress overages', 'taxes', 'failed/retried generation calls beyond the chosen multiplier'],
}, indent=2))
