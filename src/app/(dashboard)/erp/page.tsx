"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrency } from "@/lib/utils";
import { DollarSign, ShoppingBag, Users, Package, TrendingUp, AlertTriangle } from "lucide-react";
import KpiCard from "@/components/KpiCard";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from "recharts";

const COLORS = ["#059669","#3b82f6","#8b5cf6","#f59e0b","#ef4444"];

export default function ErpOverviewPage() {
  const { getToken } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  useEffect(()=>{ load(); },[]);
  const load = async()=>{
    try{
      const res = await fetch("/api/erp/analytics", { headers:{ Authorization:`Bearer ${getToken()}` }});
      if(!res.ok) throw new Error("failed");
      const j = await res.json();
      setData(j);
    }catch(e){ console.error(e);}finally{setLoading(false);}
  };
  if(loading) return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600"/></div>;
  if(!data) return <div className="text-slate-500">No data</div>;
  const kpi = data.kpi;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">ERP Overview</h1>
        <p className="text-slate-500">Business Analytics + Finance snapshot</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <KpiCard title="Revenue" value={formatCurrency(kpi.totalRevenue)} icon={DollarSign} color="emerald"/>
        <KpiCard title="Orders" value={String(kpi.totalOrders)} icon={ShoppingBag} color="blue"/>
        <KpiCard title="Today Sales" value={formatCurrency(kpi.todaySales)} icon={TrendingUp} color="amber"/>
        <KpiCard title="Products" value={String(kpi.totalProducts)} icon={Package} color="purple"/>
        <KpiCard title="Customers" value={String(kpi.totalCustomers)} icon={Users} color="blue"/>
        <KpiCard title="Net Income" value={formatCurrency(kpi.netIncome||0)} icon={DollarSign} color="emerald"/>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm border p-6">
          <h2 className="font-semibold mb-4">Revenue Trend (14d)</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={data.salesTrend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0"/>
              <XAxis dataKey="date" tick={{fontSize:10}}/>
              <YAxis tick={{fontSize:10}}/>
              <Tooltip/>
              <Bar dataKey="amount" fill="#059669" radius={[4,4,0,0]}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="bg-white rounded-xl shadow-sm border p-6">
          <h2 className="font-semibold mb-4">Payment Mix</h2>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={data.paymentMix} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={90} label>
                {data.paymentMix.map((_:any,i:number)=><Cell key={i} fill={COLORS[i%COLORS.length]}/>)}
              </Pie>
              <Tooltip/><Legend/>
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl shadow-sm border p-6">
          <h2 className="font-semibold mb-4">Top Products</h2>
          {data.topProducts.length? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={data.topProducts} layout="vertical">
                <CartesianGrid strokeDasharray="3 3"/>
                <XAxis type="number"/>
                <YAxis dataKey="name" type="category" width={100} tick={{fontSize:11}}/>
                <Tooltip/>
                <Bar dataKey="value" fill="#8b5cf6"/>
              </BarChart>
            </ResponsiveContainer>
          ): <p className="text-slate-400">No product data</p>}
        </div>
        <div className="bg-white rounded-xl shadow-sm border p-6">
          <h2 className="font-semibold mb-4 flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-500"/> Low Stock</h2>
          {data.lowStock.length? (
            <table className="w-full text-sm">
              <thead><tr className="text-slate-500 text-xs"><th className="text-left py-1">Product</th><th className="text-right">Stock</th></tr></thead>
              <tbody>{data.lowStock.map((r:any)=>(<tr key={r.code} className="border-t"><td className="py-1">{r.name}</td><td className="text-right font-mono">{r.stock}</td></tr>))}</tbody>
            </table>
          ): <p className="text-slate-400">All stocks healthy</p>}
          <div className="mt-4 p-3 bg-emerald-50 rounded text-sm">
            <div className="flex justify-between"><span>Gross Profit</span><span className="font-semibold">{formatCurrency(kpi.grossProfit||0)}</span></div>
            <div className="flex justify-between"><span>Net Income</span><span className="font-bold">{formatCurrency(kpi.netIncome||0)}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
