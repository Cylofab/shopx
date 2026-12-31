<?php

namespace Tests\Unit;

use App\Licensing\LicenceStateRule;
use DateTimeImmutable;
use PHPUnit\Framework\TestCase;

class LicenceStateRuleTest extends TestCase
{
    public function test_rule_matches_shared_vectors(): void
    {
        $file = json_decode((string) file_get_contents(__DIR__.'/../../../packages/shared/fixtures/licence-state-vectors.json'), true, flags: JSON_THROW_ON_ERROR);
        foreach ($file['cases'] as $case) {
            $c = $case + $file['defaults'];
            $state = LicenceStateRule::evaluate(
                new DateTimeImmutable($c['now']),
                new DateTimeImmutable($c['licence_ends_at']),
                $c['pass_expires_at'] === null ? null : new DateTimeImmutable($c['pass_expires_at']),
                $c['is_trial'], $c['suspended'], $c['grace_days'], $c['warning_days'], $c['pass_warning_days'],
            );
            $this->assertSame($c['want'], $state->value, $c['name']);
        }
    }
}
