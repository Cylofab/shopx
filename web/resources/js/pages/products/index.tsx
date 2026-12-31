import { Head, Link, router } from '@inertiajs/react';
import { useState } from 'react';
import FlashMessage from '@/components/flash-message';
import Heading from '@/components/heading';
import Pager, { type Paginated } from '@/components/pager';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { money, qty } from '@/lib/format';
import { create, edit, index } from '@/routes/products';

type Row = {
    id: string;
    product_id: string;
    name: string;
    sku: string;
    price_minor: number;
    tax_code: string | null;
    on_hand_milli: number;
    is_active: boolean;
};

type Props = {
    products: Paginated<Row>;
    filters: { q: string };
    can_manage: boolean;
};

export default function Products({ products, filters, can_manage }: Props) {
    const [q, setQ] = useState(filters.q);

    return (
        <>
            <Head title="Products" />
            <div className="flex flex-col gap-6 p-4 md:p-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <Heading
                        variant="small"
                        title="Products"
                        description="What the tills sell. Changes reach every till on its next sync."
                    />
                    {can_manage && (
                        <Button asChild>
                            <Link href={create()}>Add product</Link>
                        </Button>
                    )}
                </div>
                <FlashMessage />

                <form
                    className="flex max-w-md gap-2"
                    onSubmit={(e) => {
                        e.preventDefault();
                        router.get(
                            index.url({ query: q ? { q } : {} }),
                            {},
                            { preserveState: true },
                        );
                    }}
                >
                    <Input
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Name, code or barcode"
                        aria-label="Search products"
                    />
                    <Button type="submit" variant="outline">
                        Search
                    </Button>
                </form>

                <div className="overflow-x-auto rounded-xl border">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50 text-left">
                            <tr>
                                <th className="p-3">Name</th>
                                <th className="p-3">Code</th>
                                <th className="p-3 text-right">Price</th>
                                <th className="p-3">Tax</th>
                                <th className="p-3 text-right">In stock</th>
                                <th className="p-3" />
                            </tr>
                        </thead>
                        <tbody>
                            {products.data.length === 0 && (
                                <tr>
                                    <td
                                        colSpan={6}
                                        className="p-6 text-center text-muted-foreground"
                                    >
                                        {filters.q
                                            ? `Nothing matches "${filters.q}".`
                                            : 'No products yet. Add the first one, and the tills can start selling it.'}
                                    </td>
                                </tr>
                            )}
                            {products.data.map((p) => (
                                <tr key={p.id} className="border-t">
                                    <td className="p-3 font-medium">
                                        <Link
                                            href={edit(p.product_id)}
                                            className="hover:underline"
                                        >
                                            {p.name}
                                        </Link>
                                    </td>
                                    <td className="p-3 font-mono text-xs">
                                        {p.sku}
                                    </td>
                                    <td className="p-3 text-right tabular-nums">
                                        {money(p.price_minor)}
                                    </td>
                                    <td className="p-3">{p.tax_code ?? '—'}</td>
                                    <td
                                        className={`p-3 text-right tabular-nums ${p.on_hand_milli < 0 ? 'text-red-600' : ''}`}
                                    >
                                        {qty(p.on_hand_milli)}
                                    </td>
                                    <td className="p-3 text-right">
                                        {!p.is_active && (
                                            <Badge variant="secondary">
                                                Not for sale
                                            </Badge>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <Pager page={products} />
            </div>
        </>
    );
}

Products.layout = {
    breadcrumbs: [{ title: 'Products', href: index() }],
};
