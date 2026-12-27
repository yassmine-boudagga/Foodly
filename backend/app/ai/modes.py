"""The three creation modes. Pricing, prompts, and the API all use these keys."""

MODES: tuple[str, ...] = ("enhancer", "custom", "premium")

MODE_LABELS: dict[str, str] = {
    "enhancer": "Enhancer",
    "custom": "Design personnalisé",
    "premium": "Design Premium",
}
