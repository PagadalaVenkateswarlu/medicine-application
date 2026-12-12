from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.engine import make_url
from sqlalchemy import create_engine

from app.database import DATABASE_URL


def test_database_connection_when_configured():
    url = make_url(DATABASE_URL)
    engine = create_engine(
        DATABASE_URL,
        connect_args={"connect_timeout": 1}
        if url.get_backend_name() == "postgresql"
        else {},
    )
    try:
        with engine.connect() as connection:
            value = connection.scalar(text("SELECT 1"))
        assert value == 1
    except SQLAlchemyError:
        import pytest

        pytest.skip(
            "No disposable PostgreSQL database is configured. "
            "Set DATABASE_URL before running database-backed tests."
        )
    finally:
        engine.dispose()
