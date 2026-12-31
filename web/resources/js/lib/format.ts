/** Display only. Amounts are integer minor units; quantities are thousandths. */
export function money(minor: number): string {
    const sign = minor < 0 ? '-' : '';
    const abs = Math.abs(minor);
    const whole = Math.trunc(abs / 100).toLocaleString('en-US');

    return `${sign}${whole}.${String(abs % 100).padStart(2, '0')}`;
}

export function qty(milli: number): string {
    const sign = milli < 0 ? '-' : '';
    const abs = Math.abs(milli);
    const frac = String(abs % 1000)
        .padStart(3, '0')
        .replace(/0+$/, '');

    return `${sign}${Math.trunc(abs / 1000)}${frac ? `.${frac}` : ''}`;
}

export function dateTime(iso: string): string {
    return new Date(iso).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
    });
}

const flagText: Record<string, string> = {
    price_differs: 'Price differs from catalog',
    total_differs: 'Till total did not add up',
    paid_short: 'Paid less than total',
    went_negative: 'Stock went below zero',
};

export function flagLabel(flag: string): string {
    return flagText[flag] ?? flag;
}
