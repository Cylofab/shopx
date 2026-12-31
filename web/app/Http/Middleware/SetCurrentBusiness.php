<?php

namespace App\Http\Middleware;

use App\Tenancy\CurrentBusiness;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class SetCurrentBusiness
{
    public function __construct(private readonly CurrentBusiness $current) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $this->current->set($user?->business_id);

        try {
            return $next($request);
        } finally {
            $this->current->set(null);
        }
    }
}
