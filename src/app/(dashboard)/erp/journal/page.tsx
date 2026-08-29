"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrency, formatDate } from "@/lib/utils";
import { generatePdfFromElement, printElement } from "@/lib/pdf";
import { Plus, Printer, FileDown, RotateCcw } from "lucide-react";
import toast from "react-hot-toast";

export default function JournalPage() {
  const { getToken } = useAuth();
  const [entries, setEntries] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ reference:"", referenceType:"ADJUSTMENT", description:"", lines: [{ accountCode:"6000", debit:0, credit:0, description:"" }, { accountCode:"1000", debit:0, credit:0, description:"" }]});

  useEffect(()=>{ load(); loadAccounts(); },[]);
  const load = async()=>{ try{ const res= await fetch("/api/erp/journal?limit=50",{ headers:{ Authorization:`Bearer ${getToken()}`}}); if(res.ok){ setEntries(await res.json());}}catch{} finally{setLoading(false);} };
  const loadAccounts = async()=>{ const res= await fetch("/api/erp/accounts",{ headers:{ Authorization:`Bearer ${getToken()}`}}); if(res.ok) setAccounts(await res.json()); };

  const updateLine = (i:number, patch:any)=> setForm(f=>({ ...f, lines: f.lines.map((l,idx)=> idx===i? {...l, ...patch}:l )}));
  const addLine = ()=> setForm(f=>({...f, lines:[...f.lines, { accountCode:"1000", debit:0, credit:0, description:""}]}));
  const removeLine = (i:number)=> setForm(f=>({...f, lines: f.lines.filter((_,idx)=> idx!==i)}));
  const balanced = form.lines.reduce((s,l)=>s+l.debit,0) === form.lines.reduce((s,l)=>s+l.credit,0) && form.lines.length>=2;

  const submit = async()=>{
    if(!balanced){ toast.error("Unbalanced entry"); return; }
    try{
      const res = await fetch("/api/erp/journal",{ method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${getToken()}`}, body:JSON.stringify(form)});
      const data = await res.json();
      if(!res.ok) throw new Error(data.error||"Failed");
      toast.success("Journal created");
      setShowNew(false);
      load();
    }catch(e:any){ toast.error(e.message); }
  };

  const reverse = async(id:string)=>{
    if(!confirm("Reverse this entry?")) return;
    const res = await fetch(`/api/erp/journal/${id}/reverse`,{ method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${getToken()}`}, body:JSON.stringify({})});
    const d = await res.json();
    if(!res.ok) toast.error(d.error||"Failed");
    else { toast.success("Reversed"); load(); }
  };

  if(loading) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600"/></div>;

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div><h1 className="text-2xl font-bold">Journal</h1><p className="text-slate-500 text-sm">Double-entry ledger per shop</p></div>
        <button onClick={()=>setShowNew(!showNew)} className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg"><Plus className="h-4 w-4"/>New Entry</button>
      </div>

      {showNew && (
        <div className="bg-white p-4 rounded-xl border shadow-sm space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <input placeholder="Reference" value={form.reference} onChange={e=>setForm({...form, reference:e.target.value})} className="border rounded px-3 py-2 text-sm"/>
            <select value={form.referenceType} onChange={e=>setForm({...form, referenceType:e.target.value})} className="border rounded px-3 py-2 text-sm">
              <option>SALE</option><option>PURCHASE</option><option>EXPENSE</option><option>PAYMENT</option><option>ADJUSTMENT</option><option>RECONCILIATION</option>
            </select>
            <input placeholder="Description" value={form.description} onChange={e=>setForm({...form, description:e.target.value})} className="border rounded px-3 py-2 text-sm"/>
          </div>
          <div className="space-y-2">
            {form.lines.map((l,i)=>(
              <div key={i} className="grid grid-cols-12 gap-2 items-center">
                <select value={l.accountCode} onChange={e=>updateLine(i,{accountCode:e.target.value})} className="col-span-4 border rounded px-2 py-1.5 text-sm">
                  {accounts.map(a=> <option key={a.code} value={a.code}>{a.code} - {a.name}</option>)}
                </select>
                <input type="number" placeholder="Debit" value={l.debit} onChange={e=>updateLine(i,{debit: parseFloat(e.target.value)||0, credit:0})} className="col-span-2 border rounded px-2 py-1.5 text-sm"/>
                <input type="number" placeholder="Credit" value={l.credit} onChange={e=>updateLine(i,{credit: parseFloat(e.target.value)||0, debit:0})} className="col-span-2 border rounded px-2 py-1.5 text-sm"/>
                <input placeholder="Desc" value={l.description} onChange={e=>updateLine(i,{description:e.target.value})} className="col-span-3 border rounded px-2 py-1.5 text-sm"/>
                <button onClick={()=>removeLine(i)} className="text-red-500 text-sm">×</button>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button onClick={addLine} className="text-sm text-emerald-600">+ Add line</button>
            <span className={`text-sm ml-auto ${balanced? "text-emerald-600":"text-red-500"}`}>Debits {form.lines.reduce((s,l)=>s+l.debit,0)} = Credits {form.lines.reduce((s,l)=>s+l.credit,0)} {balanced?"✓":"✗"}</span>
            <button onClick={submit} disabled={!balanced} className="px-4 py-1.5 bg-slate-900 text-white rounded disabled:opacity-40">Post</button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl border overflow-hidden">
        <table className="w-full text-sm">
          <thead><tr className="bg-slate-50 text-slate-500 text-xs"><th className="text-left px-3 py-2">Date</th><th className="text-left px-3 py-2">Ref</th><th className="text-left px-3 py-2">Type</th><th className="text-left px-3 py-2">Desc</th><th className="text-right px-3 py-2">Entries</th><th className="text-right px-3 py-2">Actions</th></tr></thead>
          <tbody>
            {entries.map((e:any)=>(
              <tr key={e.id} className="border-t hover:bg-slate-50">
                <td className="px-3 py-2 text-xs">{formatDate(e.entryDate)}</td>
                <td className="px-3 py-2 font-mono text-xs">{e.reference || e.id.slice(0,8)}</td>
                <td className="px-3 py-2"><span className="px-2 py-1 bg-slate-100 rounded text-xs">{e.referenceType}</span></td>
                <td className="px-3 py-2 text-xs truncate max-w-[200px]">{e.description}</td>
                <td className="px-3 py-2 text-right text-xs">{e.lines?.length||0} lines {e.reversed? <span className="text-red-500">(reversed)</span>:null}</td>
                <td className="px-3 py-2 text-right"><button disabled={e.reversed} onClick={()=>reverse(e.id)} className="inline-flex items-center gap-1 px-2 py-1 text-xs border rounded hover:bg-slate-100 disabled:opacity-40"><RotateCcw className="h-3 w-3"/>Reverse</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {entries.length===0 && <div className="p-8 text-center text-slate-400">No journal entries yet. POS sales will auto-post when COA exists.</div>}
      </div>
    </div>
  );
}
