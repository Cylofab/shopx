import { Form, Head, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import DeviceController from '@/actions/App/Http/Controllers/Devices/DeviceController';
import Heading from '@/components/heading';
import InputError from '@/components/input-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { index as devicesIndex } from '@/routes/devices';

type Licence = {
    number: string;
    plan: string;
    state: 'active' | 'warning' | 'grace' | 'limited';
    is_trial: boolean;
    ends_at: string;
    limits: { branches: number; tills: number; phones: number };
};

type Device = {
    id: string;
    name: string;
    kind: 'till' | 'phone';
    branch_id: string;
    status: 'active' | 'blocked' | 'removed';
    app_version: string | null;
    last_seen_at: string | null;
};

type Branch = { id: string; name: string };

type Props = { licence: Licence; branches: Branch[]; devices: Device[] };

type Flash = {
    flash: { success: string | null; response_code: string | null };
};

const stateStyle: Record<Licence['state'], string> = {
    active: 'bg-emerald-100 text-emerald-800',
    warning: 'bg-amber-100 text-amber-800',
    grace: 'bg-orange-100 text-orange-800',
    limited: 'bg-red-100 text-red-800',
};

export default function Devices({ licence, branches, devices }: Props) {
    const { flash } = usePage<Flash>().props;
    const [offline, setOffline] = useState(false);
    const branchName = (id: string) =>
        branches.find((b) => b.id === id)?.name ?? '—';
    const tillsInUse = devices.filter(
        (d) => d.kind === 'till' && d.status === 'active',
    ).length;

    return (
        <>
            <Head title="Tills and devices" />
            <div className="flex flex-col gap-8 p-4 md:p-6">
                <section className="flex flex-wrap items-center gap-4 rounded-xl border p-4">
                    <div>
                        <div className="text-sm text-muted-foreground">
                            Licence
                        </div>
                        <div className="font-mono font-medium">
                            {licence.number}
                        </div>
                    </div>
                    <div>
                        <div className="text-sm text-muted-foreground">
                            Plan
                        </div>
                        <div className="capitalize">
                            {licence.plan}
                            {licence.is_trial && ' (trial)'}
                        </div>
                    </div>
                    <div>
                        <div className="text-sm text-muted-foreground">
                            Ends
                        </div>
                        <div>
                            {new Date(licence.ends_at).toLocaleDateString()}
                        </div>
                    </div>
                    <div>
                        <div className="text-sm text-muted-foreground">
                            Tills in use
                        </div>
                        <div>
                            {tillsInUse} of {licence.limits.tills}
                        </div>
                    </div>
                    <span
                        className={`ml-auto rounded-full px-3 py-1 text-sm font-medium capitalize ${stateStyle[licence.state]}`}
                    >
                        {licence.state}
                    </span>
                </section>

                <section className="max-w-xl space-y-4">
                    <Heading
                        variant="small"
                        title="Activate a till"
                        description={
                            offline
                                ? 'Paste the request code the till shows. Type the response code back into the till.'
                                : 'Enter the code shown on the new till, then pick its branch and name.'
                        }
                    />
                    <Form
                        // Remount when the device list changes, so an old error does not linger after a block or activation.
                        key={devices.map((d) => d.id + d.status).join()}
                        {...DeviceController.activate.form()}
                        resetOnSuccess
                        className="space-y-4"
                        options={{ preserveScroll: true }}
                    >
                        {({ processing, errors }) => (
                            <>
                                {offline ? (
                                    <div className="grid gap-2">
                                        <Label htmlFor="request_code">
                                            Request code
                                        </Label>
                                        <textarea
                                            id="request_code"
                                            name="request_code"
                                            required
                                            rows={4}
                                            className="rounded-md border bg-transparent p-2 font-mono text-xs"
                                        />
                                        <InputError
                                            message={errors.request_code}
                                        />
                                    </div>
                                ) : (
                                    <div className="grid gap-2">
                                        <Label htmlFor="code">
                                            Code on the till
                                        </Label>
                                        <Input
                                            id="code"
                                            name="code"
                                            required
                                            placeholder="ABCD-EFGH"
                                            className="font-mono uppercase"
                                            autoComplete="off"
                                        />
                                        <InputError message={errors.code} />
                                    </div>
                                )}
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="grid gap-2">
                                        <Label htmlFor="branch_id">
                                            Branch
                                        </Label>
                                        <select
                                            id="branch_id"
                                            name="branch_id"
                                            required
                                            className="h-9 rounded-md border bg-transparent px-2"
                                        >
                                            {branches.map((b) => (
                                                <option key={b.id} value={b.id}>
                                                    {b.name}
                                                </option>
                                            ))}
                                        </select>
                                        <InputError
                                            message={errors.branch_id}
                                        />
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="name">Till name</Label>
                                        <Input
                                            id="name"
                                            name="name"
                                            required
                                            placeholder="Till 1"
                                        />
                                        <InputError message={errors.name} />
                                    </div>
                                </div>
                                <InputError
                                    message={
                                        (errors as Record<string, string>)
                                            .licence
                                    }
                                />
                                <div className="flex items-center gap-4">
                                    <Button disabled={processing}>
                                        Approve till
                                    </Button>
                                    <button
                                        type="button"
                                        className="text-sm underline"
                                        onClick={() => setOffline(!offline)}
                                    >
                                        {offline
                                            ? 'Till is online'
                                            : 'Till has no internet'}
                                    </button>
                                </div>
                                {flash.success && (
                                    <p className="text-sm text-emerald-700">
                                        {flash.success}
                                    </p>
                                )}
                                {flash.response_code && (
                                    <div className="grid gap-2">
                                        <Label>
                                            Response code: enter this on the
                                            till
                                        </Label>
                                        <textarea
                                            readOnly
                                            rows={5}
                                            value={flash.response_code}
                                            className="rounded-md border bg-muted p-2 font-mono text-xs"
                                        />
                                    </div>
                                )}
                            </>
                        )}
                    </Form>
                </section>

                <section className="space-y-4">
                    <Heading
                        variant="small"
                        title="Devices"
                        description="Tills and manager phones on this licence"
                    />
                    <div className="overflow-x-auto rounded-xl border">
                        <table className="w-full text-sm">
                            <thead className="bg-muted/50 text-left">
                                <tr>
                                    <th className="p-3">Name</th>
                                    <th className="p-3">Type</th>
                                    <th className="p-3">Branch</th>
                                    <th className="p-3">Version</th>
                                    <th className="p-3">Last contact</th>
                                    <th className="p-3">Status</th>
                                    <th className="p-3" />
                                </tr>
                            </thead>
                            <tbody>
                                {devices.length === 0 && (
                                    <tr>
                                        <td
                                            colSpan={7}
                                            className="p-6 text-center text-muted-foreground"
                                        >
                                            No devices yet. Install the till app
                                            and activate it above.
                                        </td>
                                    </tr>
                                )}
                                {devices.map((d) => (
                                    <tr key={d.id} className="border-t">
                                        <td className="p-3 font-medium">
                                            {d.name}
                                        </td>
                                        <td className="p-3 capitalize">
                                            {d.kind}
                                        </td>
                                        <td className="p-3">
                                            {branchName(d.branch_id)}
                                        </td>
                                        <td className="p-3">
                                            {d.app_version ?? '—'}
                                        </td>
                                        <td className="p-3">
                                            {d.last_seen_at
                                                ? new Date(
                                                      d.last_seen_at,
                                                  ).toLocaleString()
                                                : 'Never'}
                                        </td>
                                        <td className="p-3">
                                            <Badge
                                                variant={
                                                    d.status === 'active'
                                                        ? 'default'
                                                        : 'destructive'
                                                }
                                            >
                                                {d.status}
                                            </Badge>
                                        </td>
                                        <td className="p-3 text-right">
                                            {d.status === 'blocked' && (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() =>
                                                        router.post(
                                                            DeviceController.unblock.url(
                                                                d.id,
                                                            ),
                                                            {},
                                                            {
                                                                preserveScroll: true,
                                                            },
                                                        )
                                                    }
                                                >
                                                    Unblock
                                                </Button>
                                            )}
                                            {d.status === 'active' && (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() =>
                                                        router.post(
                                                            DeviceController.block.url(
                                                                d.id,
                                                            ),
                                                            {},
                                                            {
                                                                preserveScroll: true,
                                                            },
                                                        )
                                                    }
                                                >
                                                    Block
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            </div>
        </>
    );
}

Devices.layout = {
    breadcrumbs: [{ title: 'Tills and devices', href: devicesIndex() }],
};
