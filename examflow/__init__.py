"""ExamFlow – exam scheduling, slot booking and evaluation platform.

``create_app`` builds the Flask application: a JSON REST API under
``/api/v1`` plus a single-page front-end served for every other path.
"""
import mimetypes
from pathlib import Path

from flask import Flask, jsonify, render_template

from .config import Config
from .errors import register_error_handlers
from .extensions import db, jwt

__version__ = "1.0.0"


def create_app(config_object=Config) -> Flask:
    # Some Windows machines map .js to text/plain in the registry, which makes
    # browsers refuse to run ES modules. Pin the correct types explicitly.
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    mimetypes.add_type("image/svg+xml", ".svg")

    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_object)
    app.json.sort_keys = False
    Path(app.instance_path).mkdir(parents=True, exist_ok=True)

    db.init_app(app)
    jwt.init_app(app)

    from . import models  # noqa: F401  (register tables)
    from .api import api_bp
    from .api import guards  # noqa: F401  (register JWT callbacks)
    from .cli import register_cli

    app.register_blueprint(api_bp)
    register_error_handlers(app)
    register_cli(app)
    _register_frontend(app)

    with app.app_context():
        db.create_all()
        if app.config.get("AUTO_SEED"):
            from .seed import seed_if_empty

            seed_if_empty()

    return app


def _register_frontend(app: Flask) -> None:
    """Serve the single-page app for every non-API path (client-side routing)."""

    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def spa(path):
        if path.startswith("api/"):
            return jsonify({"error": {"message": "Endpoint not found.", "code": "not_found"}}), 404
        return render_template("index.html", version=__version__)
