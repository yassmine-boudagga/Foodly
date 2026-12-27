import base64
import io
import json

import httpx
import pytest
from PIL import Image
from pydantic import SecretStr

from app.ai.images.decorators import CreditChargingGenerator
from app.ai.images.factory import build_image_generator
from app.ai.images.fake import FakeImageGenerator, watermark
from app.ai.images.openrouter import (
    MAX_INPUT_SIDE,
    OpenRouterImageAdapter,
    OpenRouterImagesApiAdapter,
    UnconfiguredImageGenerator,
    build_chat_payload,
    closest_aspect_ratio,
    prepare_input_image,
)
from app.ai.images.port import GeneratedImage, ImageInput
from app.ai.strategies import CustomDesignStrategy, PromptContext
from app.core.config import get_settings
from app.core.errors import ImageProviderError, ImageProviderUnconfigured, InsufficientCredits


def _png() -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (32, 24), (180, 90, 40)).save(buffer, format="PNG")
    return buffer.getvalue()


def test_factory_uses_the_fake_generator_without_a_key():
    assert isinstance(build_image_generator(get_settings()), FakeImageGenerator)


def test_factory_uses_openrouter_when_the_key_and_model_are_set():
    settings = get_settings().model_copy(
        update={
            "openrouter_api_key": SecretStr("sk-test"),
            "image_model": "google/gemini-2.5-flash-image",
        }
    )
    generator = build_image_generator(settings)
    assert isinstance(generator, OpenRouterImagesApiAdapter)
    assert generator.model == "google/gemini-2.5-flash-image"
    assert generator.url == "https://openrouter.ai/api/v1/images"


def test_factory_uses_chat_completions_when_asked():
    settings = get_settings().model_copy(
        update={
            "openrouter_api_key": SecretStr("sk-test"),
            "image_model": "google/gemini-2.5-flash-image",
            "image_api": "chat",
        }
    )
    generator = build_image_generator(settings)
    assert isinstance(generator, OpenRouterImageAdapter)
    assert generator.url.endswith("/chat/completions")


def test_factory_refuses_a_key_without_a_model():
    settings = get_settings().model_copy(
        update={"openrouter_api_key": SecretStr("sk-test"), "image_model": " "}
    )
    assert isinstance(build_image_generator(settings), UnconfiguredImageGenerator)


def test_fake_generator_paints_a_demo_band():
    source = _png()
    stamped = watermark(source)
    assert stamped.startswith(b"\x89PNG")
    with Image.open(io.BytesIO(source)) as original, Image.open(io.BytesIO(stamped)) as demo:
        assert original.getpixel((0, 0)) != demo.getpixel((0, 0))


def test_chat_payload_uses_image_and_text_modalities():
    plan = CustomDesignStrategy().build(
        PromptContext(restaurant_name="A", references={"background": "Lin clair"})
    )
    images = [ImageInput(_png(), "image/png", role) for role in plan.roles]
    payload = build_chat_payload(model="m", prompt=plan.text, images=images)
    assert payload["modalities"] == ["image", "text"]
    content = payload["messages"][0]["content"]
    assert content[0]["type"] == "text"
    assert len(content) == 1 + len(plan.roles)
    assert content[1]["image_url"]["url"].startswith("data:image/png;base64,")
    assert "Lin clair" in plan.text


async def test_openrouter_adapter_parses_the_images_array():
    raw = _png()
    data_url = "data:image/png;base64," + base64.b64encode(raw).decode()

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        assert body["modalities"] == ["image", "text"]
        assert request.url.path.endswith("/chat/completions")
        assert request.headers["authorization"] == "Bearer sk-test"
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "role": "assistant",
                            "content": "ok",
                            "images": [
                                {"type": "image_url", "image_url": {"url": data_url}}
                            ],
                        }
                    }
                ]
            },
        )

    adapter = OpenRouterImageAdapter(
        api_key="sk-test",
        model="google/gemini-2.5-flash-image",
        base_url="https://openrouter.ai/api/v1",
        timeout=5,
        transport=httpx.MockTransport(handler),
    )
    result = await adapter.generate(
        prompt="keep the dish", images=[ImageInput(raw, "image/png", "source")]
    )
    assert result.data == raw
    assert result.content_type == "image/png"
    assert result.model == "google/gemini-2.5-flash-image"


async def test_openrouter_adapter_requires_a_key():
    adapter = OpenRouterImageAdapter(
        api_key="", model="m", base_url="https://openrouter.ai/api/v1", timeout=5
    )
    with pytest.raises(ImageProviderUnconfigured):
        await adapter.generate(prompt="p", images=[])


async def test_credit_decorator_charges_then_refunds_on_failure():
    calls: list[object] = []

    class Boom:
        async def generate(
            self, *, prompt: str, images: list[ImageInput], aspect_ratio: str | None = None
        ) -> GeneratedImage:
            calls.append("generate")
            raise ImageProviderError("provider down")

    async def price() -> int:
        return 2

    async def charge(cost: int) -> None:
        calls.append(("charge", cost))

    async def on_failure(exc: Exception) -> None:
        calls.append(("refund", type(exc).__name__))

    generator = CreditChargingGenerator(Boom(), price=price, charge=charge, on_failure=on_failure)
    with pytest.raises(ImageProviderError):
        await generator.generate(prompt="p", images=[])
    assert calls == [("charge", 2), "generate", ("refund", "ImageProviderError")]


