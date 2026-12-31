<?php

namespace Tests\Feature\Licensing;

use App\Licensing\Base64Url;
use App\Licensing\DeviceActivation;
use App\Licensing\LicenceIssuer;
use App\Licensing\LicenceSigner;
use App\Licensing\Models\Device;
use App\Licensing\Models\Licence;
use App\Licensing\Models\LicenceEvent;
use App\Licensing\PassIssuer;
use App\Models\Branch;
use App\Models\Business;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class DeviceActivationTest extends TestCase
{
    use RefreshDatabase;

    private Business $business;

    private User $owner;

    private Licence $licence;

    private Branch $branch;

    protected function setUp(): void
    {
        parent::setUp();
        [$this->business, $this->owner] = $this->makeBusiness();
        $this->licence = app(LicenceIssuer::class)->issue($this->business->id, 'starter', now()->addYear());
        $this->branch = $this->as($this->business, fn () => Branch::query()->firstOrFail());
    }

    /** @return array{public: string, secret: string} */
    private function deviceKeys(): array
    {
        $pair = sodium_crypto_sign_keypair();

        return ['public' => sodium_crypto_sign_publickey($pair), 'secret' => sodium_crypto_sign_secretkey($pair)];
    }

    /** @param array<string, mixed> $body */
    private function signedPost(string $path, array $body, string $deviceId, string $secret, ?string $nonce = null, ?int $ts = null): TestResponse
    {
        $json = json_encode($body, JSON_THROW_ON_ERROR);
        $ts ??= time();
        $nonce ??= Str::random(24);
        $message = implode("\n", ['shopx-device:v1', 'POST', $path, (string) $ts, $nonce, hash('sha256', $json)]);
        $sig = Base64Url::encode(sodium_crypto_sign_detached($message, $secret));

        return $this->call('POST', $path, [], [], [], [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_X_DEVICE_ID' => $deviceId,
            'HTTP_X_DEVICE_TIMESTAMP' => (string) $ts,
            'HTTP_X_DEVICE_NONCE' => $nonce,
            'HTTP_X_DEVICE_SIGNATURE' => $sig,
        ], $json);
    }

    /** @return array{device_id: string, pass: string, secret: string} */
    private function activateTill(string $name = 'Till 1'): array
    {
        $keys = $this->deviceKeys();
        $res = $this->postJson('/api/till/activations', [
            'public_key' => base64_encode($keys['public']),
            'kind' => 'till',
            'device_info' => ['hostname' => 'till-pc', 'os' => 'Windows 11', 'app_version' => '0.1.0'],
        ])->assertCreated();
        $code = $res->json('code');
        $this->assertMatchesRegularExpression('/^[A-Z2-9]{4}-[A-Z2-9]{4}$/', $code);

        // Pending until the owner approves.
        $this->getJson('/api/till/activations/'.$res->json('request_id'))->assertOk()->assertJson(['status' => 'pending'])->assertJsonMissing(['pass']);

        $this->actingAs($this->owner)
            ->post(route('devices.activate'), ['code' => strtolower($code), 'branch_id' => $this->branch->id, 'name' => $name])
            ->assertSessionHasNoErrors()
            ->assertRedirect();

        $poll = $this->getJson('/api/till/activations/'.$res->json('request_id'))->assertOk()->assertJson(['status' => 'approved']);

        return ['device_id' => $poll->json('device_id'), 'pass' => $poll->json('pass'), 'secret' => $keys['secret']];
    }

    public function test_till_activation_end_to_end(): void
    {
        ['device_id' => $deviceId, 'pass' => $pass] = $this->activateTill();

        $payload = PassIssuer::verify($pass, $this->vendorPublicKey());
        $this->assertNotNull($payload);
        $device = Device::query()->findOrFail($deviceId);
        $this->assertSame($device->key_fingerprint, $payload['key_fingerprint']);
        $this->assertSame($this->branch->id, $payload['branch_id']);
        // The version the till sent with its request shows before the first renewal.
        $this->assertSame('0.1.0', $device->getAttribute('app_version'));
        $this->assertSame('starter', $payload['plan']);
        $this->assertSame(1, $payload['limits']['tills']);

        // A tampered pass fails.
        [$body, $sig] = explode('.', $pass);
        $json = json_decode((string) Base64Url::decode($body), true);
        $json['limits']['tills'] = 99;
        $this->assertNull(PassIssuer::verify(Base64Url::encode((string) json_encode($json)).'.'.$sig, $this->vendorPublicKey()));

        // Codes are stored hashed only.
        $this->assertDatabaseMissing('lic_activation_requests', ['code_hash' => null]);
        $this->assertTrue(LicenceEvent::query()->where('action', 'device.activated')->exists());
    }

    public function test_till_above_the_limit_is_refused_and_others_keep_working(): void
    {
        $first = $this->activateTill();

        ['code' => $code] = app(DeviceActivation::class)->request(base64_encode($this->deviceKeys()['public']), 'till');
        $this->actingAs($this->owner)
            ->post(route('devices.activate'), ['code' => $code, 'branch_id' => $this->branch->id, 'name' => 'Till 2'])
            ->assertSessionHasErrors('licence');

        $this->assertSame(1, Device::query()->count());
        $this->signedPost('/api/till/pass/renew', ['app_version' => '0.1.0'], $first['device_id'], $first['secret'])->assertOk();
    }

    public function test_code_works_once_and_expires(): void
    {
        ['code' => $code] = app(DeviceActivation::class)->request(base64_encode($this->deviceKeys()['public']), 'till');
        $this->travel(31)->minutes();
        $this->actingAs($this->owner)
            ->post(route('devices.activate'), ['code' => $code, 'branch_id' => $this->branch->id, 'name' => 'Late'])
            ->assertSessionHasErrors('licence');

        $this->travelBack();
        $this->activateTill();
        // Approving the used code again fails.
        ['code' => $code2] = app(DeviceActivation::class)->request(base64_encode($this->deviceKeys()['public']), 'phone');
        app(DeviceActivation::class)->approve($code2, $this->licence, $this->branch->id, 'Phone', $this->owner->id);
        $this->expectExceptionMessage('already used');
        app(DeviceActivation::class)->approve($code2, $this->licence, $this->branch->id, 'Phone', $this->owner->id);
    }

    public function test_offline_activation_with_request_and_response_codes(): void
    {
        $keys = $this->deviceKeys();
        $body = Base64Url::encode((string) json_encode(['public_key' => base64_encode($keys['public']), 'kind' => 'till', 'device_info' => ['hostname' => 'offline-pc']]));
        $requestCode = $body.'.'.Base64Url::encode(sodium_crypto_sign_detached(DeviceActivation::OFFLINE_DOMAIN.$body, $keys['secret']));

        $this->actingAs($this->owner)
            ->post(route('devices.activate'), ['request_code' => $requestCode, 'branch_id' => $this->branch->id, 'name' => 'Offline till'])
            ->assertSessionHasNoErrors()
            ->assertSessionHas('response_code');

        $pass = session('response_code');
        $this->assertSame(hash('sha256', $keys['public']), PassIssuer::verify($pass, $this->vendorPublicKey())['key_fingerprint']);

        // A request code signed by a different key is refused.
        $other = $this->deviceKeys();
        $forged = $body.'.'.Base64Url::encode(sodium_crypto_sign_detached(DeviceActivation::OFFLINE_DOMAIN.$body, $other['secret']));
        $this->actingAs($this->owner)
            ->post(route('devices.activate'), ['request_code' => $forged, 'branch_id' => $this->branch->id, 'name' => 'Forged'])
            ->assertSessionHasErrors('licence');
    }

    public function test_signed_renewal_rejects_replays_bad_signatures_and_blocked_devices(): void
    {
        $till = $this->activateTill();
        $nonce = Str::random(24);

        $ok = $this->signedPost('/api/till/pass/renew', ['app_version' => '0.2.0'], $till['device_id'], $till['secret'], $nonce)->assertOk();
        $this->assertNotNull(PassIssuer::verify($ok->json('pass'), $this->vendorPublicKey()));
        $this->assertSame('0.2.0', Device::query()->find($till['device_id'])->app_version);

        $this->signedPost('/api/till/pass/renew', ['app_version' => '0.2.0'], $till['device_id'], $till['secret'], $nonce)
            ->assertUnauthorized()->assertJson(['reason' => 'replayed']);

        $this->signedPost('/api/till/pass/renew', [], $till['device_id'], $this->deviceKeys()['secret'])
            ->assertUnauthorized()->assertJson(['reason' => 'bad_signature']);

        $this->signedPost('/api/till/pass/renew', [], $till['device_id'], $till['secret'], ts: time() - 3600)
            ->assertUnauthorized()->assertJson(['reason' => 'clock_skew']);

        $this->actingAs($this->owner)->post(route('devices.block', $till['device_id']))->assertRedirect();
        $this->signedPost('/api/till/pass/renew', [], $till['device_id'], $till['secret'])
            ->assertForbidden()->assertJson(['reason' => 'device_blocked']);
    }

    public function test_malformed_keys_are_refused_not_crashed(): void
    {
        $this->postJson('/api/till/activations', ['public_key' => 'bm90LWEta2V5', 'kind' => 'till'])
            ->assertStatus(422)->assertJson(['reason' => 'bad_key']);

        $body = Base64Url::encode((string) json_encode(['public_key' => 'short', 'kind' => 'till']));
        $this->actingAs($this->owner)
            ->post(route('devices.activate'), ['request_code' => $body.'.AAAA', 'branch_id' => $this->branch->id, 'name' => 'Bad'])
            ->assertSessionHasErrors('licence');
    }

    public function test_cashier_cannot_approve_tills(): void
    {
        $cashier = $this->as($this->business, function () {
            $u = User::factory()->create();
            $u->forceFill(['business_id' => $this->business->id])->save();
            $u->assignRole(Role::query()->where('name', 'Cashier')->firstOrFail());

            return $u;
        });

        $this->actingAs($cashier)->get(route('devices.index'))->assertForbidden();
    }

    public function test_registration_creates_business_and_trial_licence(): void
    {
        $this->post(route('register.store'), [
            'name' => 'Nimal', 'business_name' => 'Nimal Stores', 'email' => 'nimal@example.test',
            'password' => 'password', 'password_confirmation' => 'password',
        ])->assertRedirect();

        $user = User::query()->where('email', 'nimal@example.test')->firstOrFail();
        $licence = Licence::query()->where('business_id', $user->business_id)->firstOrFail();
        $this->assertTrue($licence->is_trial);
        $this->assertSame('Nimal Stores', $user->business->name);
        $this->assertTrue($user->hasPermission('devices.manage'));
    }

    /**
     * Fixed vector for the till's Rust tests (till/src-tauri/src/licence.rs):
     * a pass signed with a known vendor seed, and a device request signed
     * with a known device seed. Regenerate with UPDATE_FIXTURES=1.
     */
    public function test_cross_language_fixture_is_current(): void
    {
        $vendor = sodium_crypto_sign_seed_keypair(str_repeat("\x01", 32));
        $device = sodium_crypto_sign_seed_keypair(str_repeat("\x02", 32));
        $signer = new class(sodium_crypto_sign_secretkey($vendor)) implements LicenceSigner
        {
            public function __construct(private string $sk) {}

            public function sign(string $message): string
            {
                return sodium_crypto_sign_detached($message, $this->sk);
            }

            public function publicKey(): string
            {
                return sodium_crypto_sign_publickey_from_secretkey($this->sk);
            }
        };

        $licence = (new Licence)->forceFill([
            'id' => '0190f000-0000-7000-8000-000000000001', 'licence_number' => 'SX-TEST-0000-0001',
            'business_id' => '0190f000-0000-7000-8000-0000000000b1', 'plan' => 'business', 'addons' => ['scales'],
            'limits' => ['branches' => 3, 'tills' => 5, 'phones' => 5], 'is_trial' => false,
            'ends_at' => '2027-12-31T00:00:00Z', 'updates_until' => null, 'grace_days' => 14, 'warning_days' => 14, 'suspended_at' => null,
        ]);
        $dev = (new Device)->forceFill([
            'id' => '0190f000-0000-7000-8000-0000000000d1', 'branch_id' => '0190f000-0000-7000-8000-0000000000c1',
            'key_fingerprint' => hash('sha256', sodium_crypto_sign_publickey($device)),
        ]);
        config(['licensing.pass_days' => 30]);
        $pass = (new PassIssuer($signer))->issue($licence, $dev, Carbon::parse('2027-01-01T00:00:00Z'));

        $reqBody = '{"app_version":"0.1.0"}';
        $reqMessage = implode("\n", ['shopx-device:v1', 'POST', '/api/till/pass/renew', '1798761600', 'fixture-nonce-0000000001', hash('sha256', $reqBody)]);

        $fixture = [
            '_comment' => 'Generated by web/tests/Feature/Licensing/DeviceActivationTest::test_cross_language_fixture_is_current',
            'vendor_public_key' => base64_encode(sodium_crypto_sign_publickey($vendor)),
            'device_seed_hex' => bin2hex(str_repeat("\x02", 32)),
            'device_public_key' => base64_encode(sodium_crypto_sign_publickey($device)),
            'pass' => $pass,
            'pass_issued_at' => '2027-01-01T00:00:00Z',
            'request' => [
                'method' => 'POST', 'path' => '/api/till/pass/renew', 'timestamp' => 1798761600,
                'nonce' => 'fixture-nonce-0000000001', 'body' => $reqBody,
                'signature' => Base64Url::encode(sodium_crypto_sign_detached($reqMessage, sodium_crypto_sign_secretkey($device))),
            ],
        ];
        $path = base_path('../packages/shared/fixtures/pass-vector.json');
        $encoded = json_encode($fixture, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES)."\n";

        if (getenv('UPDATE_FIXTURES') === '1') {
            file_put_contents($path, $encoded);
        }
        $this->assertFileExists($path, 'Run with UPDATE_FIXTURES=1 to create the fixture.');
        $this->assertSame($encoded, file_get_contents($path));
    }
}
