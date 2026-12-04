"""The illustrated avatars a student can choose (pictures in public/avatars/).

Keep in step with AVATARS in src/lib/avatars.ts. Leaderboards only ever show one
of these ids for other students, never their own photo, so a student's Google
photo is not shown to strangers.
"""
from __future__ import annotations

from typing import Optional

AVATAR_IDS: frozenset[str] = frozenset({
    "teal-blazer", "soft-waves", "round-glasses", "side-part",
    "headscarf", "turban", "silver-hair", "cropped-hair",
})


def clean_avatar_id(value: object) -> Optional[str]:
    """The id if it is one of ours, else None (unknown or bad input is dropped)."""
    return value if isinstance(value, str) and value in AVATAR_IDS else None
