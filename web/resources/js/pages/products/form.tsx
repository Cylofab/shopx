import { Form, Head, Link } from '@inertiajs/react';
import { useState } from 'react';
import ProductController from '@/actions/App/Http/Controllers/Catalog/ProductController';
import FlashMessage from '@/components/flash-message';
import Heading from '@/components/heading';
import InputError from '@/components/input-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { dateTime, money, qty } from '@/lib/format';
import { index } from '@/routes/products';

type Product = {
    id: string;
    variant_id: string;
    name: string;
    sku: string;
    price: string;
    unit_id: string;
    tax_code: string | null;
    category: string | null;
    brand: string | null;
    barcodes: string[];
    is_active: boolean;
    avg_cost_minor: number | null;
};

type Props = {
    product: Product | null;
    units: { id: string; name: string; symbol: string }[];
    tax_codes: { code: string; name: string; rate_bp: number }[];
    categories: string[];
    brands: string[];
    locations: { id: string; name: string }[];
    stock: { location_id: string; location: string; on_hand_milli: number }[];
    movements: {
        id: string;
        kind: string;
        qty_milli: number;
        location: string | null;
        went_negative: boolean;
        at: string | null;
    }[];
    can_manage: boolean;
    can_adjust_stock: boolean;
};

const selectClass = 'h-9 w-full rounded-md border bg-transparent px-2 text-sm';

const kindText: Record<string, string> = {
    opening: 'Opening stock',
    receipt: 'Received',
    sale: 'Sold',
    adjustment: 'Adjusted',
    transfer_in: 'Moved in',
    transfer_out: 'Moved out',
    customer_return: 'Returned by customer',
    supplier_return: 'Returned to supplier',
    wastage: 'Wastage',
    count_correction: 'Count correction',
};

