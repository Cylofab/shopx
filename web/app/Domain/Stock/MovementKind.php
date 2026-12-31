<?php

namespace App\Domain\Stock;

enum MovementKind: string
{
    case Opening = 'opening';
    case Adjustment = 'adjustment';
    case Receipt = 'receipt';           // goods received from supplier
    case SupplierReturn = 'supplier_return';
    case Sale = 'sale';
    case CustomerReturn = 'customer_return';
    case TransferOut = 'transfer_out';
    case TransferIn = 'transfer_in';
    case Wastage = 'wastage';
    case CountCorrection = 'count_correction';

    /** Inbound kinds carry their own unit cost and move the average cost. */
    public function isCostBearingInbound(): bool
    {
        return in_array($this, [self::Opening, self::Receipt, self::Adjustment, self::CountCorrection], true);
    }
}
