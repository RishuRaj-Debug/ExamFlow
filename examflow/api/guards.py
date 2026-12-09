"""Authentication guard and JWT callbacks."""
from functools import wraps

from flask import g, jsonify
from flask_jwt_extended import current_user, verify_jwt_in_request

from ..errors import Forbidden, Unauthorized
from ..extensions import db, jwt
from ..models import AccountStatus, User


def auth_required(*roles):
    """Require a valid bearer token – and optionally one of ``roles``.

    The decorated view is tagged with ``access`` so the auto-generated API
    reference can show who may call each endpoint.
    """

    def decorator(view):
        @wraps(view)
        def wrapper(*args, **kwargs):
            verify_jwt_in_request()
            user = current_user
            if user is None:
                raise Unauthorized()
            if user.status != AccountStatus.ACTIVE:
                raise Forbidden("Your account is not active.", code="account_inactive")
            if roles and user.role not in roles:
                raise Forbidden()
            g.user = user
            return view(*args, **kwargs)

        wrapper.access = list(roles) if roles else ["any"]
        return wrapper

    return decorator


def me() -> User:
    return g.user


def _jwt_error(message, code="unauthorized"):
    return jsonify({"error": {"message": message, "code": code}}), 401


@jwt.user_lookup_loader
def _load_user(_header, payload):
    return db.session.get(User, int(payload["sub"]))


@jwt.user_lookup_error_loader
def _user_missing(_header, _payload):
    return _jwt_error("This account no longer exists.")


@jwt.unauthorized_loader
def _no_token(_reason):
    return _jwt_error("Please sign in to continue.")


@jwt.invalid_token_loader
def _bad_token(_reason):
    return _jwt_error("Your session is invalid. Please sign in again.", "invalid_token")


@jwt.expired_token_loader
def _expired(_header, _payload):
    return _jwt_error("Your session expired. Please sign in again.", "token_expired")
