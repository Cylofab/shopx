<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Model;
use LogicException;

/**
 * Rows of append-only ledgers are written once. Corrections are new rows
 * (reversals, counter-movements), never edits. Database triggers enforce the
 * same rule underneath.
 *
 * @mixin Model
 */
trait AppendOnly
{
    public static function bootAppendOnly(): void
    {
        static::updating(fn (Model $m) => throw new LogicException($m::class.' is append-only.'));
        static::deleting(fn (Model $m) => throw new LogicException($m::class.' is append-only.'));
    }
}
