import { Link } from '@inertiajs/react';

export type Paginated<T> = {
    data: T[];
    current_page: number;
    last_page: number;
    total: number;
    prev_page_url: string | null;
    next_page_url: string | null;
};

export default function Pager<T>({ page }: { page: Paginated<T> }) {
    if (page.last_page <= 1) {
        return null;
    }

    return (
        <nav className="flex items-center justify-between text-sm text-muted-foreground">
            <span>
                Page {page.current_page} of {page.last_page} · {page.total}{' '}
                total
            </span>
            <span className="flex gap-3">
                {page.prev_page_url && (
                    <Link
                        href={page.prev_page_url}
                        preserveScroll
                        className="underline"
                    >
                        Previous
                    </Link>
                )}
                {page.next_page_url && (
                    <Link
                        href={page.next_page_url}
                        preserveScroll
                        className="underline"
                    >
                        Next
                    </Link>
                )}
            </span>
        </nav>
    );
}
