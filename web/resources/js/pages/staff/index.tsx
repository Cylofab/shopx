import { Form, Head, router, usePage } from '@inertiajs/react';
import StaffController from '@/actions/App/Http/Controllers/Staff/StaffController';
import FlashMessage from '@/components/flash-message';
import Heading from '@/components/heading';
import InputError from '@/components/input-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { index } from '@/routes/staff';

type Member = {
    id: number;
    name: string;
    email: string;
    role_id: string | null;
    two_factor: boolean;
    is_me: boolean;
};

type Props = { staff: Member[]; roles: { id: string; name: string }[] };

const selectClass = 'h-9 rounded-md border bg-transparent px-2 text-sm';

export default function Staff({ staff, roles }: Props) {
    const { errors } = usePage<{ errors: Record<string, string> }>().props;

    return (
        <>
            <Head title="Staff" />
            <div className="flex flex-col gap-8 p-4 md:p-6">
                <Heading
                    variant="small"
                    title="Staff"
                    description="Who can sign in to the web admin, and what their role lets them do."
                />
                <FlashMessage />
                <InputError message={errors.staff} />

                <div className="overflow-x-auto rounded-xl border">
                    <table className="w-full text-sm">
                        <thead className="bg-muted/50 text-left">
                            <tr>
                                <th className="p-3">Name</th>
                                <th className="p-3">Email</th>
                                <th className="p-3">Role</th>
                                <th className="p-3" />
                            </tr>
                        </thead>
                        <tbody>
                            {staff.map((m) => (
                                <tr key={m.id} className="border-t">
                                    <td className="p-3 font-medium">
                                        {m.name}{' '}
                                        {m.is_me && (
                                            <Badge variant="secondary">
                                                You
                                            </Badge>
                                        )}
                                    </td>
                                    <td className="p-3">
                                        {m.email}
                                        {m.two_factor && (
                                            <span className="ml-2 text-xs text-emerald-700">
                                                2-step on
                                            </span>
                                        )}
                                    </td>
                                    <td className="p-3">
                                        <select
                                            aria-label={`Role for ${m.name}`}
                                            className={selectClass}
                                            value={m.role_id ?? ''}
                                            onChange={(e) =>
                                                router.put(
                                                    StaffController.update.url(
                                                        m.id,
                                                    ),
                                                    { role_id: e.target.value },
                                                    { preserveScroll: true },
                                                )
                                            }
                                        >
                                            {m.role_id === null && (
                                                <option value="">
                                                    No role
                                                </option>
                                            )}
                                            {roles.map((r) => (
                                                <option key={r.id} value={r.id}>
                                                    {r.name}
                                                </option>
                                            ))}
                                        </select>
                                    </td>
                                    <td className="p-3 text-right">
                                        {!m.is_me && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => {
                                                    if (
                                                        confirm(
                                                            `Remove ${m.name}? They will no longer be able to sign in.`,
                                                        )
                                                    ) {
                                                        router.delete(
                                                            StaffController.destroy.url(
                                                                m.id,
                                                            ),
                                                            {
                                                                preserveScroll: true,
                                                            },
                                                        );
                                                    }
                                                }}
                                            >
                                                Remove
                                            </Button>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                <section className="max-w-xl space-y-4">
                    <Heading
                        variant="small"
                        title="Add a person"
                        description="They get an email with a link to set their own password."
                    />
                    <Form
                        {...StaffController.store.form()}
                        resetOnSuccess
                        options={{ preserveScroll: true }}
                        className="space-y-4"
                    >
                        {({ processing, errors: formErrors }) => (
                            <>
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="grid gap-2">
                                        <Label htmlFor="name">Name</Label>
                                        <Input id="name" name="name" required />
                                        <InputError message={formErrors.name} />
                                    </div>
                                    <div className="grid gap-2">
                                        <Label htmlFor="email">Email</Label>
                                        <Input
                                            id="email"
                                            name="email"
                                            type="email"
                                            required
                                        />
                                        <InputError
                                            message={formErrors.email}
                                        />
                                    </div>
                                </div>
                                <div className="grid gap-2">
                                    <Label htmlFor="role_id">Role</Label>
                                    <select
                                        id="role_id"
                                        name="role_id"
                                        className={selectClass}
                                        defaultValue={
                                            roles.find(
                                                (r) => r.name === 'Manager',
                                            )?.id
                                        }
                                    >
                                        {roles.map((r) => (
                                            <option key={r.id} value={r.id}>
                                                {r.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <Button disabled={processing}>
                                    Add person
                                </Button>
                            </>
                        )}
                    </Form>
                </section>
            </div>
        </>
    );
}

Staff.layout = {
    breadcrumbs: [{ title: 'Staff', href: index() }],
};
