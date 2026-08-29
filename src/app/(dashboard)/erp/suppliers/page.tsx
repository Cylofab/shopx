"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Plus, Trash } from "lucide-react";
import toast from "react-hot-toast";

export default function SuppliersPage() {
  const { getToken } = useAuth();
  const [list, setList] = useState<any[]>([]);
  const [form, setForm] = useState({ name:"", email:"", phone:"", address:""});
  const [show, setShow]= useState(false);
  const load = async()=>{ const res= await fetch("/api/erp/suppliers",{ headers:{ Authorization:`Bearer ${getToken()}`}}); if(res.ok) setList(await res.json()); };
  useEffect(()=>{ load(); },[]);
  const create = async()=>{
    if(!form.name) return toast.error("name required");
    const res = await fetch("/api/erp/suppliers",{ method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${getToken()}`}, body:JSON.stringify(form)});
    const d= await res.json(); if(!res.ok) toast.error(d.error||"Failed"); else { toast.success("Created"); setShow(false); setForm({name:"",email:"",phone:"",address:""}); load(); }
  };
  const remove = async(id:string)=>{
    const res= await fetch(`/api/erp/suppliers/${id}`,{ method:"DELETE", headers:{ Authorization:`Bearer ${getToken()}`}});
    if(res.ok){ toast.success("Deactivated"); load(); } else toast.error("Failed");
  };
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center"><h1 className="text-2xl font-bold">Suppliers</h1><button onClick={()=>setShow(!show)} className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg"><Plus className="h-4 w-4"/>New</button></div>
      {show && (
        <div className="bg-white p-4 rounded-xl border space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="Name *" value={form.name} onChange={e=>setForm({...form, name:e.target.value})} className="border rounded px-3 py-2 text-sm"/>
            <input placeholder="Email" value={form.email} onChange={e=>setForm({...form, email:e.target.value})} className="border rounded px-3 py-2 text-sm"/>
            <input placeholder="Phone" value={form.phone} onChange={e=>setForm({...form, phone:e.target.value})} className="border rounded px-3 py-2 text-sm"/>
            <input placeholder="Address" value={form.address} onChange={e=>setForm({...form, address:e.target.value})} className="border rounded px-3 py-2 text-sm"/>
          </div>
          <button onClick={create} className="px-4 py-2 bg-slate-900 text-white rounded text-sm">Save</button>
        </div>
      )}
      <div className="bg-white rounded-xl border overflow-hidden">
        <table className="w-full text-sm"><thead><tr className="bg-slate-50 text-xs text-slate-500"><th className="text-left px-3 py-2">Name</th><th className="text-left px-3 py-2">Contact</th><th className="text-left px-3 py-2">Address</th><th className="text-right px-3 py-2">Actions</th></tr></thead>
        <tbody>{list.map((s:any)=>(<tr key={s.id} className="border-t"><td className="px-3 py-2 font-medium">{s.name}</td><td className="px-3 py-2 text-xs">{s.email} {s.phone && <span className="text-slate-500">{s.phone}</span>}</td><td className="px-3 py-2 text-xs truncate max-w-[200px]">{s.address}</td><td className="px-3 py-2 text-right"><button onClick={()=>remove(s.id)} className="text-red-500 hover:bg-red-50 p-1 rounded"><Trash className="h-4 w-4"/></button></td></tr>))}</tbody></table>
        {list.length===0 && <div className="p-8 text-center text-slate-400">No suppliers</div>}
      </div>
    </div>
  );
}
