import { Head, Link } from '@inertiajs/react';
import Heading from '@/components/heading';
import { Badge } from '@/components/ui/badge';
import { dateTime, money } from '@/lib/format';
import { dashboard } from '@/routes';
import { index as devicesIndex } from '@/routes/devices';
import { index as productsIndex } from '@/routes/products';
import { index as salesIndex, show as saleShow } from '@/routes/sales';

type Props = {
    business: { name: string; currency: string };
    can_see_sales: boolean;
    today: { count: number; total_minor: number; tax_minor: number };
    days: { day: string; total_minor: number }[];
    recent: {
        id: string;
        number: string;
        sold_at: string;
        total_minor: number;
        flags: string[];
    }[];
    flagged: number;
    tills: {
        active: number;
        online: number;
        licence_state: string;
        licence_ends_at: string;
    } | null;
    products: number;
    negative_stock: number;
};

function Stat({
    label,
    value,
    note,
    href,
}: {
    label: string;
    value: string;
    note?: string;
    href?: string;
}) {
    const body = (
        <div className="h-full rounded-xl border p-4">
            <div className="text-sm text-muted-foreground">{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">
                {value}
            </div>
            {note && (
                <div className="mt-1 text-xs text-muted-foreground">{note}</div>
            )}
        </div>
    );

    return href ? (
        <Link href={href} className="block transition hover:opacity-80">
            {body}
        </Link>
    ) : (
        body
    );
}

export default function Dashboard(props: Props) {
    const { business, can_see_sales, today, days, recent, tills } = props;
    const best = Math.max(1, ...days.map((d) => d.total_minor));

    return (
        <>
            <Head title="Dashboard" />
            <div className="flex flex-col gap-6 p-4 md:p-6">
                <Heading
                    variant="small"
                    title={business.name}
                    description="Today at a glance"
                />

                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {can_see_sales && (
                        <Stat
                            label={`Sales today (${business.currency})`}
                            value={money(today.total_minor)}
                            note={`${today.count} bill${today.count === 1 ? '' : 's'} · tax ${money(today.tax_minor)}`}
                            href={salesIndex().url}
                        />
                    )}
                    {tills && (
                        <Stat
                            label="Tills online"
                            value={`${tills.online} of ${tills.active}`}
                            note={`Licence ${tills.licence_state}, ends ${new Date(tills.licence_ends_at).toLocaleDateString()}`}
                            href={devicesIndex().url}
                        />
                    )}
                    <Stat
                        label="Products for sale"
                        value={String(props.products)}
                        href={productsIndex().url}
                    />
                    <Stat
                        label="Stock below zero"
                        value={String(props.negative_stock)}
                        note={
                            props.negative_stock > 0
                                ? 'Sold more than the system thought you had. Count and correct.'
                                : 'All good'
                        }
                    />
                </div>

                {can_see_sales && (
                    <div className="grid gap-6 lg:grid-cols-2">
                        <section className="space-y-3 rounded-xl border p-4">
                            <h3 className="text-sm font-medium">Last 7 days</h3>
                            <div
                                className="flex h-40 gap-2"
                                role="img"
                                aria-label="Sales per day for the last 7 days"
                            >
                                {days.map((d) => (
                                    <div
                                        key={d.day}
                                        className="flex flex-1 flex-col items-center gap-1"
                                        title={`${d.day}: ${money(d.total_minor)}`}
                                    >
                                        {/* The bar area takes the column's height, so a bar's percentage has something to measure. */}
                                        <div className="flex w-full flex-1 items-end">
                                            <div
                                                className="w-full rounded-t bg-emerald-600/80"
                                                style={{
                                                    height: `${Math.max(2, (d.total_minor / best) * 100)}%`,
                                                }}
                                            />
                                        </div>
                                        <span className="text-xs text-muted-foreground">
                                            {new Date(
                                                `${d.day}T00:00:00`,
                                            ).toLocaleDateString(undefined, {
                                                weekday: 'short',
                                            })}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </section>
                        <section className="space-y-3 rounded-xl border p-4">
                            <div className="flex items-center justify-between">
                                <h3 className="text-sm font-medium">
                                    Latest bills
                                </h3>
                                {props.flagged > 0 && (
                                    <Link
                                        href={salesIndex.url({
                                            query: { flagged: 1 },
                                        })}
                                        className="text-sm text-amber-700 underline"
                                    >
                                        {props.flagged} need a look
                                    </Link>
                                )}
                            </div>
                            {recent.length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                    No sales yet. Activate a till under Tills
                                    and devices, add products, and sell.
                                </p>
                            ) : (
                                <ul className="divide-y text-sm">
                                    {recent.map((s) => (
                                        <li
                                            key={s.id}
                                            className="flex items-center justify-between py-2"
                                        >
                                            <Link
                                                href={saleShow(s.id)}
                                                className="font-mono text-xs hover:underline"
                                            >
                                                {s.number}
                                            </Link>
                                            <span className="text-muted-foreground">
                                                {dateTime(s.sold_at)}
                                            </span>
                                            <span className="flex items-center gap-2 tabular-nums">
                                                {s.flags.length > 0 && (
                                                    <Badge variant="secondary">
                                                        !
                                                    </Badge>
                                                )}
                                                {money(s.total_minor)}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </section>
                    </div>
                )}
            </div>
        </>
    );
}

Dashboard.layout = {
    breadcrumbs: [{ title: 'Dashboard', href: dashboard() }],
};
