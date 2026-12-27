import pytest
from botocore.exceptions import ClientError

from app.core.config import get_settings
from app.storage.dependencies import build_storage, get_storage
from app.storage.local import LocalStorage
from app.storage.port import StorageError, StorageNotFound
from app.storage.s3 import S3Storage


class _Body:
    def __init__(self, data: bytes) -> None:
        self._data = data

    def read(self) -> bytes:
        return self._data


class FakeS3:
    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], tuple[bytes, str]] = {}

    def put_object(self, *, Bucket: str, Key: str, Body: bytes, ContentType: str) -> None:
        self.objects[(Bucket, Key)] = (Body, ContentType)

    def get_object(self, *, Bucket: str, Key: str) -> dict:
        try:
            body, content_type = self.objects[(Bucket, Key)]
        except KeyError:
            raise ClientError(
                {"Error": {"Code": "NoSuchKey", "Message": "missing"}}, "GetObject"
            ) from None
        return {"Body": _Body(body), "ContentType": content_type}

    def delete_object(self, *, Bucket: str, Key: str) -> None:
        self.objects.pop((Bucket, Key), None)

    def generate_presigned_url(self, ClientMethod, Params, ExpiresIn):
        assert ClientMethod == "get_object"
        return f"https://files.example/{Params['Bucket']}/{Params['Key']}?expires={ExpiresIn}"


async def test_local_storage_round_trip(tmp_path):
    storage = LocalStorage(tmp_path)
    await storage.put("photos/dish.jpg", b"image-bytes", content_type="image/jpeg")
    assert await storage.get("photos/dish.jpg") == b"image-bytes"
    await storage.delete("photos/dish.jpg")
    with pytest.raises(StorageNotFound):
        await storage.get("photos/dish.jpg")
    await storage.delete("photos/dish.jpg")


@pytest.mark.parametrize("key", ["../secret", "/etc/passwd", "photos/../../secret", "", ".."])
async def test_local_storage_rejects_unsafe_keys(tmp_path, key):
    storage = LocalStorage(tmp_path)
    with pytest.raises(StorageError):
        await storage.put(key, b"nope", content_type="text/plain")


async def test_s3_storage_round_trip_uses_the_client_contract():
    client = FakeS3()
    storage = S3Storage(client, "foodly")
    await storage.put("photos/dish.jpg", b"image-bytes", content_type="image/jpeg")
    assert client.objects[("foodly", "photos/dish.jpg")] == (b"image-bytes", "image/jpeg")
    assert await storage.get("photos/dish.jpg") == b"image-bytes"
    await storage.delete("photos/dish.jpg")
    with pytest.raises(StorageNotFound):
        await storage.get("photos/dish.jpg")


async def test_s3_storage_rejects_unsafe_keys():
    storage = S3Storage(FakeS3(), "foodly")
    with pytest.raises(StorageError):
        await storage.get("../secret")


def test_build_storage_selects_the_configured_adapter(monkeypatch):
    monkeypatch.setenv("AWS_EC2_METADATA_DISABLED", "true")
    local = build_storage(get_settings())
    assert isinstance(local, LocalStorage)

    s3_settings = get_settings().model_copy(
        update={
            "storage_backend": "s3",
            "s3_endpoint_url": "http://localhost:9000",
            "s3_bucket": "foodly",
            "s3_access_key": "foodly",
            "s3_secret_key": "foodly-dev-password",
            "s3_region": "us-east-1",
        }
    )
    s3 = build_storage(s3_settings)
    assert isinstance(s3, S3Storage)
    assert s3.bucket == "foodly"


def test_get_storage_is_a_process_singleton():
    assert get_storage() is get_storage()
    assert isinstance(get_storage(), LocalStorage)


def test_local_storage_has_no_signed_url(tmp_path):
    assert LocalStorage(tmp_path).signed_url("photos/dish.jpg") is None


def test_s3_signed_url_uses_the_client():
    storage = S3Storage(FakeS3(), "foodly")
    assert storage.signed_url("photos/dish.jpg", expires_in=60) == (
        "https://files.example/foodly/photos/dish.jpg?expires=60"
    )


def test_s3_signed_url_rejects_unsafe_keys():
    storage = S3Storage(FakeS3(), "foodly")
    with pytest.raises(StorageError):
        storage.signed_url("../secret")
