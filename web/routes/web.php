<?php

use App\Http\Controllers\Devices\DeviceController;
use Illuminate\Support\Facades\Route;

Route::inertia('/', 'welcome')->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::inertia('dashboard', 'dashboard')->name('dashboard');

    Route::get('devices', [DeviceController::class, 'index'])->name('devices.index');
    Route::post('devices/activate', [DeviceController::class, 'activate'])->name('devices.activate');
    Route::post('devices/{device}/block', [DeviceController::class, 'block'])->name('devices.block');
});

require __DIR__.'/settings.php';
