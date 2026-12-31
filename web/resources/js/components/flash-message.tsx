import { usePage } from '@inertiajs/react';

type Flash = { flash: { success: string | null } };

/** The one-line confirmation a controller sends back with ->with('success'). */
export default function FlashMessage() {
    const { flash } = usePage<Flash>().props;

    if (!flash.success) {
        return null;
    }

    return (
        <p
            role="status"
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
        >
            {flash.success}
        </p>
    );
}