export default function ProductForm(props: Props) {
    const { product, units, tax_codes, can_manage, can_adjust_stock } = props;
    const [active, setActive] = useState(product?.is_active ?? true);
    const action = product
        ? ProductController.update.form(product.id)
        : ProductController.store.form();
    const defaultUnit =
        units.find((u) => u.symbol === 'pcs')?.id ?? units[0]?.id;

    return (
        <>
            <Head title={product ? product.name : 'Add product'} />
            <div className="grid gap-8 p-4 md:p-6 xl:grid-cols-[minmax(0,40rem)_1fr]">
                <section className="space-y-6">
                    <Heading
                        variant="small"
                        title={product ? product.name : 'Add product'}
                        description="Prices include tax. Scan or type barcodes, one per line."
                    />
                    <FlashMessage />
                    <Form
                        {...action}
                        className="space-y-5"
                        options={{ preserveScroll: true }}
                    >
                        {({ processing, errors }) => (
                            <fieldset
                                disabled={!can_manage}
                                className="space-y-5"
                            >
                                <div className="grid gap-2">
                                    <Label htmlFor="name">Name</Label>
                                    <Input
                                        id="name"
                                        name="name"
                                        required
                                        defaultValue={product?.name}
                                        placeholder="Ceylon Tea 100g"
                                    />
                                    <InputError message={errors.name} />
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="grid gap-2">
                                        <Label htmlFor="sku">Code</Label>
                                        <Input
                                            id="sku"
                                            name="sku"
                                            required
                                            defaultValue={product?.sku}
                                            className="font-mono"
                                            placeholder="TEA-100"
                                        />
                                        <InputError message={errors.sku} />
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="price">
                                            Selling price
                                        </Label>
                                        <Input
                                            id="price"
                                            name="price"
                                            required
                                            inputMode="decimal"
                                            defaultValue={product?.price}
                                            placeholder="450.00"
                                            className="tabular-nums"
                                        />
                                        <InputError message={errors.price} />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="grid gap-2">
                                        <Label htmlFor="unit_id">Sold by</Label>
                                        <select
                                            id="unit_id"
                                            name="unit_id"
                                            defaultValue={
                                                product?.unit_id ?? defaultUnit
                                            }
                                            className={selectClass}
                                        >
                                            {units.map((u) => (
                                                <option key={u.id} value={u.id}>
                                                    {u.name} ({u.symbol})
                                                </option>
                                            ))}
                                        </select>
                                        <InputError message={errors.unit_id} />
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="tax_code">Tax</Label>
                                        <select
                                            id="tax_code"
                                            name="tax_code"
                                            defaultValue={
                                                product
                                                    ? (product.tax_code ?? '')
                                                    : 'VAT'
                                            }
                                            className={selectClass}
                                        >
                                            {tax_codes.map((t) => (
                                                <option
                                                    key={t.code}
                                                    value={t.code}
                                                >
                                                    {t.name} ({t.rate_bp / 100}
                                                    %)
                                                </option>
                                            ))}
                                            <option value="">No tax</option>
                                        </select>
                                        <InputError message={errors.tax_code} />
                                    </div>
                                </div>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="grid gap-2">
                                        <Label htmlFor="category">
                                            Category
                                        </Label>
                                        <Input
                                            id="category"
                                            name="category"
                                            list="categories"
                                            defaultValue={
                                                product?.category ?? ''
                                            }
                                            placeholder="Beverages"
                                        />
                                        <datalist id="categories">
                                            {props.categories.map((c) => (
                                                <option key={c} value={c} />
                                            ))}
                                        </datalist>
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="brand">Brand</Label>
                                        <Input
                                            id="brand"
                                            name="brand"
                                            list="brands"
                                            defaultValue={product?.brand ?? ''}
                                        />
                                        <datalist id="brands">
                                            {props.brands.map((b) => (
                                                <option key={b} value={b} />
                                            ))}
                                        </datalist>
                                    </div>
                                </div>
                                <div className="grid gap-2">
                                    <Label htmlFor="barcodes">Barcodes</Label>
                                    <textarea
                                        id="barcodes"
                                        name="barcodes"
                                        rows={3}
                                        defaultValue={product?.barcodes.join(
                                            '\n',
                                        )}
                                        className="rounded-md border bg-transparent p-2 font-mono text-sm"
                                        placeholder="4791234567890"
                                    />
                                    <InputError message={errors.barcodes} />
                                </div>
                                <label className="flex items-center gap-2 text-sm">
                                    <input
                                        type="checkbox"
                                        checked={active}
                                        onChange={(e) =>
                                            setActive(e.target.checked)
                                        }
                                    />
                                    For sale on the tills
                                    <input
                                        type="hidden"
                                        name="is_active"
                                        value={active ? '1' : '0'}
                                    />
                                </label>

                                {!product && can_adjust_stock && (
                                    <div className="grid grid-cols-2 gap-4 rounded-lg border p-4">
                                        <p className="col-span-2 text-sm text-muted-foreground">
                                            Stock you already have on the shop
                                            floor (optional).
                                        </p>
                                        <div className="grid gap-2">
                                            <Label htmlFor="opening_qty">
                                                Quantity
                                            </Label>
                                            <Input
                                                id="opening_qty"
                                                name="opening_qty"
                                                inputMode="decimal"
                                                placeholder="24"
                                            />
                                            <InputError
                                                message={
                                                    (
                                                        errors as Record<
                                                            string,
                                                            string
                                                        >
                                                    ).opening_qty
                                                }
                                            />
                                        </div>
                                        <div className="grid gap-2">
                                            <Label htmlFor="opening_cost">
                                                Cost each
                                            </Label>
                                            <Input
                                                id="opening_cost"
                                                name="opening_cost"
                                                inputMode="decimal"
                                                placeholder="320.00"
                                            />
                                            <InputError
                                                message={
                                                    (
                                                        errors as Record<
                                                            string,
                                                            string
                                                        >
                                                    ).opening_cost
                                                }
                                            />
                                        </div>
                                    </div>
                                )}

                                {can_manage && (
                                    <div className="flex items-center gap-4">
                                        <Button disabled={processing}>
                                            {product
                                                ? 'Save changes'
                                                : 'Add product'}
                                        </Button>
                                        <Link
                                            href={index()}
                                            className="text-sm underline"
                                        >
                                            Back to products
                                        </Link>
                                    </div>
                                )}
                            </fieldset>
                        )}
                    </Form>
                </section>

                {product && <StockPanel {...props} product={product} />}
            </div>
        </>
    );
}

