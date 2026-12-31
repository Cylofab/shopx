<?php

namespace App\Domain\Catalog;

use App\Models\Business;
use App\Tenancy\CurrentBusiness;
use Illuminate\Support\Facades\DB;
use LogicException;

/**
 * Numbers catalog changes for till sync.
 *
 * next() locks the business row, so numbers are handed out in commit order:
 * a till that has everything up to N can safely ask for "after N" next time.
 * Call it inside the transaction that makes the change.
 */
final class CatalogVersion
{
    public function __construct(private readonly CurrentBusiness $current) {}

    public function next(): int
    {
        if (DB::transactionLevel() === 0) {
            throw new LogicException('CatalogVersion::next() must run inside the transaction that changes the catalog.');
        }
        $id = $this->current->idOrFail();
        $version = (int) Business::query()->whereKey($id)->lockForUpdate()->value('catalog_version') + 1;
        Business::query()->whereKey($id)->update(['catalog_version' => $version]);

        return $version;
    }

    public function current(): int
    {
        return (int) Business::query()->whereKey($this->current->idOrFail())->value('catalog_version');
    }
}
