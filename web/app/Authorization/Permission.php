<?php

namespace App\Authorization;

/** Web and phone-app permissions. A role holding "*" has all of them. */
enum Permission: string
{
    case ProductsView = 'products.view';
    case ProductsManage = 'products.manage';
    case StockView = 'stock.view';
    case StockAdjust = 'stock.adjust';
    case StockTransfer = 'stock.transfer';
    case CostView = 'cost.view';
    case AccountingView = 'accounting.view';
    case AccountingPost = 'accounting.post';
    case DevicesManage = 'devices.manage';
    case UsersManage = 'users.manage';
    case BranchesManage = 'branches.manage';
    case ReportsView = 'reports.view';
}
