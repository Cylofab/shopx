"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrency } from "@/lib/utils";
import { Plus, Check, Printer } from "lucide-react";
import toast from "react-hot-toast";

export default function PurchaseOrdersPage() {
  const { getToken } = useAuth();
  const [pos, setPos] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [show, setShow]= useState(false);
  const [form, setForm]= useState({ supplierId:"", notes:"", lines:[{ pluCode:"", quantity:1, unitCost:0 }]});

  const load = async()=>{
    const [pr, sr, prodRes]= await Promise.all([
      fetch("/api/erp/purchase-orders",{ headers:{ Authorization:`Bearer ${getToken()}`}}),
      fetch("/api/erp/suppliers",{ headers:{ Authorization:`Bearer ${getToken()}`}}),
      fetch("/api/products",{ headers:{ Authorization:`Bearer ${getToken()}`}})
    ]);
    if(pr.ok) setPos(await pr.json());
    if(sr.ok) setSuppliers(await sr.json());
    if(prodRes.ok) setProducts(await prodRes.json());
  };
  useEffect(()=>{ load(); },[]);

  const addLine = ()=> setForm(f=>({...f, lines:[...f.lines, {pluCode:"", quantity:1, unitCost:0}]}));
  const updateLine = (i:number, patch:any)=> setForm(f=>({...f, lines:f.lines.map((l,idx)=> idx===i? {...l,...patch}:l)}));
  const total = form.lines.reduce((s,l)=> s+ l.quantity*l.unitCost,0);

  const create = async()=>{
    if(!form.supplierId) return toast.error("supplier required");
    if(form.lines.some(l=>!l.pluCode || l.quantity<=0)) return toast.error("fix lines");
    const res= await fetch("/api/erp/purchase-orders",{ method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${getToken()}`}, body:JSON.stringify(form)});
    const d= await res.json(); if(!res.ok) toast.error(d.error||"Failed"); else { toast.success("PO created"); setShow(false); setForm({supplierId:"", notes:"", lines:[{pluCode:"", quantity:1, unitCost:0}]}); load(); }
  };
  const receive = async(id:string)=>{
    if(!confirm("Receive goods? Stock will increase and ledger posted.")) return;
    const res= await fetch(`/api/erp/purchase-orders/${id}/receive`,{ method:"POST", headers:{ Authorization:`Bearer ${getToken()}`}});
    const d= await res.json(); if(!res.ok) toast.error(d.error||"Failed"); else { toast.success("Received"); load(); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center"><h1 className="text-2xl font-bold">Purchase Orders</h1><button onClick={()=>setShow(!show)} className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg"><Plus className="h-4 w-4"/>New PO</button></div>
      {show && (
        <div className="bg-white p-4 rounded-xl border space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <select value={form.supplierId} onChange={e=>setForm({...form, supplierId:e.target.value})} className="border rounded px-3 py-2 text-sm">
              <option value="">Select supplier</option>
              {suppliers.map(s=> <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input placeholder="Notes" value={form.notes} onChange={e=>setForm({...form, notes:e.target.value})} className="border rounded px-3 py-2 text-sm"/>
          </div>
          <div className="space-y-2">
            {form.lines.map((l,i)=>(
              <div key={i} className="grid grid-cols-12 gap-2">
                <select value={l.pluCode} onChange={e=>updateLine(i,{pluCode:e.target.value})} className="col-span-6 border rounded px-2 py-1.5 text-sm">
                  <option value="">Product</option>{products.map(p=> <option key={p.id} value={p.id}>{p.name} ({p.barcode})</option>)}
                </select>
                <input type="number" value={l.quantity} onChange={e=>updateLine(i,{quantity:parseInt(e.target.value)||0})} className="col-span-2 border rounded px-2 py-1.5 text-sm" placeholder="Qty"/>
                <input type="number" value={l.unitCost} onChange={e=>updateLine(i,{unitCost:parseFloat(e.target.value)||0})} className="col-span-2 border rounded px-2 py-1.5 text-sm" placeholder="Unit cost"/>
                <span className="col-span-2 text-sm py-1.5 text-right">{formatCurrency(l.quantity*l.unitCost)}</span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-3"><button onClick={addLine} className="text-sm text-emerald-600">+ Add line</button><span className="ml-auto font-semibold">Total {formatCurrency(total)}</span><button onClick={create} className="px-4 py-2 bg-slate-900 text-white rounded text-sm">Create PO</button></div>
        </div>
      )}
      <div className="bg-white rounded-xl border overflow-hidden">
        <table className="w-full text-sm"><thead><tr className="bg-slate-50 text-xs text-slate-500"><th className="text-left px-3 py-2">ID</th><th className="text-left px-3 py-2">Supplier</th><th className="text-left px-3 py-2">Status</th><th className="text-right px-3 py-2">Total</th><th className="text-left px-3 py-2">Lines</th><th className="text-right px-3 py-2">Action</th></tr></thead>
        <tbody>{pos.map((po:any)=>(<tr key={po.id} className="border-t"><td className="px-3 py-2 font-mono text-xs">{po.id.slice(0,8)}</td><td className="px-3 py-2">{suppliers.find(s=>s.id===po.supplierId)?.name||po.supplierId.slice(0,8)}</td><td className="px-3 py-2"><span className={`px-2 py-1 rounded text-xs ${po.status==="RECEIVED"?"bg-emerald-100 text-emerald-700":"bg-amber-100 text-amber-700"}`}>{po.status}</span></td><td className="px-3 py-2 text-right">{formatCurrency(po.total)}</td><td className="px-3 py-2 text-xs">{po.lines?.length} items</td><td className="px-3 py-2 text-right">{po.status!=="RECEIVED" && <button onClick={()=>receive(po.id)} className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 text-white rounded text-xs"><Check className="h-3 w-3"/>Receive</button>}</td></tr>))}</tbody></table>
        {pos.length===0 && <div className="p-8 text-center text-slate-400">No purchase orders</div>}
      </div>
    </div>
  );
}