async def test_credit_decorator_does_not_call_the_provider_without_credits():
    class Spy:
        called = False

        async def generate(
            self, *, prompt: str, images: list[ImageInput], aspect_ratio: str | None = None
        ) -> GeneratedImage:
            Spy.called = True
            return GeneratedImage(b"", "image/png", "x")

    async def price() -> int:
        return 1

    async def charge(cost: int) -> None:
        del cost
        raise InsufficientCredits()

    async def on_failure(exc: Exception) -> None:
        del exc
        raise AssertionError("refunded a charge that never happened")

    generator = CreditChargingGenerator(Spy(), price=price, charge=charge, on_failure=on_failure)
    with pytest.raises(InsufficientCredits):
        await generator.generate(prompt="p", images=[])
    assert Spy.called is False


def _images_adapter(handler, **kwargs) -> OpenRouterImagesApiAdapter:
    return OpenRouterImagesApiAdapter(
        api_key="sk-test",
        model="openai/gpt-image-2.6-sunburst",
        base_url="https://openrouter.ai/api/v1",
        timeout=5,
        transport=httpx.MockTransport(handler),
        aspect_ratio="4:5",
        quality="high",
        **kwargs,
    )


async def test_images_api_sends_references_in_prompt_order_and_reads_b64():
    raw = _png()
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        assert request.url.path == "/api/v1/images"
        assert request.headers["authorization"] == "Bearer sk-test"
        return httpx.Response(
            200,
            json={
                "created": 1,
                "data": [{"b64_json": base64.b64encode(raw).decode(), "media_type": "image/png"}],
            },
        )

    adapter = _images_adapter(handler)
    images = [
        ImageInput(_png(), "image/png", "source"),
        ImageInput(_png(), "image/png", "logo"),
    ]
    result = await adapter.generate(prompt="keep the dish", images=images)
    assert result.data == raw
    assert result.content_type == "image/png"
    assert result.model == "openai/gpt-image-2.6-sunburst"
    assert seen["model"] == "openai/gpt-image-2.6-sunburst"
    assert seen["prompt"] == "keep the dish"
    assert seen["aspect_ratio"] == "4:5"
    assert seen["quality"] == "high"
    assert seen["n"] == 1
    assert "modalities" not in seen
    refs = seen["input_references"]
    assert len(refs) == 2
    assert refs[0]["type"] == "image_url"
    assert refs[0]["image_url"]["url"].startswith("data:image/png;base64,")


async def test_images_api_per_call_aspect_ratio_wins():
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen.update(json.loads(request.content))
        return httpx.Response(200, json={"data": [{"b64_json": base64.b64encode(_png()).decode()}]})

    await _images_adapter(handler).generate(
        prompt="p", images=[ImageInput(_png(), "image/png", "source")], aspect_ratio="3:2"
    )
    assert seen["aspect_ratio"] == "3:2"


async def test_images_api_downloads_a_url_result():
    raw = _png()

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return httpx.Response(200, content=raw, headers={"content-type": "image/png"})
        return httpx.Response(200, json={"data": [{"url": "https://cdn.example/x.png"}]})

    result = await _images_adapter(handler).generate(
        prompt="p", images=[ImageInput(raw, "image/png", "source")]
    )
    assert result.data == raw


async def test_images_api_surfaces_the_provider_message():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            400,
            json={
                "error": {
                    "code": 400,
                    "message": (
                        "Your request was rejected by the safety system; "
                        "contact chef@example.com at 555-123-4567, key sk-secret"
                    ),
                }
            },
        )

    with pytest.raises(ImageProviderError) as caught:
        await _images_adapter(handler).generate(
            prompt="p", images=[ImageInput(_png(), "image/png", "source")]
        )
    assert caught.value.reason == "image_refused"
    assert caught.value.provider_status == 400
    assert "safety system" in caught.value.provider_message
    assert "chef@example.com" not in caught.value.provider_message
    assert "555-123-4567" not in caught.value.provider_message
    assert "sk-secret" not in caught.value.provider_message
    assert caught.value.message.startswith("Le fournisseur a refusé")


async def test_images_api_reports_an_empty_result():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"created": 1, "data": []})

    with pytest.raises(ImageProviderError):
        await _images_adapter(handler).generate(
            prompt="p", images=[ImageInput(_png(), "image/png", "source")]
        )


def test_large_input_photos_are_downscaled():
    buffer = io.BytesIO()
    Image.new("RGB", (MAX_INPUT_SIDE * 2, MAX_INPUT_SIDE), (10, 120, 60)).save(buffer, format="JPEG")
    prepared = prepare_input_image(ImageInput(buffer.getvalue(), "image/jpeg", "source"))
    assert prepared.role == "source"
    assert prepared.content_type == "image/jpeg"
    with Image.open(io.BytesIO(prepared.data)) as image:
        assert max(image.size) == MAX_INPUT_SIDE


def test_small_input_photos_pass_unchanged():
    original = ImageInput(_png(), "image/png", "logo")
    assert prepare_input_image(original) is original


def test_closest_aspect_ratio():
    assert closest_aspect_ratio(4000, 3000) == "4:3"
    assert closest_aspect_ratio(1080, 1350) == "4:5"
    assert closest_aspect_ratio(1000, 1000) == "1:1"
    assert closest_aspect_ratio(None, 10) is None
