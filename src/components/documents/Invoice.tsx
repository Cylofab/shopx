"use client";
import { CartItem } from "@/lib/types";
import { formatCurrency } from "@/lib/utils";

interface Props {
  shopName?: string;
  shopAddress?: string;
  shopPhone?: string;
  receiptNumber: string;
  date?: string;
  customerName?: string;
  customerPhone?: string;
  items: CartItem[];
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  paymentMethod: string;
  cashierName?: string;
  notes?: string;
}

export default function Invoice({
  shopName = "ShopX",
  shopAddress = "123 Main Street, City",
  shopPhone = "Tel: +1 234 567 890",
  receiptNumber,
  date,
  customerName,
  customerPhone,
  items,
  subtotal,
  tax,
  discount,
  total,
  paymentMethod,
  cashierName,
  notes,
}: Props) {
  return (
    <div className="bg-white p-6 max-w-3xl mx-auto text-sm text-slate-800">
      {/* Header */}
      <div className="flex justify-between border-b-2 border-slate-800 pb-4 mb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{shopName}</h1>
          <p className="text-xs text-slate-500">{shopAddress}</p>
          <p className="text-xs text-slate-500">{shopPhone}</p>
        </div>
        <div className="text-right">
          <h2 className="text-lg font-bold text-emerald-700">TAX INVOICE</h2>
          <p className="font-mono text-xs">No: {receiptNumber}</p>
          <p className="text-xs text-slate-500">{date ? new Date(date).toLocaleString() : new Date().toLocaleString()}</p>
        </div>
      </div>

      {/* Bill to */}
      <div className="grid grid-cols-2 gap-4 mb-4 text-xs">
        <div className="border rounded p-3">
          <p className="font-semibold text-slate-500 text-[10px] tracking-widest">BILL TO</p>
          <p className="font-semibold">{customerName || "Walk-in Customer"}</p>
          {customerPhone && <p className="text-slate-500">{customerPhone}</p>}
        </div>
        <div className="border rounded p-3 text-right">
          <p className="font-semibold text-slate-500 text-[10px] tracking-widest">DETAILS</p>
          <p>Payment: <span className="capitalize font-medium">{paymentMethod}</span></p>
          {cashierName && <p>Cashier: {cashierName}</p>}
        </div>
      </div>

      {/* Items */}
      <table className="w-full text-xs mb-4">
        <thead>
          <tr className="bg-slate-900 text-white">
            <th className="text-left px-3 py-2">#</th>
            <th className="text-left px-3 py-2">Item</th>
            <th className="text-right px-3 py-2">Qty</th>
            <th className="text-right px-3 py-2">Price</th>
            <th className="text-right px-3 py-2">Total</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, i) => (
            <tr key={i} className={i % 2 ? "bg-slate-50" : ""}>
              <td className="px-3 py-1.5">{i + 1}</td>
              <td className="px-3 py-1.5 font-medium">{it.name}</td>
              <td className="px-3 py-1.5 text-right">{it.quantity}</td>
              <td className="px-3 py-1.5 text-right">{formatCurrency(it.price)}</td>
              <td className="px-3 py-1.5 text-right font-semibold">{formatCurrency(it.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <div className="flex justify-end mb-4">
        <div className="w-64 space-y-1 text-xs">
          <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
          {discount > 0 && <div className="flex justify-between text-red-600"><span>Discount</span><span>-{formatCurrency(discount)}</span></div>}
          <div className="flex justify-between"><span className="text-slate-500">Tax</span><span>{formatCurrency(tax)}</span></div>
          <div className="flex justify-between font-bold text-base border-t pt-1"><span>Total</span><span>{formatCurrency(total)}</span></div>
          <div className="flex justify-between text-slate-500"><span>Payment</span><span className="capitalize">{paymentMethod}</span></div>
        </div>
      </div>

      {notes && <div className="text-xs text-slate-500 border-t pt-3"><span className="font-semibold">Notes:</span> {notes}</div>}

      <div className="text-center text-[10px] text-slate-400 mt-8 border-t pt-3">
        <p>This is a computer generated invoice. No signature required.</p>
        <p>Thank you for your business!</p>
      </div>
    </div>
  );
}