function StockPanel({
    product,
    stock,
    movements,
    locations,
    can_adjust_stock,
}: Props & { product: Product }) {
    const total = stock.reduce((sum, s) => sum + s.on_hand_milli, 0);

    return (
        <section className="space-y-6">
            <Heading
                variant="small"
                title={`In stock: ${qty(total)}`}
                description={
                    product.avg_cost_minor !== null
                        ? `Average cost ${money(product.avg_cost_minor)}`
                        : undefined
                }
            />
            <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-sm">
                    <tbody>
                        {stock.map((s) => (
                            <tr
                                key={s.location_id}
                                className="border-t first:border-t-0"
                            >
                                <td className="p-3">{s.location}</td>
                                <td
                                    className={`p-3 text-right tabular-nums ${s.on_hand_milli < 0 ? 'text-red-600' : ''}`}
                                >
                                    {qty(s.on_hand_milli)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {can_adjust_stock && (
                <Form
                    {...ProductController.receiveStock.form(product.id)}
                    resetOnSuccess
                    options={{ preserveScroll: true }}
                    className="grid grid-cols-2 gap-4 rounded-lg border p-4"
                >
                    {({ processing, errors }) => (
                        <>
                            <p className="col-span-2 text-sm font-medium">
                                Add stock
                            </p>
                            <div className="grid gap-2">
                                <Label htmlFor="location_id">Where</Label>
                                <select
                                    id="location_id"
                                    name="location_id"
                                    className={selectClass}
                                >
                                    {locations.map((l) => (
                                        <option key={l.id} value={l.id}>
                                            {l.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="kind">Why</Label>
                                <select
                                    id="kind"
                                    name="kind"
                                    className={selectClass}
                                >
                                    <option value="receipt">
                                        Delivery (to pay supplier)
                                    </option>
                                    <option value="opening">
                                        Opening stock (already paid)
                                    </option>
                                </select>
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="qty">Quantity</Label>
                                <Input
                                    id="qty"
                                    name="qty"
                                    required
                                    inputMode="decimal"
                                />
                                <InputError message={errors.qty} />
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="unit_cost">Cost each</Label>
                                <Input
                                    id="unit_cost"
                                    name="unit_cost"
                                    required
                                    inputMode="decimal"
                                />
                                <InputError message={errors.unit_cost} />
                            </div>
                            <div className="col-span-2">
                                <Button disabled={processing} variant="outline">
                                    Add stock
                                </Button>
                            </div>
                        </>
                    )}
                </Form>
            )}

            <div className="space-y-2">
                <h3 className="text-sm font-medium">Recent stock changes</h3>
                {movements.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                        No stock changes yet.
                    </p>
                ) : (
                    <ul className="divide-y rounded-xl border text-sm">
                        {movements.map((m) => (
                            <li
                                key={m.id}
                                className="flex items-center justify-between gap-4 p-3"
                            >
                                <span>
                                    {kindText[m.kind] ?? m.kind}
                                    <span className="text-muted-foreground">
                                        {' '}
                                        · {m.location}
                                        {m.at && ` · ${dateTime(m.at)}`}
                                    </span>
                                </span>
                                <span
                                    className={`tabular-nums ${m.qty_milli < 0 ? 'text-red-600' : 'text-emerald-700'}`}
                                >
                                    {m.qty_milli > 0 ? '+' : ''}
                                    {qty(m.qty_milli)}
                                    {m.went_negative && ' (below zero)'}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}

ProductForm.layout = {
    breadcrumbs: [{ title: 'Products', href: index() }],
};
