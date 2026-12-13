from alembic.config import Config
from alembic.script import ScriptDirectory


def test_migration_graph_has_single_head():
    config = Config("backend/alembic.ini")
    config.set_main_option("script_location", "backend/migrations")
    script = ScriptDirectory.from_config(config)

    assert script.get_heads() == ["20261229_0039"]
