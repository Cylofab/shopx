<?php

namespace App\Domain\Accounting;

/**
 * Default chart seeded for every new business. Codes are 4 digits:
 * 1xxx assets, 2xxx liabilities, 3xxx equity, 4xxx income, 5xxx cost of
 * sales, 6xxx expenses. System accounts are used by automatic postings.
 */
final class ChartOfAccounts
{
    public const CASH = '1000';

    public const RECEIVABLES = '1100';

    public const INVENTORY = '1200';

    public const POS_FLOAT = '1300';

    public const CARD_CLEARING = '1400';

    public const PAYABLES = '2000';

    public const TAX_PAYABLE = '2100';

    public const GIFT_CARDS_CREDIT = '2200';

    public const OWNER_EQUITY = '3000';

    public const RETAINED_EARNINGS = '3100';

    public const SALES = '4000';

    public const DISCOUNTS = '4100'; // contra-revenue: debited

    public const COGS = '5000';

    public const SHRINKAGE = '5100';

    public const CASH_OVER_SHORT = '6400';

    /** @return list<array{code: string, name: string, type: string}> */
    public static function defaults(): array
    {
        return [
            ['code' => self::CASH, 'name' => 'Cash', 'type' => 'asset'],
            ['code' => self::RECEIVABLES, 'name' => 'Accounts Receivable', 'type' => 'asset'],
            ['code' => self::INVENTORY, 'name' => 'Inventory', 'type' => 'asset'],
            ['code' => self::POS_FLOAT, 'name' => 'POS Float', 'type' => 'asset'],
            ['code' => self::CARD_CLEARING, 'name' => 'Card and QR Clearing', 'type' => 'asset'],
            ['code' => self::PAYABLES, 'name' => 'Accounts Payable', 'type' => 'liability'],
            ['code' => self::TAX_PAYABLE, 'name' => 'Tax Payable', 'type' => 'liability'],
            ['code' => self::GIFT_CARDS_CREDIT, 'name' => 'Gift Cards and Store Credit', 'type' => 'liability'],
            ['code' => self::OWNER_EQUITY, 'name' => "Owner's Equity", 'type' => 'equity'],
            ['code' => self::RETAINED_EARNINGS, 'name' => 'Retained Earnings', 'type' => 'equity'],
            ['code' => self::SALES, 'name' => 'Sales Revenue', 'type' => 'income'],
            ['code' => self::DISCOUNTS, 'name' => 'Discounts Given', 'type' => 'income'],
            ['code' => self::COGS, 'name' => 'Cost of Goods Sold', 'type' => 'expense'],
            ['code' => self::SHRINKAGE, 'name' => 'Inventory Shrinkage and Wastage', 'type' => 'expense'],
            ['code' => '6000', 'name' => 'Rent', 'type' => 'expense'],
            ['code' => '6100', 'name' => 'Utilities', 'type' => 'expense'],
            ['code' => '6200', 'name' => 'Payroll', 'type' => 'expense'],
            ['code' => '6300', 'name' => 'Payment Fees', 'type' => 'expense'],
            ['code' => self::CASH_OVER_SHORT, 'name' => 'Cash Over and Short', 'type' => 'expense'],
        ];
    }
}
