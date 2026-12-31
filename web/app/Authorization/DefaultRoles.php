<?php

namespace App\Authorization;

final class DefaultRoles
{
    /**
     * @return array<string, array{web_permissions: list<string>, phone_permissions: list<string>, approvals: array<string, array<string, mixed>>}>
     */
    public static function all(): array
    {
        $all = array_map(fn (ApprovalMethod $m) => $m->value, ApprovalMethod::cases());
        $everyAction = [];
        foreach (ApprovalAction::cases() as $a) {
            $everyAction[$a->value] = ['methods' => $all, 'self_approve' => false];
        }

        return [
            'Owner' => [
                'web_permissions' => ['*'],
                'phone_permissions' => ['*'],
                'approvals' => $everyAction,
            ],
            'Manager' => [
                'web_permissions' => [
                    Permission::ProductsView->value, Permission::ProductsManage->value, Permission::StockView->value,
                    Permission::StockAdjust->value, Permission::StockTransfer->value, Permission::ReportsView->value,
                ],
                'phone_permissions' => [Permission::ReportsView->value, Permission::StockView->value],
                'approvals' => array_merge($everyAction, [
                    ApprovalAction::PriceOrDiscount->value => ['methods' => $all, 'max_percent_bp' => 2000, 'self_approve' => false],
                ]),
            ],
            'Cashier' => [
                'web_permissions' => [],
                'phone_permissions' => [],
                'approvals' => [
                    // Small discounts need no request (plan: approval limits).
                    ApprovalAction::PriceOrDiscount->value => ['methods' => [], 'max_percent_bp' => 500, 'self_approve' => true],
                ],
            ],
        ];
    }
}
