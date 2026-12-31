<?php

namespace App\Domain\Accounting;

use App\Models\JournalLine;

final class TrialBalance
{
    /**
     * @return array{rows: list<array{account_id: string, debit: int, credit: int}>, debits: int, credits: int, balanced: bool}
     */
    public function compute(): array
    {
        $rows = array_values(JournalLine::query()
            ->toBase() // plain rows; global tenant scope is still applied
            ->selectRaw('account_id, SUM(debit_minor) as debit, SUM(credit_minor) as credit')
            ->groupBy('account_id')
            ->get()
            ->map(fn (object $r) => ['account_id' => (string) $r->account_id, 'debit' => (int) $r->debit, 'credit' => (int) $r->credit])
            ->all());

        $debits = array_sum(array_column($rows, 'debit'));
        $credits = array_sum(array_column($rows, 'credit'));

        // Integer minor units: balanced means exactly equal.
        return ['rows' => $rows, 'debits' => $debits, 'credits' => $credits, 'balanced' => $debits === $credits];
    }
}
