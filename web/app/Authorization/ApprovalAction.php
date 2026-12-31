<?php

namespace App\Authorization;

/** Till actions that need someone's approval (plan section 7). */
enum ApprovalAction: string
{
    case PriceOrDiscount = 'price_or_discount';
    case RemoveLine = 'remove_line';
    case CancelBill = 'cancel_bill';
    case ReturnOrRefund = 'return_or_refund';
    case CashCollection = 'cash_collection';
    case SettleRegister = 'settle_register';
    case CorrectClosedRegister = 'correct_closed_register';
}
