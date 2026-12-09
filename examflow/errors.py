"""Typed API errors.

Every error leaves the API in the same JSON shape::

    {"error": {"message": "...", "code": "conflict", "fields": {"email": "..."}}}

so the front-end can show one toast or highlight individual form fields.
"""
from flask import jsonify, request
from werkzeug.exceptions import HTTPException


class ApiError(Exception):
    status_code = 400
    code = "bad_request"
    default_message = "The request could not be processed."

    def __init__(self, message=None, *, fields=None, code=None, status=None):
        self.message = message or self.default_message
        super().__init__(self.message)
        self.fields = fields or None
        if code:
            self.code = code
        if status:
            self.status_code = status

    def to_dict(self):
        body = {"message": self.message, "code": self.code}
        if self.fields:
            body["fields"] = self.fields
        return {"error": body}


class BadRequest(ApiError):
    pass


class Unauthorized(ApiError):
    status_code = 401
    code = "unauthorized"
    default_message = "Please sign in to continue."


class Forbidden(ApiError):
    status_code = 403
    code = "forbidden"
    default_message = "You don't have permission to do that."


class NotFound(ApiError):
    status_code = 404
    code = "not_found"
    default_message = "We couldn't find what you were looking for."


class Conflict(ApiError):
    status_code = 409
    code = "conflict"
    default_message = "That action conflicts with the current state."


class ValidationError(ApiError):
    status_code = 422
    code = "validation_failed"
    default_message = "Please fix the highlighted fields."

    def __init__(self, fields, message=None):
        super().__init__(message, fields=fields)


def register_error_handlers(app):
    @app.errorhandler(ApiError)
    def _handle_api_error(err: ApiError):
        return jsonify(err.to_dict()), err.status_code

    @app.errorhandler(HTTPException)
    def _handle_http_error(err: HTTPException):
        if not request.path.startswith("/api/"):
            return err
        code = (err.name or "error").lower().replace(" ", "_")
        return jsonify({"error": {"message": err.description, "code": code}}), err.code

    @app.errorhandler(500)
    def _handle_server_error(err):
        if request.path.startswith("/api/"):
            message = "Something went wrong on our side. Please try again."
            return jsonify({"error": {"message": message, "code": "server_error"}}), 500
        return err
