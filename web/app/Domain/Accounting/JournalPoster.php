<?php

namespace App\Domain\Accounting;

use App\Models\Account;
use App\Models\Business;
use App\Models\FiscalPeriod;
use App\Models\JournalEntry;
use App\Models\JournalLine;
use App\Tenancy\CurrentBusiness;
use DateTimeInterface;
use Illuminate\Support\Facades\DB;

/**
 * The only writer of journal entries. Entries are validated (balanced, at
 * least two lines, known active accounts, open period, not dated in the
 * future), numbered per business, and never edited: corrections are
 * reversals.
 */
final class JournalPoster
{
    public function __construct(private readonly CurrentBusiness $current) {}

    /**
     * @param  list<PostingLine>  $lines
     */
    public function post(
        DateTimeInterface $date,
        array $lines,
        string $idempotencyKey,
        ?string $memo = null,
        ?string $sourceType = null,
        ?string $sourceId = null,
        ?string $branchId = null,
        ?int $userId = null,
        ?string $reversesEntryId = null,
    ): JournalEntry {
        $existing = JournalEntry::query()->where('idempotency_key', $idempotencyKey)->first();
        if ($existing !== null) {
            return $existing;
        }

        $accounts = $this->validate($date, $lines);

        return DB::transaction(function () use ($date, $lines, $idempotencyKey, $memo, $sourceType, $sourceId, $branchId, $userId, $reversesEntryId, $accounts) {
            // Serialise numbering per business.
            Business::query()->whereKey($this->current->idOrFail())->lockForUpdate()->firstOrFail();
            $number = (int) JournalEntry::query()->max('number') + 1;

            $entry = JournalEntry::query()->create([
                'branch_id' => $branchId,
                'number' => $number,
                'entry_date' => $date->format('Y-m-d'),
                'memo' => $memo,
                'source_type' => $sourceType,
                'source_id' => $sourceId,
                'reverses_entry_id' => $reversesEntryId,
                'idempotency_key' => $idempotencyKey,
                'posted_by' => $userId,
            ]);

            foreach ($lines as $line) {
                JournalLine::query()->create([
                    'journal_entry_id' => $entry->id,
                    'account_id' => $accounts[$line->accountCode],
                    'debit_minor' => $line->debitMinor,
                    'credit_minor' => $line->creditMinor,
                    'memo' => $line->memo,
                ]);
            }

            return $entry;
        });
    }

    /** Post the mirror image of an entry. An entry can be reversed once. */
    public function reverse(JournalEntry $entry, DateTimeInterface $date, ?int $userId = null, ?string $memo = null): JournalEntry
    {
        if ($entry->reverses_entry_id !== null) {
            throw new InvalidPosting('A reversal cannot itself be reversed; post a new entry.');
        }
        if (JournalEntry::query()->where('reverses_entry_id', $entry->id)->exists()) {
            throw new InvalidPosting("Entry {$entry->number} is already reversed.");
        }

        $codes = Account::query()->pluck('code', 'id');
        $lines = $entry->lines()->get()->map(fn (JournalLine $l) => new PostingLine(
            (string) $codes[$l->account_id], $l->credit_minor, $l->debit_minor, $l->memo,
        ))->all();

        return $this->post($date, array_values($lines), "reversal:{$entry->id}", $memo ?? "Reversal of #{$entry->number}", 'reversal', $entry->id, $entry->getAttribute('branch_id'), $userId, $entry->id);
    }

    /**
     * @param  list<PostingLine>  $lines
     * @return array<string, string> account code => account id
     */
    private function validate(DateTimeInterface $date, array $lines): array
    {
        if (count($lines) < 2) {
            throw new InvalidPosting('An entry needs at least two lines.');
        }

        $debits = 0;
        $credits = 0;
        foreach ($lines as $line) {
            $isDebit = $line->debitMinor > 0 && $line->creditMinor === 0;
            $isCredit = $line->creditMinor > 0 && $line->debitMinor === 0;
            if (! $isDebit && ! $isCredit) {
                throw new InvalidPosting("Line for {$line->accountCode} must have exactly one positive side.");
            }
            $debits += $line->debitMinor;
            $credits += $line->creditMinor;
        }
        if ($debits !== $credits) {
            throw new InvalidPosting("Entry is not balanced: debits {$debits}, credits {$credits}.");
        }

        // "Today" is the business's own day: a sale at 00:30 in Colombo is not in the future.
        $timezone = (string) (Business::query()->whereKey($this->current->idOrFail())->value('timezone') ?: config('app.timezone'));
        if ($date->format('Y-m-d') > now($timezone)->format('Y-m-d')) {
            throw new InvalidPosting('Entries cannot be dated in the future.');
        }

        $closed = FiscalPeriod::query()
            ->whereNotNull('closed_at')
            ->whereDate('starts_on', '<=', $date->format('Y-m-d'))
            ->whereDate('ends_on', '>=', $date->format('Y-m-d'))
            ->exists();
        if ($closed) {
            throw new InvalidPosting('The period for this date is closed.');
        }

        $codes = array_values(array_unique(array_map(fn (PostingLine $l) => $l->accountCode, $lines)));
        /** @var array<string, string> $accounts */
        $accounts = Account::query()->where('is_active', true)->whereIn('code', $codes)->pluck('id', 'code')->all();
        $missing = array_diff($codes, array_keys($accounts));
        if ($missing !== []) {
            throw new InvalidPosting('Unknown or inactive accounts: '.implode(', ', $missing));
        }

        return $accounts;
    }
}
