<?php

namespace App\Tenancy;

use Closure;

/**
 * Holds the business (tenant) the current request or job acts for.
 *
 * Business-owned models refuse to query without it (fail closed). Vendor
 * staff and system jobs that must cross tenants call bypass() explicitly,
 * which keeps every cross-tenant read visible in code review.
 */
final class CurrentBusiness
{
    private ?string $businessId = null;

    private bool $bypassed = false;

    public function set(?string $businessId): void
    {
        $this->businessId = $businessId;
    }

    public function id(): ?string
    {
        return $this->businessId;
    }

    public function idOrFail(): string
    {
        return $this->businessId ?? throw new MissingTenantContext;
    }

    public function isBypassed(): bool
    {
        return $this->bypassed;
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    public function run(string $businessId, Closure $callback): mixed
    {
        [$prevId, $prevBypass] = [$this->businessId, $this->bypassed];
        $this->businessId = $businessId;
        $this->bypassed = false;
        try {
            return $callback();
        } finally {
            [$this->businessId, $this->bypassed] = [$prevId, $prevBypass];
        }
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $callback
     * @return T
     */
    public function bypass(Closure $callback): mixed
    {
        $prev = $this->bypassed;
        $this->bypassed = true;
        try {
            return $callback();
        } finally {
            $this->bypassed = $prev;
        }
    }
}
