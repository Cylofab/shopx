<?php

namespace App\Http\Controllers\Staff;

use App\Authorization\Permission;
use App\Http\Controllers\Controller;
use App\Models\Role;
use App\Models\User;
use App\Tenancy\CurrentBusiness;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The people who use the web admin and, later, the phone app. A new person
 * gets an email with a link to set their own password; nobody types another
 * person's password.
 */
final class StaffController extends Controller
{
    public function __construct(private readonly CurrentBusiness $current) {}

    public function index(Request $request): Response
    {
        Gate::authorize(Permission::UsersManage->value);
        $roles = Role::query()->orderBy('name')->get(['id', 'name']);

        return Inertia::render('staff/index', [
            'staff' => $this->members()->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $u->name,
                'email' => $u->email,
                'role_id' => $u->roles->first()?->id,
                'two_factor' => $u->two_factor_confirmed_at !== null,
                'is_me' => $u->id === $request->user()?->getAuthIdentifier(),
            ]),
            'roles' => $roles,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        Gate::authorize(Permission::UsersManage->value);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:255', Rule::unique('users', 'email')],
            'role_id' => ['required', 'uuid'],
        ]);
        $role = Role::query()->whereKey($data['role_id'])->firstOrFail(); // scoped: own roles only

        $user = DB::transaction(function () use ($data, $role) {
            $user = new User(['name' => $data['name'], 'email' => strtolower($data['email']), 'password' => Str::password(40)]);
            $user->business_id = $this->current->idOrFail();
            // The owner vouches for the address; the person proves it by using the emailed link.
            $user->forceFill(['email_verified_at' => now()]);
            $user->save();
            $user->assignRole($role);

            return $user;
        });
        Password::sendResetLink(['email' => $user->email]);

        return back()->with('success', "{$user->name} is added. They got an email to set their password.");
    }

    public function update(Request $request, int $user): RedirectResponse
    {
        Gate::authorize(Permission::UsersManage->value);
        $member = $this->member($user);
        $role = Role::query()->whereKey($request->validate(['role_id' => ['required', 'uuid']])['role_id'])->firstOrFail();

        DB::transaction(function () use ($member, $role) {
            $this->keepAnOwner($member, $role);
            $member->roles()->detach();
            $member->assignRole($role);
        });

        return back()->with('success', "{$member->name} is now {$role->getAttribute('name')}.");
    }

    public function destroy(Request $request, int $user): RedirectResponse
    {
        Gate::authorize(Permission::UsersManage->value);
        $member = $this->member($user);
        if ($member->id === $request->user()?->getAuthIdentifier()) {
            throw ValidationException::withMessages(['staff' => 'You cannot remove yourself.']);
        }
        DB::transaction(function () use ($member) {
            $this->keepAnOwner($member, null);
            $member->delete();
        });

        return back()->with('success', "{$member->name} is removed and can no longer sign in.");
    }

    /** @return Collection<int, User> */
    private function members()
    {
        return User::query()->where('business_id', $this->current->idOrFail())->with('roles')->orderBy('name')->get();
    }

    private function member(int $id): User
    {
        return User::query()->where('business_id', $this->current->idOrFail())->findOrFail($id);
    }

    /** The business must always keep at least one Owner. */
    private function keepAnOwner(User $member, ?Role $newRole): void
    {
        $owner = Role::query()->where('name', 'Owner')->first();
        if ($owner === null || ! $member->roles()->whereKey($owner->id)->exists() || $newRole?->id === $owner->id) {
            return;
        }
        // Lock the rows, then count them: PostgreSQL does not allow FOR UPDATE with count().
        $owners = count(DB::table('role_user')->where('role_id', $owner->id)->lockForUpdate()->pluck('id')->all());
        if ($owners <= 1) {
            throw ValidationException::withMessages(['staff' => 'The business needs at least one Owner. Make someone else Owner first.']);
        }
    }
}
