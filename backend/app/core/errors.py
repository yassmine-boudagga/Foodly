from typing import ClassVar


class AppError(Exception):
    """Base class for domain errors. The API turns them into a uniform JSON error."""

    status_code = 400
    code = "app_error"
    default_message = "Something went wrong."

    def __init__(self, message: str | None = None) -> None:
        self.message = message or self.default_message
        super().__init__(self.message)


class EmailAlreadyRegistered(AppError):
    status_code = 409
    code = "email_already_registered"
    default_message = "An account with this email already exists."


class InvalidCredentials(AppError):
    status_code = 401
    code = "invalid_credentials"
    default_message = "Incorrect email or password."


class InvalidCurrentPassword(AppError):
    status_code = 400
    code = "invalid_current_password"
    default_message = "The current password is incorrect."


class InvalidToken(AppError):
    status_code = 401
    code = "invalid_token"
    default_message = "Your session is invalid or has expired."


class AccountSuspended(AppError):
    status_code = 403
    code = "account_suspended"
    default_message = "This account has been suspended."


class UserNotFound(AppError):
    status_code = 404
    code = "user_not_found"
    default_message = "User not found."


class RestaurantNotFound(AppError):
    status_code = 404
    code = "restaurant_not_found"
    default_message = "Restaurant not found."


class Forbidden(AppError):
    status_code = 403
    code = "forbidden"
    default_message = "You do not have permission to perform this action."


class RestaurantSuspended(AppError):
    status_code = 403
    code = "restaurant_suspended"
    default_message = "Suspended restaurants cannot be modified."


class RestaurantLimitReached(AppError):
    status_code = 409
    code = "restaurant_limit_reached"
    default_message = "You have reached the maximum number of owned restaurants."


class InvalidJoinCode(AppError):
    status_code = 404
    code = "invalid_join_code"
    default_message = "This join code is invalid or expired."


class TeamMemberNotFound(AppError):
    status_code = 404
    code = "team_member_not_found"
    default_message = "This team member was not found."


class JoinRequestNotFound(AppError):
    status_code = 404
    code = "join_request_not_found"
    default_message = "This join request was not found."


class TeamConflict(AppError):
    status_code = 409
    code = "team_conflict"
    default_message = "This team action can no longer be completed."


class NotificationNotFound(AppError):
    status_code = 404
    code = "notification_not_found"
    default_message = "Notification not found."


class AssetNotFound(AppError):
    status_code = 404
    code = "asset_not_found"
    default_message = "Asset not found."


class UnsupportedImageType(AppError):
    status_code = 415
    code = "unsupported_image_type"
    default_message = "Only JPEG, PNG, and WebP images are accepted."


class InvalidImage(AppError):
    status_code = 422
    code = "invalid_image"
    default_message = "The file is not a valid image."


class AssetTooLarge(AppError):
    status_code = 413
    code = "asset_too_large"
    default_message = "The image is larger than the allowed size."


class AssetInUse(AppError):
    status_code = 409
    code = "asset_in_use"
    default_message = "This photo is used by a generation and cannot be deleted."


class GenerationNotFound(AppError):
    status_code = 404
    code = "generation_not_found"
    default_message = "Generation not found."


class GenerationInProgress(AppError):
    status_code = 409
    code = "generation_in_progress"
    default_message = "This visual is still being generated."


class InsufficientCredits(AppError):
    status_code = 402
    code = "insufficient_credits"
    default_message = "Not enough credits for this generation."


class ImageProviderUnconfigured(AppError):
    status_code = 503
    code = "image_provider_unconfigured"
    default_message = "Image generation is not configured."


class ImageProviderError(AppError):
    status_code = 502
    code = "image_provider_error"
    default_message = "The image provider could not produce an image."

    MESSAGES: ClassVar[dict[str, str]] = {
        "image_refused": "Le fournisseur a refusé la photo. Choisissez une autre image.",
        "provider_unavailable": "Le fournisseur d’images est indisponible. Réessayez plus tard.",
        "provider_timeout": "Le fournisseur d’images met trop de temps à répondre. Réessayez.",
        "provider_error": "Le fournisseur n’a pas pu générer le visuel.",
    }

    def __init__(
        self,
        message: str | None = None,
        *,
        reason: str = "provider_error",
        provider_status: int | str | None = None,
        provider_message: str | None = None,
    ) -> None:
        self.reason = reason if reason in self.MESSAGES else "provider_error"
        self.provider_status = provider_status
        self.provider_message = provider_message
        self.technical_message = message
        super().__init__(self.MESSAGES[self.reason])


class InvalidReference(AppError):
    status_code = 422
    code = "invalid_reference"
    default_message = "That reference cannot be used for this restaurant."


class InvalidSourceAsset(AppError):
    status_code = 422
    code = "invalid_source_asset"
    default_message = "Choose an original photo of the dish."


class PresetNotFound(AppError):
    status_code = 404
    code = "preset_not_found"
    default_message = "Scene preset not found."


class UnknownMode(AppError):
    status_code = 404
    code = "unknown_mode"
    default_message = "Unknown generation mode."


class InvalidCreditAmount(AppError):
    status_code = 422
    code = "invalid_credit_amount"
    default_message = "The credit amount must not be zero."
