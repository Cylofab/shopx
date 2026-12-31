import { Head, Link } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { dateTime, flagLabel, money, qty } from '@/lib/format';
import { index } from '@/routes/sales';

type Sale = {
    id: string;
    number: string;
    sold_at: string;
    received_at: string;
    branch: string | null;
    till: string | null;
    gross_minor: number;
    discount_minor: number;
    tax_minor: number;
    total_minor: number;
    paid_minor: number;
    change_minor: number;
    till_total_minor: number;
    flags: string[];
    journal_number: number | null;
    lines: {
        line_no: number;
        name: string;
        qty_milli: number;
        unit_price_minor: number;
        catalog_price_minor: number;
        discount_minor: number;
        net_minor: number;
        tax_code: string | null;
        tax_minor: number;
    }[];
    payments: { method: string; amount_minor: number }[];
};

export default function SaleShow({ sale }: { sale: Sale }) {
    const rows: [string, number][] = [
        ['Before discount', sale.gross_minor],
        ['Discount', -sale.discount_minor],
        ['Total', sale.total_minor],
        ['Tax included', sale.tax_minor],
        ['Paid', sale.paid_minor],
        ['Change', sale.change_minor],
    ];

    return (
        <>
            <Head title={`Bill ${sale.number}`} />
            <div className="flex max-w-4xl flex-col gap-6 p-4 md:p-6">
                <Heading
                    variant="small"
                    title={`Bill ${sale.number}`}
                    description={`${sale.branch ?? ''} · ${sale.till ?? ''} · sold ${dateTime(sale.sold_at)}, received ${dateTime(sale.received_at)}`}
                />
                {sale.flags.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                        {sale.flags.map((f) => (
                            <Badge key={f} variant="destructive">
                                {flagLabel(f)}
                            </Badge>
                        ))}
                    </div>
                )}
                <div className="overflow-x-auto rounded-xl border">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50 text-left">
                            <tr>
                                <th className="p-3">Item</th>
                                <th className="p-3 text-right">Qty</th>
                                <th className="p-3 text-right">Price</th>
                                <th className="p-3 text-right">Discount</th>
                                <th className="p-3 text-right">Tax</th>
                                <th className="p-3 text-right">Amount</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sale.lines.map((l) => (
                                <tr key={l.line_no} className="border-t">
                                    <td className="p-3">{l.name}</td>
                                    <td className="p-3 text-right tabular-nums">
                                        {qty(l.qty_milli)}
                                    </td>
                                    <td className="p-3 text-right tabular-nums">
                                        {money(l.unit_price_minor)}
                                        {l.unit_price_minor !==
                                            l.catalog_price_minor && (
                                            <div className="text-xs text-amber-700">
                                                catalog{' '}
                                                {money(l.catalog_price_minor)}
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-3 text-right tabular-nums">
                                        {l.discount_minor
                                            ? money(l.discount_minor)
                                            : '—'}
                                    </td>
                                    <td className="p-3 text-right tabular-nums">
                                        {money(l.tax_minor)}{' '}
                                        <span className="text-muted-foreground">
                                            {l.tax_code}
                                        </span>
                                    </td>
                                    <td className="p-3 text-right tabular-nums">
                                        {money(l.net_minor)}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div className="grid gap-6 md:grid-cols-2">
                    <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
                        {rows.map(([label, value]) => (
                            <div key={label} className="contents">
                                <dt className="text-muted-foreground">
                                    {label}
                                </dt>
                                <dd className="text-right tabular-nums">
                                    {money(value)}
                                </dd>
                            </div>
                        ))}
                        {sale.till_total_minor !== sale.total_minor && (
                            <>
                                <dt className="text-amber-700">Till said</dt>
                                <dd className="text-right text-amber-700 tabular-nums">
                                    {money(sale.till_total_minor)}
                                </dd>
                            </>
                        )}
                    </dl>
                    <div className="space-y-2 text-sm">
                        <h3 className="font-medium">Payments</h3>
                        {sale.payments.map((p, i) => (
                            <div key={i} className="flex justify-between">
                                <span className="capitalize">{p.method}</span>
                                <span className="tabular-nums">
                                    {money(p.amount_minor)}
                                </span>
                            </div>
                        ))}
                        <p className="text-muted-foreground">
                            {sale.journal_number
                                ? `Booked as journal entry #${sale.journal_number}.`
                                : 'No journal entry (nothing of value changed hands).'}
                        </p>
                    </div>
                </div>
                <Link href={index()} className="text-sm underline">
                    Back to sales
                </Link>
            </div>
        </>
    );
}

SaleShow.layout = {
    breadcrumbs: [{ title: 'Sales', href: index() }],
};
