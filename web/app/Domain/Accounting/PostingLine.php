<?php

namespace App\Domain\Accounting;

final readonly class PostingLine
{
    public function __construct(
        public string $accountCode,
        public int $debitMinor = 0,
        public int $creditMinor = 0,
        public ?string $memo = null,
    ) {}

    public static function debit(string $code, int $minor, ?string $memo = null): self
    {
        return new self($code, $minor, 0, $memo);
    }

    public static function credit(string $code, int $minor, ?string $memo = null): self
    {
        return new self($code, 0, $minor, $memo);
    }
}
