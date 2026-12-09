"""Start ExamFlow in development mode.

    python run.py            ->  http://127.0.0.1:5000

The first start creates ``instance/examflow.db`` and fills it with demo data.
"""
import os

from examflow import create_app

app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "1") == "1"
    # With the auto-reloader on, this file runs twice; only greet once.
    if not debug or os.environ.get("WERKZEUG_RUN_MAIN") == "true":
        print(f"\n  ExamFlow is running ->  http://127.0.0.1:{port}\n  Press CTRL+C to stop.\n")
    app.run(host="127.0.0.1", port=port, debug=debug)
