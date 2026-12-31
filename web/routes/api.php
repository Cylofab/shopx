<?php

use App\Http\Controllers\Till\ActivationController;
use App\Http\Controllers\Till\PassController;
use App\Licensing\Http\VerifyDeviceSignature;
use Illuminate\Support\Facades\Route;

Route::prefix('till')->group(function () {
    Route::post('activations', [ActivationController::class, 'store'])->middleware('throttle:10,1');
    Route::get('activations/{activationRequest}', [ActivationController::class, 'show'])->middleware('throttle:60,1');

    Route::middleware(VerifyDeviceSignature::class)->group(function () {
        Route::post('pass/renew', [PassController::class, 'renew']);
    });
});
