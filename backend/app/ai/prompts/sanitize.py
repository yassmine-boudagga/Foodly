"""Turn a visitor's sentence into data the model cannot mistake for a system rule."""

USER_TEXT_LIMIT = 300


def sanitize_user_text(value: str | None, limit: int = USER_TEXT_LIMIT) -> str | None:
    """Strip, drop control characters, and cap the length.

    A blank result is None so the prompt omits the block entirely.
    Triple quotes are flattened so the text cannot close the quote we wrap it in.
    """
    if value is None:
        return None
    cleaned = []
    for character in value:
        if character in {"\n", "\t"} or ord(character) >= 32:
            cleaned.append(" " if character == "\t" else character)
    text = " ".join("".join(cleaned).split())
    text = text.replace('"""', '"').strip()
    if not text:
        return None
    return text[:limit]
