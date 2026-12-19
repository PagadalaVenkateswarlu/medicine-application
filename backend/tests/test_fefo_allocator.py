from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import create_engine
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session

from app.models import MedicineBatch
from app.services.fefo_allocator import (
    InsufficientBatchStockError,
    _eligible_batches_statement,
    allocate_fefo_units,
)


@pytest.fixture
def batch_session():
    engine = create_engine("sqlite:///:memory:")
    MedicineBatch.__table__.create(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def _batch(
    *,
    store_id: str = "store-a",
    medicine_id: int = 1,
    batch_number: str,
    expiry_date: date,
    total_loose_units: int,
    is_recalled: bool = False,
) -> MedicineBatch:
    return MedicineBatch(
        store_id=store_id,
        medicine_id=medicine_id,
        batch_number=batch_number,
        expiry_date=expiry_date,
        mrp=Decimal("10.00"),
        purchase_rate=Decimal("7.50"),
        gst_slab=Decimal("5.00"),
        units_per_strip=10,
        total_loose_units=total_loose_units,
        is_recalled=is_recalled,
    )


def test_medicine_batch_model_contains_requested_fields():
    expected_columns = {
        "store_id",
        "medicine_id",
        "batch_number",
        "expiry_date",
        "rack_location",
        "mrp",
        "purchase_rate",
        "gst_slab",
        "hsn_code",
        "units_per_strip",
        "total_loose_units",
        "is_recalled",
    }

    assert expected_columns <= set(MedicineBatch.__table__.columns.keys())


def test_allocator_deducts_earliest_eligible_loose_units(batch_session):
    today = date(2026, 1, 1)
    earliest = _batch(
        batch_number="B-001",
        expiry_date=today + timedelta(days=31),
        total_loose_units=2,
    )
    next_batch = _batch(
        batch_number="B-002",
        expiry_date=today + timedelta(days=45),
        total_loose_units=3,
    )
    batch_session.add_all(
        [
            earliest,
            next_batch,
            _batch(
                batch_number="B-BOUNDARY",
                expiry_date=today + timedelta(days=30),
                total_loose_units=20,
            ),
            _batch(
                batch_number="B-RECALLED",
                expiry_date=today + timedelta(days=32),
                total_loose_units=20,
                is_recalled=True,
            ),
            _batch(
                store_id="store-b",
                batch_number="B-OTHER-STORE",
                expiry_date=today + timedelta(days=33),
                total_loose_units=20,
            ),
            _batch(
                medicine_id=2,
                batch_number="B-OTHER-MEDICINE",
                expiry_date=today + timedelta(days=34),
                total_loose_units=20,
            ),
        ]
    )
    batch_session.commit()

    allocations = allocate_fefo_units(
        batch_session,
        store_id="store-a",
        medicine_id=1,
        requested_units=4,
        as_of=today,
    )

    assert [(item.batch_number, item.units) for item in allocations] == [
        ("B-001", 2),
        ("B-002", 2),
    ]
    batch_session.refresh(earliest)
    batch_session.refresh(next_batch)
    assert earliest.total_loose_units == 0
    assert next_batch.total_loose_units == 1


def test_allocator_fails_without_partial_deduction(batch_session):
    batch = _batch(
        batch_number="B-001",
        expiry_date=date(2026, 3, 1),
        total_loose_units=2,
    )
    batch_session.add(batch)
    batch_session.commit()

    with pytest.raises(InsufficientBatchStockError) as raised:
        allocate_fefo_units(
            batch_session,
            store_id="store-a",
            medicine_id=1,
            requested_units=3,
            as_of=date(2026, 1, 1),
        )

    assert raised.value.requested_units == 3
    assert raised.value.available_units == 2
    batch_session.refresh(batch)
    assert batch.total_loose_units == 2


def test_fefo_query_uses_postgres_row_locks_and_expiry_order():
    statement = _eligible_batches_statement(
        "store-a", 1, date(2026, 1, 31)
    )
    sql = str(statement.compile(dialect=postgresql.dialect()))

    assert "FOR UPDATE" in sql
    assert "medicine_batches.expiry_date >" in sql
    assert "medicine_batches.is_recalled IS false" in sql
    assert "ORDER BY medicine_batches.expiry_date ASC" in sql
    assert "medicine_batches.store_id =" in sql
    assert "medicine_batches.medicine_id =" in sql


def test_migration_enforces_store_rls_and_exact_role_grants():
    migration_path = (
        Path(__file__).parents[1]
        / "migrations"
        / "versions"
        / "20261230_0041_medicine_batches_fefo.py"
    )
    migration = migration_path.read_text(encoding="utf-8")

    assert "ALTER TABLE public.medicine_batches FORCE ROW LEVEL SECURITY" in migration
    assert "store_id = current_setting('app.user_id', true)" in migration
    assert "GRANT SELECT, INSERT, UPDATE ON public.medicine_batches TO app_runtime" in migration
    assert "GRANT SELECT, DELETE ON public.medicine_batches TO app_retention" in migration
