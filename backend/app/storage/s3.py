import asyncio

from botocore.exceptions import ClientError

from app.core.config import Settings
from app.storage.port import StorageError, StorageNotFound, normalize_key

_MISSING = {"NoSuchKey", "404", "NotFound"}


class S3Storage:
    """S3-compatible adapter. MinIO in development, any S3 API later."""

    def __init__(self, client: object, bucket: str) -> None:
        self._client = client
        self.bucket = bucket

    @classmethod
    def from_settings(cls, settings: Settings) -> "S3Storage":
        import boto3

        client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url or None,
            aws_access_key_id=settings.s3_access_key or None,
            aws_secret_access_key=settings.s3_secret_key or None,
            region_name=settings.s3_region,
        )
        return cls(client, settings.s3_bucket)

    async def put(self, key: str, data: bytes, *, content_type: str) -> None:
        key = normalize_key(key)
        await asyncio.to_thread(self._put, key, data, content_type)

    async def get(self, key: str) -> bytes:
        key = normalize_key(key)
        try:
            return await asyncio.to_thread(self._get, key)
        except ClientError as exc:
            if _is_missing(exc):
                raise StorageNotFound(key) from exc
            raise StorageError("Could not read the object.") from exc

    async def delete(self, key: str) -> None:
        key = normalize_key(key)
        await asyncio.to_thread(self._delete, key)

    def signed_url(self, key: str, *, expires_in: int = 3600) -> str | None:
        key = normalize_key(key)
        return self._client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expires_in,
        )

    def _put(self, key: str, data: bytes, content_type: str) -> None:
        self._client.put_object(
            Bucket=self.bucket, Key=key, Body=data, ContentType=content_type
        )

    def _get(self, key: str) -> bytes:
        response = self._client.get_object(Bucket=self.bucket, Key=key)
        return response["Body"].read()

    def _delete(self, key: str) -> None:
        self._client.delete_object(Bucket=self.bucket, Key=key)


def _is_missing(exc: ClientError) -> bool:
    code = exc.response.get("Error", {}).get("Code", "")
    return code in _MISSING
