"""Alembic migrations: downgrade to base and upgrade back to head on the test DB.

Named `test_zz_*` so it runs last; it restores the schema to head before finishing.
"""

from sqlalchemy import inspect

from app.database import engine
from tests.conftest import run_alembic

EXPECTED_TABLES = {
    "forms",
    "questions",
    "responses",
    "answers",
    "form_summaries",
    "alembic_version",
}


def _tables() -> set[str]:
    engine.dispose()
    return set(inspect(engine).get_table_names())


def test_migrations_round_trip() -> None:
    assert EXPECTED_TABLES <= _tables()
    assert "0003" in run_alembic("current").stdout

    try:
        run_alembic("downgrade", "0002")
        assert "admin_locked" not in {c["name"] for c in inspect(engine).get_columns("forms")}
        assert "sentiment_claimed_at" not in {
            c["name"] for c in inspect(engine).get_columns("answers")
        }
        assert "ix_forms_created_at" not in {
            i["name"] for i in inspect(engine).get_indexes("forms")
        }

        run_alembic("downgrade", "0001")
        tables = _tables()
        assert "form_summaries" not in tables
        columns = {c["name"] for c in inspect(engine).get_columns("answers")}
        assert "sentiment_status" not in columns

        run_alembic("downgrade", "base")
        assert _tables() <= {"alembic_version"}
    finally:
        run_alembic("upgrade", "head")

    assert EXPECTED_TABLES <= _tables()
    columns = {c["name"] for c in inspect(engine).get_columns("answers")}
    assert {
        "sentiment",
        "sentiment_score",
        "sentiment_status",
        "sentiment_analyzed_at",
        "sentiment_claimed_at",
    } <= columns
    assert "admin_locked" in {c["name"] for c in inspect(engine).get_columns("forms")}
    assert "ix_forms_created_at" in {i["name"] for i in inspect(engine).get_indexes("forms")}
    assert "0003" in run_alembic("current").stdout


def test_models_match_migrations() -> None:
    """`alembic check` fails if the models and the migrated schema have drifted."""
    result = run_alembic("check")
    assert "No new upgrade operations detected" in result.stdout + result.stderr
