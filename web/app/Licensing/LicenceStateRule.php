<?php

namespace App\Licensing;

use DateTimeInterface;

/**
 * The licence state rule, shared with the till's Rust core
 * (till/src-tauri/src/licence.rs::evaluate). Both are checked against
 * packages/shared/fixtures/licence-state-vectors.json.
 *
 * The till passes its pass expiry; the server passes null.
 */
final class LicenceStateRule
{
    public static function evaluate(
        DateTimeInterface $now,
        DateTimeInterface $licenceEndsAt,
        ?DateTimeInterface $passExpiresAt,
        bool $isTrial,
        bool $suspended,
        int $graceDays,
        int $warningDays,
        int $passWarningDays,
    ): LicenceState {
        if ($suspended) {
            return LicenceState::Limited;
        }

        $t = $now->getTimestamp();
        $licenceEnd = $licenceEndsAt->getTimestamp();
        $passEnd = $passExpiresAt?->getTimestamp();
        $day = 86400;

        $end = $passEnd === null ? $licenceEnd : min($licenceEnd, $passEnd);

        if ($t < $end) {
            $licenceSoon = $t >= $licenceEnd - $warningDays * $day;
            $passSoon = $passEnd !== null && $t >= $passEnd - $passWarningDays * $day;

            return ($licenceSoon || $passSoon) ? LicenceState::Warning : LicenceState::Active;
        }

        // An unpaid trial goes straight to Limited when it ends.
        if ($isTrial && $t >= $licenceEnd) {
            return LicenceState::Limited;
        }

        return $t < $end + $graceDays * $day ? LicenceState::Grace : LicenceState::Limited;
    }
}
