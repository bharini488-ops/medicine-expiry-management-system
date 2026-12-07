"""Transactional stock and batch inventory business logic."""
from django.core.exceptions import ValidationError
from django.db import transaction

from .models import MedicineBatch, StockTransaction


@transaction.atomic
def create_medicine_batch(*, validated_data: dict) -> MedicineBatch:
    """Create a new MedicineBatch and record its initial STOCK_IN ledger entry."""
    initial_qty = validated_data["initial_quantity"]
    if initial_qty <= 0:
        raise ValidationError({"initial_quantity": "Initial batch quantity must be greater than zero."})

    batch = MedicineBatch.objects.create(
        **validated_data,
        available_quantity=initial_qty,
    )
    StockTransaction.objects.create(
        medicine=batch.medicine,
        batch=batch,
        transaction_type="STOCK_IN",
        quantity_change=initial_qty,
        previous_quantity=0,
        new_quantity=initial_qty,
        reason="Initial batch stock entry",
        reference_note=f"Supplier: {batch.supplier_name or 'N/A'} | Batch: {batch.batch_number}",
    )

    from alerts.services import sync_alerts_and_notifications

    sync_alerts_and_notifications()
    return batch


@transaction.atomic
def adjust_batch_stock(
    *,
    batch_id: int,
    transaction_type: str,
    quantity: int,
    reason: str,
    reference_note: str = "",
) -> tuple[MedicineBatch, StockTransaction]:
    """Safely update a batch's available_quantity with row locking and audit logging."""
    if quantity <= 0:
        raise ValidationError({"quantity": "Quantity must be a positive integer greater than zero."})

    batch = MedicineBatch.objects.select_for_update().select_related("medicine").get(pk=batch_id)
    prev_qty = batch.available_quantity

    inbound_types = {"STOCK_IN", "ADJUSTMENT_ADD"}
    outbound_types = {"SALE_OUT", "ADJUSTMENT_SUB", "EXPIRED_DISPOSAL", "RETURN"}

    if transaction_type in inbound_types:
        delta = quantity
        new_qty = prev_qty + quantity
    elif transaction_type in outbound_types:
        if transaction_type == "SALE_OUT" and batch.is_expired:
            raise ValidationError(
                {
                    "transaction_type": (
                        f"Batch '{batch.batch_number}' expired on {batch.expiry_date}. "
                        "Expired batches cannot be dispensed or sold. Use Expired Stock Disposal instead."
                    )
                }
            )
        if quantity > prev_qty:
            raise ValidationError(
                {
                    "quantity": (
                        f"Insufficient batch stock. Available quantity is {prev_qty}, "
                        f"cannot deduct {quantity}."
                    )
                }
            )
        delta = -quantity
        new_qty = prev_qty - quantity
    else:
        raise ValidationError({"transaction_type": f"Unsupported transaction type: {transaction_type}"})

    batch.available_quantity = new_qty
    batch.save(update_fields=["available_quantity", "updated_at"])

    tx = StockTransaction.objects.create(
        medicine=batch.medicine,
        batch=batch,
        transaction_type=transaction_type,
        quantity_change=delta,
        previous_quantity=prev_qty,
        new_quantity=new_qty,
        reason=reason.strip() or dict(StockTransaction.TRANSACTION_TYPES).get(transaction_type, transaction_type),
        reference_note=(reference_note or "").strip(),
    )

    from alerts.services import sync_alerts_and_notifications

    sync_alerts_and_notifications()
    return batch, tx
