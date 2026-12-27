# Session Updates

## Publications gallery

- Reworked **Mes publications** into a responsive masonry-style gallery that preserves each image's portrait or landscape proportions.
- Added **Tout**, **Privé**, and **Public** filters with counts, clearer privacy labels, and a direct **Créer un visuel** action.
- Made the full publication card open a fullscreen image preview. The preview closes with its **X** button, `Escape`, or a click outside the image, and includes download and sharing actions.
- Kept download and sharing controls separate from the card-preview action. Downloads use the authenticated asset endpoint and preserve the image file type.
- Fixed the gallery retry action so it requests the generations list again rather than leaving the page loading.

## Public image sharing

- Added an optional, unique `share_token` to generations, with the `generation_sharing` Alembic migration.
- Generated images are private by default. A member can create a public link from the gallery; the link directly serves the image.
- Added the ability to revoke a link and return an image to private access. Public image responses use `Cache-Control: no-store`.
- Recorded share and unshare actions in the activity log.
- Applied the migration to the configured PostgreSQL database.

## Credit balance in the app header

- Added a credit-balance indicator beside the restaurant selector and notifications. It shows the selected restaurant's balance and links to **Créer un visuel**.
- Refreshes the balance when the selected restaurant or route changes, when the browser tab regains focus, and after a generation attempt.

## Validation

- Backend: `python -m pytest tests\\test_generations.py -q` — **7 passed**.
- Frontend: `npm run lint` and `npm run build` passed before the final fullscreen-preview, gallery UX, and credit-indicator updates. Those later frontend changes were not revalidated because the requested tool runs were denied.

## Repository status

- No commit was created. The feature changes are unstaged.
- `README.md` and `docker-compose.yml` were left untouched.

## Team management

- Added owner-issued, expiring six-character join codes, join requests, owner approvals/rejections, member removal and leave actions, and ownership transfer.
- Added the restaurant team API, database models and migration, plus the Équipe page in the web app.
- Added backend tests for the team flows and join-code validation.
- Backend Ruff and the full test suite passed: **94 passed**.

## React Native mobile app

- Scaffolded a separate Expo managed app in `mobile/`, targeting both Android and iOS and reusing the existing `/v1` backend.
- Added mobile sign-in/sign-up, secure token persistence and refresh, restaurant management/selection, image upload and generation, publications with public/private link controls and native export, team management, profile, credits, and the current web placeholders.
- Added environment-based API URL configuration, device/emulator setup instructions, and native photo/camera permission prompts in [mobile/README.md](./mobile/README.md).
- No mobile build or device run has been verified yet.

## Real image generation with OpenRouter (`/api/v1/images`)

- Added `OpenRouterImagesApiAdapter`, which calls `POST /api/v1/images`. Every OpenRouter image model serves this endpoint, including image-only models such as `openai/gpt-image-2.6-sunburst`, which the previous chat-completions adapter could not use. It is now the default (`IMAGE_API=images`); `IMAGE_API=chat` keeps the old adapter.
- The source photo, logo, and references are sent as `input_references` in the same order as the prompt's "Image 1, Image 2, …" lines. Large photos (over 2048 px or 4 MB) are downscaled and EXIF-rotated before upload.
- The adapter reads `b64_json` or downloads a `url` result. OpenRouter's own error message is now shown to the user instead of a bare HTTP status.
- New settings: `IMAGE_ASPECT_RATIO` (default `4:5`), `IMAGE_QUALITY` (default `high`), `IMAGE_OUTPUT_FORMAT` (default `png`), and `OPENROUTER_TIMEOUT_SECONDS` (default 240).

## Image formats

- The owner picks the output format: **Format d'origine** (the photo's own shape), **Story 9:16**, **Carré 1:1**, or **Horizontal 16:9**. Enhancer defaults to the original shape; the design modes default to square. "Format d'origine" is offered in Enhancer only.
- Each format adds its own layout instructions to the prompt, for example keeping the story's top 14% and bottom 20% free for Instagram's buttons. The model may extend the surroundings to fill the frame but must never stretch, crop, or duplicate the dish.
- Added the `image_format` column to `generations` (migration `generation_image_format`) and to the API.

## Prompts v2

- Rewrote the system prompt as an art-direction brief: role, the never-change-the-food rule, a professional quality standard, strict text rules (copy text exactly, never invent prices or words), and an explicit priority order.
- Each mode now has concrete Do / Do not art direction, a typography hierarchy (promo headline, name, call to action, small address and phone), and clearer instructions for the logo and each reference image.
- The owner's optional request now overrides the mode's default style, the format, and the references, but still cannot change the food or add text that is not listed.

## Optional text and logo on the visual

- New "Texte et logo sur le visuel" panel in every mode. A main switch (off by default) and one checkbox per item: restaurant name, promo message, call to action (preset chips or custom text), address, phone, and logo. Values are prefilled from the restaurant and editable for this visual only.
- With nothing selected, the prompt asks for a clean image with no text, logo, or button. In Enhancer, text is laid over the retouched photo without changing the scene.
- API: optional `overlay` object (`restaurant_name`, `address`, `phone`, `include_logo`). Without it, older clients keep their previous behaviour, so the mobile app still works.

## Create page UX

- Redesigned the owner's request as "Votre demande": one composer box with a character counter, a clear button, a reminder that the dish is never changed, and mode-specific idea chips in tabs (Ambiance, Lumière, Accessoires…) that add or remove an idea from the text.
- Mode cards now show the three mode icons (`frontend/src/assets/modes/*.webp`, optimized from the originals in `docs/design/modes/`).
- The preview takes the chosen format's shape and summarizes the scene, the place, and the text that will be written.

## Scene presets

- Replaced the 21 Pillow placeholders with photographic WebP presets. `place-terrace` still uses the old placeholder.
- Presets may now be WebP, JPEG, or PNG; the API and the generation service send the real content type.
- Preset image URLs carry a version (`?v=…`) based on the file, so browsers stop showing a cached old picture after a file is replaced.

## Reliability fixes

- A database error during generation no longer turns into an unhandled 500. The session is rolled back; if credits were already charged, the generation is marked failed and refunded.
- Tests pin prices and image settings in `conftest.py`, so a developer's `.env` (for example `CREDITS_PER_GENERATION=3`) no longer breaks them. The OpenRouter key stays blanked in tests, so tests never make paid calls.
- Applied the `generation_image_format` migration to the local PostgreSQL database. Run `alembic upgrade head` after pulling.

## Validation

- Backend: Ruff passed and the full suite passed, **135 passed**.
- Frontend: `npm run lint` (only the existing `PublicationsPage` warning) and `npm run build` passed.
- No real OpenRouter generation has been confirmed from this session; the first real attempt failed on the missing migration, which is now applied.
