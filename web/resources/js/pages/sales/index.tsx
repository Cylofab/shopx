import { Head, Link } from '@inertiajs/react';
import Heading from '@/components/heading';
import Pager, { type Paginated } from '@/components/pager';
import { Badge } from '@/components/ui/badge';
import { dateTime, flagLabel, money } from '@/lib/format';
import { index, show } from '@/routes/sales';

type Row = {
    id: string;
    number: string;
    sold_at: string;
    till: string;
    total_minor: number;
    tax_minor: number;
    flags: string[];
};

type Props = { sales: Paginated<Row>; filters: { flagged: boolean } };

export default function Sales({ sales, filters }: Props) {
    return (
        <>
            <Head title="Sales" />
            <div className="flex flex-col gap-6 p-4 md:p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <Heading
                        variant="small"
                        title="Sales"
                        description="Bills from the tills, with totals worked out again by the server."
                    />
                    <div className="flex gap-3 text-sm">
                        <Link
                            href={index()}
                            className={
                                filters.flagged ? 'underline' : 'font-medium'
                            }
                        >
                            All
                        </Link>
                        <Link
                            href={index.url({ query: { flagged: 1 } })}
                            className={
                                filters.flagged ? 'font-medium' : 'underline'
                            }
                        >
                            Needs a look
                        </Link>
                    </div>
                </div>
                <div className="overflow-x-auto rounded-xl border">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50 text-left">
                            <tr>
                                <th className="p-3">Bill</th>
                                <th className="p-3">When</th>
                                <th className="p-3">Till</th>
                                <th className="p-3 text-right">Tax</th>
                                <th className="p-3 text-right">Total</th>
                                <th className="p-3" />
                            </tr>
                        </thead>
                        <tbody>
                            {sales.data.length === 0 && (
                                <tr>
                                    <td
                                        colSpan={6}
                                        className="p-6 text-center text-muted-foreground"
                                    >
                                        {filters.flagged
                                            ? 'Nothing needs a look.'
                                            : 'No sales yet. Sales appear here when tills sync.'}
                                    </td>
                                </tr>
                            )}
                            {sales.data.map((s) => (
                                <tr key={s.id} className="border-t">
                                    <td className="p-3 font-mono text-xs">
                                        <Link
                                            href={show(s.id)}
                                            className="hover:underline"
                                        >
                                            {s.number}
                                        </Link>
                                    </td>
                                    <td className="p-3">
                                        {dateTime(s.sold_at)}
                                    </td>
                                    <td className="p-3">{s.till}</td>
                                    <td className="p-3 text-right tabular-nums">
                                        {money(s.tax_minor)}
                                    </td>
                                    <td className="p-3 text-right font-medium tabular-nums">
                                        {money(s.total_minor)}
                                    </td>
                                    <td className="p-3">
                                        <div className="flex flex-wrap justify-end gap-1">
                                            {s.flags.map((f) => (
                                                <Badge
                                                    key={f}
                                                    variant="secondary"
                                                >
                                                    {flagLabel(f)}
                                                </Badge>
                                            ))}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <Pager page={sales} />
            </div>
        </>
    );
}

Sales.layout = {
    breadcrumbs: [{ title: 'Sales', href: index() }],
};
