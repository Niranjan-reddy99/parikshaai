"""Provider rates are deployment settings, not guessed billing promises."""
import json
import math
import os


def estimate_generation_cost(model, input_tokens, output_tokens):
    """INR estimate for a configured exact model; excludes search/storage fees.

    AI_MODEL_PRICING_JSON maps model IDs to input_inr_per_million and
    output_inr_per_million, using verified rates from the billing account.
    Unknown rates return no cost fields, rather than claiming free generation.
    """
    try:
        rates = json.loads(os.getenv('AI_MODEL_PRICING_JSON', '{}'))
        rate = rates.get(str(model).rsplit('/', 1)[-1])
        if not isinstance(rate, dict):
            return {}
        prices = [float(rate[key]) for key in ('input_inr_per_million', 'output_inr_per_million')]
        if any(not math.isfinite(p) or p < 0 for p in prices):
            return {}
        cost = (max(0, int(input_tokens)) * prices[0] + max(0, int(output_tokens)) * prices[1]) / 1_000_000
        return {'cost_inr': round(cost, 4), 'cost_paise': round(cost * 100, 2), 'cost_is_estimate': True}
    except (ValueError, TypeError, KeyError, AttributeError):
        return {}
