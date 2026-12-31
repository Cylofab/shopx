<?php

namespace App\Domain\Stock;

use RuntimeException;

/** The same idempotency key was reused for a different change. */
final class IdempotencyConflict extends RuntimeException {}
