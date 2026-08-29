"use client";
import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrency } from "@/lib/utils";
import { FileDown, Printer } from "lucide-react";
import toast from "react-hot-toast";

type Tab = "trial" | "pl" | "bs" | "ledger";

export default function ReportsPage() {
  const { getToken } = useAuth();
  const [tab, setTab] = useState<Tab>("trial");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [accountCode, setAccountCode] = useState("1000");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const fetchReport = async () => {
    setLoading(true);
    try {
      let url = "";
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      if (tab === "ledger") {
        params.set("accountCode", accountCode);
        if (from) params.set("from", from);
        if (to) params.set("to", to);
        url = `/api/erp/reports/ledger?${params}`;
      } else if (tab === "trial") url = `/api/erp/reports/trial-balance?${params}`;
      else if (tab === "pl") url = `/api/erp/reports/pl?${params}`;
      else if (tab === "bs") {
        const p2 = new URLSearchParams();
        if (to) p2.set("asOf", to);
        url = `/api/erp/reports/balance-sheet?${p2}`;
      }
      const res = await fetch(url, { headers: { Authorization: `Bearer ${getToken()}` } });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Failed");
      setData(j);
      toast.success("Report loaded");
    } catch (e: any) { toast.error(e.message); } finally { setLoading(false); }
  };

  const downloadCsv = () => {
    if (!data) return;
    let csv = "";
    if (tab === "trial") {
      csv = "Code,Name,Type,Debit,Credit,Balance\n" + data.rows.map((r:any)=> `${r.code},${r.name},${r.type},${r.debit},${r.credit},${r.balance}`).join("\n");
    } else if (tab === "pl") {
      csv = `Revenue,${data.revenue}\nCOGS,${data.cogs}\nGross,${data.grossProfit}\nExpense,${data.expense}\nNet,${data.netIncome}\n`;
    } else if (tab==="bs") {
      csv = `Assets,${data.assets}\nLiabilities,${data.liabilities}\nEquity,${data.equity}\nNet,${data.netIncome}\n`;
    } else if (tab==="ledger") {
      csv = "Date,Ref,Debit,Credit,Balance,Desc\n" + data.map((r:any)=> `${r.entry?.entryDate},${r.entry?.reference},${r.debit},${r.credit},${r.runningBalance},${r.description}`).join("\n");
    }
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `${tab}-${Date.now()}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4" id="report-root">
      <div>
        <h1 className="text-2xl font-bold">Reports</h1>
        <p className="text-slate-500 text-sm">Double-entry: Trial Balance, P&L, Balance Sheet, General Ledger</p>
      </div>
      <div className="flex gap-2">
        {(["trial","pl","bs","ledger"] as Tab[]).map(t=> (
          <button key={t} onClick={()=>{setTab(t); setData(null);}} className={`px-4 py-2 rounded-lg text-sm font-medium ${tab===t? "bg-emerald-600 text-white":"bg-slate-100"}`}>{t==="trial"?"Trial Balance": t==="pl"?"P&L": t==="bs"?"Balance Sheet":"Ledger"}</button>
        ))}
      </div>
      <div className="bg-white p-4 rounded-xl border flex flex-wrap gap-3 items-end">
        <div><label className="text-xs text-slate-500">From</label><input type="date" value={from} onChange={e=>setFrom(e.target.value)} className="block border rounded px-3 py-1.5 text-sm"/></div>
        <div><label className="text-xs text-slate-500">To / AsOf</label><input type="date" value={to} onChange={e=>setTo(e.target.value)} className="block border rounded px-3 py-1.5 text-sm"/></div>
        {tab==="ledger" && <div><label className="text-xs text-slate-500">Account</label><input value={accountCode} onChange={e=>setAccountCode(e.target.value)} className="block border rounded px-3 py-1.5 text-sm w-32" placeholder="1000"/></div>}
        <button onClick={fetchReport} disabled={loading} className="px-4 py-2 bg-slate-900 text-white rounded text-sm">{loading?"Loading...":"Generate"}</button>
        <button onClick={downloadCsv} disabled={!data} className="ml-auto flex items-center gap-1 px-3 py-2 bg-emerald-600 text-white rounded text-sm disabled:opacity-40"><FileDown className="h-4 w-4"/>CSV</button>
        <button onClick={()=>window.print()} className="flex items-center gap-1 px-3 py-2 border rounded text-sm"><Printer className="h-4 w-4"/>Print</button>
      </div>

      {data && tab==="trial" && (
        <div className="bg-white rounded-xl border overflow-hidden">
          <div className="p-3 bg-slate-50 flex justify-between text-sm"><span>Balanced: {data.balanced?"✓":"✗"}</span><span>Debits {formatCurrency(data.totals.debit)} / Credits {formatCurrency(data.totals.credit)}</span></div>
          <table className="w-full text-sm">
            <thead><tr className="bg-slate-100 text-xs text-slate-500"><th className="text-left px-3 py-2">Code</th><th className="text-left px-3 py-2">Account</th><th className="text-left px-3 py-2">Type</th><th className="text-right px-3 py-2">Debit</th><th className="text-right px-3 py-2">Credit</th><th className="text-right px-3 py-2">Balance</th></tr></thead>
            <tbody>{data.rows.map((r:any)=>(<tr key={r.code} className="border-t"><td className="px-3 py-1 font-mono">{r.code}</td><td className="px-3 py-1">{r.name}</td><td className="px-3 py-1 text-xs">{r.type}</td><td className="px-3 py-1 text-right">{formatCurrency(r.debit)}</td><td className="px-3 py-1 text-right">{formatCurrency(r.credit)}</td><td className="px-3 py-1 text-right font-semibold">{formatCurrency(r.balance)}</td></tr>))}</tbody>
          </table>
        </div>
      )}
      {data && tab==="pl" && (
        <div className="bg-white p-6 rounded-xl border space-y-2">
          <h2 className="font-semibold">Profit & Loss</h2>
          <div className="flex justify-between"><span>Revenue</span><span>{formatCurrency(data.revenue)}</span></div>
          <div className="flex justify-between"><span>COGS</span><span>{formatCurrency(data.cogs)}</span></div>
          <div className="flex justify-between font-semibold border-t pt-2"><span>Gross Profit</span><span>{formatCurrency(data.grossProfit)}</span></div>
          <div className="flex justify-between"><span>Expenses</span><span>{formatCurrency(data.expense)}</span></div>
          <div className="flex justify-between font-bold text-lg border-t pt-2"><span>Net Income</span><span className={data.netIncome>=0? "text-emerald-600":"text-red-600"}>{formatCurrency(data.netIncome)}</span></div>
        </div>
      )}
      {data && tab==="bs" && (
        <div className="bg-white p-6 rounded-xl border space-y-2">
          <h2 className="font-semibold">Balance Sheet</h2>
          <div className="flex justify-between"><span>Assets</span><span>{formatCurrency(data.assets)}</span></div>
          <div className="flex justify-between"><span>Liabilities</span><span>{formatCurrency(data.liabilities)}</span></div>
          <div className="flex justify-between"><span>Equity</span><span>{formatCurrency(data.equity)}</span></div>
          <div className="flex justify-between text-xs text-slate-500 pt-2 border-t"><span>Net Income</span><span>{formatCurrency(data.netIncome)}</span></div>
          <div className="text-sm pt-2">{data.balanced? <span className="text-emerald-600">✓ Balanced: Assets = Liab + Equity</span> : <span className="text-red-600">✗ Not balanced</span>}</div>
        </div>
      )}
      {data && tab==="ledger" && (
        <div className="bg-white rounded-xl border overflow-hidden">
          <table className="w-full text-sm">
            <thead><tr className="bg-slate-100 text-xs text-slate-500"><th className="text-left px-3 py-2">Date</th><th className="text-left px-3 py-2">Ref</th><th className="text-right px-3 py-2">Debit</th><th className="text-right px-3 py-2">Credit</th><th className="text-right px-3 py-2">Balance</th><th className="text-left px-3 py-2">Desc</th></tr></thead>
            <tbody>{data.map((r:any)=>(<tr key={r.id} className="border-t"><td className="px-3 py-1 text-xs">{r.entry?.entryDate?.slice(0,10)}</td><td className="px-3 py-1 font-mono text-xs">{r.entry?.reference?.slice(0,8)}</td><td className="px-3 py-1 text-right">{formatCurrency(r.debit)}</td><td className="px-3 py-1 text-right">{formatCurrency(r.credit)}</td><td className="px-3 py-1 text-right font-mono">{formatCurrency(r.runningBalance)}</td><td className="px-3 py-1 text-xs">{r.description}</td></tr>))}</tbody>
          </table>
          {data.length===0 && <div className="p-6 text-center text-slate-400">No ledger entries</div>}
        </div>
      )}
    </div>
  );
}
