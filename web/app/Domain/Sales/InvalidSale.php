<?php

namespace App\Domain\Sales;

use RuntimeException;

/** The sale cannot be read or does not fit this business's catalog. */
final class InvalidSale extends RuntimeException {}
