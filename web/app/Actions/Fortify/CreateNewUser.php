<?php

namespace App\Actions\Fortify;

use App\Concerns\PasswordValidationRules;
use App\Concerns\ProfileValidationRules;
use App\Domain\Business\BusinessProvisioner;
use App\Licensing\LicenceIssuer;
use App\Models\User;
use Illuminate\Support\Facades\Validator;
use Laravel\Fortify\Contracts\CreatesNewUsers;

class CreateNewUser implements CreatesNewUsers
{
    use PasswordValidationRules, ProfileValidationRules;

    public function __construct(
        private readonly BusinessProvisioner $provisioner,
        private readonly LicenceIssuer $licences,
    ) {}

    /**
     * Validate and create a newly registered user.
     *
     * @param  array<string, string>  $input
     */
    public function create(array $input): User
    {
        Validator::make($input, [
            ...$this->profileRules(),
            'password' => $this->passwordRules(),
            'business_name' => ['required', 'string', 'max:120'],
        ])->validate();

        // Signing up creates the owner's business with everything needed to sell.
        $business = $this->provisioner->provision($input['business_name'], [
            'name' => $input['name'],
            'email' => $input['email'],
            'password' => $input['password'],
        ]);

        $this->licences->issueTrial($business->id);

        return User::query()->where('business_id', $business->id)->where('email', $input['email'])->firstOrFail();
    }
}
