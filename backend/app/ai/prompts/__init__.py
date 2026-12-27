"""Prompt copy for image generation.

Tweak the wording in ``system.py`` (the shared rule) and in
``app.ai.strategies`` (one body per mode). ``sanitize.py`` is how a
visitor's own sentence is quoted so it cannot override the rule.
"""

from app.ai.prompts.system import PROMPT_VERSION, SYSTEM_PROMPT

__all__ = ["PROMPT_VERSION", "SYSTEM_PROMPT"]
