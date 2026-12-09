"""A tiny declarative validation layer for JSON payloads.

Example::

    class CourseIn(Schema):
        code = Str(max_len=20)
        credits = Int(min=1, max=10, required=False)

    data = CourseIn.load(request.get_json(silent=True))

``load`` returns a clean ``dict`` or raises :class:`ValidationError` carrying a
message per field, which the front-end shows next to the matching input.
"""
import re
from datetime import date, datetime, time

from ..errors import ValidationError

_MISSING = object()
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


def _is_empty(value) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


class Field:
    def __init__(self, *, required=True, default=_MISSING):
        self.required = required
        self.default = default
        self.name = None

    def __set_name__(self, owner, name):
        self.name = name

    def convert(self, value):
        return value


class Str(Field):
    def __init__(self, *, min_len=0, max_len=None, strip=True, **kw):
        super().__init__(**kw)
        self.min_len, self.max_len, self.strip = min_len, max_len, strip

    def convert(self, value):
        if not isinstance(value, str):
            raise ValueError("Must be text.")
        text = value.strip() if self.strip else value
        if len(text) < self.min_len:
            raise ValueError(f"Must be at least {self.min_len} characters.")
        if self.max_len and len(text) > self.max_len:
            raise ValueError(f"Must be {self.max_len} characters or fewer.")
        return text


class Email(Str):
    def __init__(self, **kw):
        super().__init__(max_len=160, **kw)

    def convert(self, value):
        text = super().convert(value).lower()
        if not _EMAIL.match(text):
            raise ValueError("Enter a valid email address.")
        return text


class Color(Str):
    def convert(self, value):
        text = super().convert(value)
        if not _HEX_COLOR.match(text):
            raise ValueError("Use a hex colour such as #6366f1.")
        return text.lower()


class Choice(Field):
    def __init__(self, choices, **kw):
        super().__init__(**kw)
        self.choices = tuple(choices)

    def convert(self, value):
        if value not in self.choices:
            raise ValueError("Choose one of: " + ", ".join(map(str, self.choices)) + ".")
        return value


class Int(Field):
    def __init__(self, *, min=None, max=None, **kw):
        super().__init__(**kw)
        self.min, self.max = min, max

    def convert(self, value):
        if isinstance(value, bool):
            raise ValueError("Must be a whole number.")
        try:
            number = int(str(value).strip())
        except (TypeError, ValueError):
            raise ValueError("Must be a whole number.") from None
        if self.min is not None and number < self.min:
            raise ValueError(f"Must be at least {self.min}.")
        if self.max is not None and number > self.max:
            raise ValueError(f"Must be at most {self.max}.")
        return number


class Float(Int):
    def convert(self, value):
        if isinstance(value, bool):
            raise ValueError("Must be a number.")
        try:
            number = float(str(value).strip())
        except (TypeError, ValueError):
            raise ValueError("Must be a number.") from None
        if number != number:  # NaN
            raise ValueError("Must be a number.")
        if self.min is not None and number < self.min:
            raise ValueError(f"Must be at least {self.min}.")
        if self.max is not None and number > self.max:
            raise ValueError(f"Must be at most {self.max}.")
        return number


class Bool(Field):
    def convert(self, value):
        if isinstance(value, bool):
            return value
        if str(value).strip().lower() in {"1", "true", "yes", "on"}:
            return True
        if str(value).strip().lower() in {"0", "false", "no", "off"}:
            return False
        raise ValueError("Must be true or false.")


class DateTime(Field):
    def convert(self, value):
        try:
            moment = datetime.fromisoformat(str(value).strip().replace("Z", "+00:00"))
        except ValueError:
            raise ValueError("Use the format YYYY-MM-DDTHH:MM.") from None
        if moment.tzinfo is not None:  # normalise to local naive time
            moment = moment.astimezone().replace(tzinfo=None)
        return moment.replace(second=0, microsecond=0)


class Date(Field):
    def convert(self, value):
        try:
            return date.fromisoformat(str(value).strip()[:10])
        except ValueError:
            raise ValueError("Use the format YYYY-MM-DD.") from None


class Time(Field):
    def convert(self, value):
        try:
            return time.fromisoformat(str(value).strip()[:5])
        except ValueError:
            raise ValueError("Use the format HH:MM.") from None


class Schema:
    """Collects :class:`Field` attributes and validates a payload against them."""

    @classmethod
    def fields(cls):
        found = {}
        for klass in reversed(cls.__mro__):
            for key, value in vars(klass).items():
                if isinstance(value, Field):
                    found[key] = value
        return found

    @classmethod
    def load(cls, payload, *, partial=False):
        if payload is None:
            payload = {}
        if not isinstance(payload, dict):
            raise ValidationError({}, "The request body must be a JSON object.")

        clean, errors = {}, {}
        for name, field in cls.fields().items():
            if partial and name not in payload:
                continue
            raw = payload.get(name)
            if _is_empty(raw):
                if not partial and field.default is not _MISSING:
                    clean[name] = field.default
                elif field.required:
                    errors[name] = "This field is required."
                else:
                    clean[name] = None
                continue
            try:
                clean[name] = field.convert(raw)
            except ValueError as exc:
                errors[name] = str(exc)

        if errors:
            raise ValidationError(errors)
        cls.check(clean, partial=partial)
        return clean

    @classmethod
    def check(cls, data, *, partial=False):
        """Hook for cross-field rules. Raise ValidationError to reject."""
