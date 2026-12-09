"""Command-line helpers, e.g. ``flask --app run seed --reset``."""
import click

from .extensions import db


def register_cli(app):
    @app.cli.command("seed")
    @click.option("--reset", is_flag=True, help="Delete everything and rebuild fresh demo data.")
    def seed_command(reset):
        """Load demo data (only into an empty database unless --reset is given)."""
        from .seed import reset_database, seed_if_empty

        if reset:
            reset_database()
            click.secho("Database reset and demo data loaded.", fg="green")
        elif seed_if_empty():
            click.secho("Demo data loaded.", fg="green")
        else:
            click.secho("Database already has data. Use --reset to start over.", fg="yellow")

    @app.cli.command("create-admin")
    @click.option("--name", prompt="Full name")
    @click.option("--email", prompt="Email")
    @click.option("--password", prompt=True, hide_input=True, confirmation_prompt=True)
    def create_admin(name, email, password):
        """Create an administrator account."""
        from sqlalchemy import func, select

        from .models import AccountStatus, Role, User

        email = email.strip().lower()
        if db.session.scalar(select(User).where(func.lower(User.email) == email)):
            raise click.ClickException("An account with that email already exists.")
        user = User(full_name=name.strip(), email=email, role=Role.ADMIN, status=AccountStatus.ACTIVE)
        user.set_password(password)
        db.session.add(user)
        db.session.commit()
        click.secho(f"Administrator {email} created.", fg="green")
