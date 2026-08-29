const BASE = "http://localhost:3000";
import fs from "fs";
const creds = JSON.parse(fs.readFileSync("shop-test-credentials.json","utf8"));
const token = (await (await fetch(`${BASE}/api/auth/login`, { method:"POST", headers:{ "Content-Type":"application/json"}, body: JSON.stringify({ email: creds.admin.email, password: creds.admin.password })}).then(r=>r.json()))).token;
console.log("token", token.slice(0,20));
async function getCount(){
  const r = await fetch(`${BASE}/api/products`, { headers:{ Authorization:`Bearer ${token}` }});
  const j = await r.json();
  return j.length;
}
let cnt = await getCount();
console.log("current products", cnt);
let need = 1000 - cnt;
console.log("need products", need);
for(let i=0;i<need;i++){
  const name = `Product-TOP-${String(i).padStart(3,"0")}-${Math.random().toString(36).substring(2,6)}`;
  const price = 100 + Math.floor(Math.random()*500);
  const cost = Math.floor(price*0.6);
  const stock = 1000;
  const barcode = `BAR-TOP-${Date.now().toString(36)}-${i}-${Math.random().toString(36).substring(2,6)}`;
  const res = await fetch(`${BASE}/api/products`, { method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}`}, body: JSON.stringify({ name, price, cost, stock, barcode })});
  if(!res.ok){ console.error("fail product", await res.text()); } else { if(i%20===0) console.log(`created ${i}/${need}`); }
}
cnt = await getCount();
console.log("after topup products", cnt);

const r2 = await fetch(`${BASE}/api/sales`, { headers:{ Authorization:`Bearer ${token}` }});
const sales = await r2.json();
console.log("sales", sales.length);
let needSales = 500 - sales.length;
console.log("need sales", needSales);
// fetch products for sales
const prodRes = await fetch(`${BASE}/api/products`, { headers:{ Authorization:`Bearer ${token}` }});
const prods = await prodRes.json();
function rInt(a,b){ return Math.floor(Math.random()*(b-a+1))+a; }
function genRec(){ return `RCT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2,6).toUpperCase()}`; }
for(let i=0;i<needSales;i++){
  const nItems = rInt(1,3);
  const items=[];
  let subtotal=0;
  for(let k=0;k<nItems;k++){
    const p = prods[rInt(0, prods.length-1)];
    const qty= rInt(1,2);
    const sub = p.price * qty;
    subtotal+=sub;
    items.push({ productId:p.id, name:p.name, price:p.price, quantity:qty, subtotal:sub });
  }
  const discount=0, tax=0, total=subtotal;
  const pm = ["cash","card","mobile"][rInt(0,2)];
  const rec = genRec();
  const res = await fetch(`${BASE}/api/sales`, { method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}`}, body: JSON.stringify({ items, subtotal, tax, discount, total, paymentMethod: pm, receiptNumber: rec })});
  if(!res.ok){ console.error("sale fail", await res.text()); } else { if(i%20===0) console.log(`sale ${i}/${needSales}`);}
  // slight delay to avoid id collision
  await new Promise(r=>setTimeout(r,10));
}
const r3 = await fetch(`${BASE}/api/sales`, { headers:{ Authorization:`Bearer ${token}` }});
const sales2 = await r3.json();
console.log("final sales", sales2.length);
const stats = await (await fetch(`${BASE}/api/stats`, { headers:{ Authorization:`Bearer ${token}` }})).json();
console.log("stats", stats);
const analytics = await (await fetch(`${BASE}/api/erp/analytics`, { headers:{ Authorization:`Bearer ${token}` }})).json();
console.log("analytics kpi", analytics.kpi);
