"use client";
import { formatCurrency } from "@/lib/utils";

interface Line { pluCode: string; quantity: number; unitCost: number; lineTotal: number; name?: string }

interface Props {
  poId: string;
  supplierName: string;
  supplierPhone?: string;
  supplierAddress?: string;
  shopName?: string;
  date?: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  status: string;
  lines: Line[];
  createdBy?: string;
}

export default function PurchaseBill({ poId, supplierName, supplierPhone, supplierAddress, shopName="ShopX", date, subtotal, tax, discount, total, status, lines }: Props) {
  return (
    <div className="bg-white p-6 max-w-3xl mx-auto text-sm">
      <div className="flex justify-between border-b pb-4 mb-4">
        <div>
          <h1 className="text-xl font-bold">{shopName} — Purchase Bill</h1>
          <p className="text-xs text-slate-500">PO: <span className="font-mono">{poId}</span></p>
          <p className="text-xs text-slate-500">{date ? new Date(date).toLocaleString() : ""} • Status: <span className="px-2 py-0.5 rounded bg-slate-100 text-xs">{status}</span></p>
        </div>
        <div className="text-right text-xs">
          <p className="font-semibold">Supplier</p>
          <p>{supplierName}</p>
          {supplierPhone && <p className="text-slate-500">{supplierPhone}</p>}
          {supplierAddress && <p className="text-slate-500">{supplierAddress}</p>}
        </div>
      </div>
      <table className="w-full text-xs">
        <thead><tr className="bg-slate-900 text-white"><th className="text-left px-3 py-2">#</th><th className="text-left px-3 py-2">Product</th><th className="text-right px-3 py-2">Qty</th><th className="text-right px-3 py-2">Unit Cost</th><th className="text-right px-3 py-2">Line Total</th></tr></thead>
        <tbody>{lines.map((l,i)=>(<tr key={i} className={i%2?"bg-slate-50":""}><td className="px-3 py-1.5">{i+1}</td><td className="px-3 py-1.5">{l.name || l.pluCode}</td><td className="px-3 py-1.5 text-right">{l.quantity}</td><td className="px-3 py-1.5 text-right">{formatCurrency(l.unitCost)}</td><td className="px-3 py-1.5 text-right font-medium">{formatCurrency(l.lineTotal)}</td></tr>))}</tbody>
      </table>
      <div className="flex justify-end mt-4">
        <div className="w-64 space-y-1 text-xs">
          <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
          {discount>0 && <div className="flex justify-between text-red-600"><span>Discount</span><span>-{formatCurrency(discount)}</span></div>}
          <div className="flex justify-between"><span>Tax</span><span>{formatCurrency(tax)}</span></div>
          <div className="flex justify-between font-bold text-base border-t pt-1"><span>Total</span><span>{formatCurrency(total)}</span></div>
        </div>
      </div>
    </div>
  );
}
