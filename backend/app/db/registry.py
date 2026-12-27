"""Import every module's models here so Alembic autogenerate can see all tables."""
from app.modules.activity import models as activity_models  # noqa: F401
from app.modules.assets import models as asset_models  # noqa: F401
from app.modules.auth import models as auth_models  # noqa: F401
from app.modules.credits import models as credit_models  # noqa: F401
from app.modules.generations import models as generation_models  # noqa: F401
from app.modules.notifications import models as notification_models  # noqa: F401
from app.modules.pricing import models as pricing_models  # noqa: F401
from app.modules.restaurants import models as restaurant_models  # noqa: F401
