"""Store-scoped, transaction-aware FEFO inventory allocation."""

from dataclasses import dataclass
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session
from sqlalchemy.sql import Select

from app.models import MedicineBatch


@dataclass(frozen=True)
class BatchAllocation:
    batch_id: int
    batch_number: str
    expiry_date: date
    units: int


class InsufficientBatchStockError(ValueError):
    def __init__(self, requested_units: int, available_units: int) -> None:
        self.requested_units = requested_units
        self.available_units = available_units
        super().__init__(
            f"Requested {requested_units} loose units, but only "
            f"{available_units} eligible units are available."
        )


def _eligible_batches_statement(
    store_id: str,
    medicine_id: int,
    expiry_after: date,
) -> Select[tuple[MedicineBatch]]:
    return (
        select(MedicineBatch)
        .where(
            MedicineBatch.store_id == store_id,
            MedicineBatch.medicine_id == medicine_id,
            MedicineBatch.expiry_date > expiry_after,
            MedicineBatch.is_recalled.is_(False),
            MedicineBatch.total_loose_units > 0,
        )
        .order_by(
            MedicineBatch.expiry_date.asc(),
            MedicineBatch.batch_number.asc(),
            MedicineBatch.id.asc(),
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )


def allocate_fefo_units(
    db: Session,
    *,
    store_id: str,
    medicine_id: int,
    requested_units: int,
    as_of: date | None = None,
) -> tuple[BatchAllocation, ...]:
    """Deduct loose units from eligible batches in expiry order.

    The caller owns the database transaction and must commit or roll it back.
    """
    if not isinstance(store_id, str) or not store_id.strip():
        raise ValueError("store_id must be a non-empty string.")
    if not isinstance(medicine_id, int) or isinstance(medicine_id, bool) or medicine_id <= 0:
        raise ValueError("medicine_id must be a positive integer.")
    if (
        not isinstance(requested_units, int)
        or isinstance(requested_units, bool)
        or requested_units <= 0
    ):
        raise ValueError("requested_units must be a positive integer.")
    if as_of is not None and (
        not isinstance(as_of, date) or isinstance(as_of, datetime)
    ):
        raise ValueError("as_of must be a date.")

    cutoff_date = (as_of or date.today()) + timedelta(days=30)
    db.flush()
    batches = db.scalars(
        _eligible_batches_statement(store_id, medicine_id, cutoff_date)
    ).all()
    available_units = sum(batch.total_loose_units for batch in batches)
    if available_units < requested_units:
        raise InsufficientBatchStockError(requested_units, available_units)

    remaining_units = requested_units
    allocations: list[BatchAllocation] = []
    for batch in batches:
        units = min(batch.total_loose_units, remaining_units)
        if units:
            batch.total_loose_units -= units
            allocations.append(
                BatchAllocation(
                    batch_id=batch.id,
                    batch_number=batch.batch_number,
                    expiry_date=batch.expiry_date,
                    units=units,
                )
            )
            remaining_units -= units
        if remaining_units == 0:
            break

    db.flush()
    return tuple(allocations)
