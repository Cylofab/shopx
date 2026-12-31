<?php

namespace Tests\Feature\Staff;

use App\Models\Role;
use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class StaffTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_adds_a_manager_who_gets_a_set_password_email(): void
    {
        Notification::fake();
        [$business, $owner] = $this->makeBusiness();
        $manager = $this->as($business, fn () => Role::query()->where('name', 'Manager')->firstOrFail());

        $this->actingAs($owner)->post(route('staff.store'), ['name' => 'Kamal', 'email' => 'Kamal@Shop.test', 'role_id' => $manager->id])->assertSessionHasNoErrors();

        $kamal = User::query()->where('email', 'kamal@shop.test')->firstOrFail();
        $this->assertSame($business->id, $kamal->business_id);
        $this->assertTrue($kamal->hasPermission('products.manage'));
        $this->assertFalse($kamal->hasPermission('users.manage'));
        Notification::assertSentTo($kamal, ResetPassword::class);

        // The manager cannot manage staff.
        $this->actingAs($kamal)->get(route('staff.index'))->assertForbidden();
    }

    public function test_the_last_owner_stays_and_nobody_removes_themselves(): void
    {
        [$business, $owner] = $this->makeBusiness();
        $manager = $this->as($business, fn () => Role::query()->where('name', 'Manager')->firstOrFail());

        $this->actingAs($owner)->put(route('staff.update', $owner->id), ['role_id' => $manager->id])->assertSessionHasErrors('staff');
        $this->actingAs($owner)->delete(route('staff.destroy', $owner->id))->assertSessionHasErrors('staff');
        $this->assertTrue($owner->fresh()?->hasPermission('users.manage'));
    }

    public function test_cannot_touch_another_businesss_people(): void
    {
        [, $owner] = $this->makeBusiness();
        [, $stranger] = $this->makeBusiness('Stranger Shop');

        $this->actingAs($owner)->delete(route('staff.destroy', $stranger->id))->assertNotFound();
        $this->assertNotNull($stranger->fresh());
        $otherRole = $this->as($stranger->business()->firstOrFail(), fn () => Role::query()->where('name', 'Owner')->firstOrFail());
        $this->actingAs($owner)->post(route('staff.store'), ['name' => 'X', 'email' => 'x@shop.test', 'role_id' => $otherRole->id])->assertNotFound();
    }
}
