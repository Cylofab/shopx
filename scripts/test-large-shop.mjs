const BASE = process.env.BASE_URL || "http://localhost:3000";
const SUPER_EMAIL = "chathurapadmal3@gmail.com";
const SUPER_PASS = "chathura@1234";

async function login(email, password) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Login failed ${email}: ${JSON.stringify(data)}`);
  if (data.require2fa) throw new Error("2FA required");
  return data; // { token, user }
}

async function createShop(token) {
  const name = `Test Shop ${Date.now().toString(36)}`;
  const res = await fetch(`${BASE}/api/shops`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name, email: `shop-${Date.now()}@shopx.local`, phone: "0123456789", address: "123 Test Street" }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Create shop failed: ${JSON.stringify(data)}`);
  console.log(`✅ Shop created: ${name} id=${data.id}`);
  return { id: data.id, name };
}

async function createShopAdmin(superToken, shopId) {
  const email = `testshop_${Date.now().toString(36)}@shopx.local`;
  const password = "Test@1234";
  const name = "Test Shop Admin";
  const res = await fetch(`${BASE}/api/staff`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${superToken}` },
    body: JSON.stringify({ email, password, name, role: "shop_admin", shopId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Create staff failed: ${JSON.stringify(data)}`);
  console.log(`✅ Shop admin created: ${email} / ${password} id=${data.id} shop=${shopId}`);
  return { email, password, id: data.id, shopId };
}

function randomInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function randomPrice() { return randomInt(50, 5000); }
function generateReceiptNumber() {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).substring(2,6).toUpperCase();
  return `RCT-${ts}-${rnd}`;
}

async function createProducts(token, count = 1000) {
  console.log(`🚀 Creating ${count} products...`);
  const products = [];
  const concurrency = 10;
  let created = 0;
  let failed = 0;

  // create categories dept first? We'll just create without category for simplicity, but ensure stock high
  const queue = Array.from({ length: count }, (_, i) => i);
  async function worker() {
    while (queue.length) {
      const i = queue.shift();
      const idx = i;
      const name = `Product-${String(idx+1).padStart(4,"0")}-${Math.random().toString(36).substring(2,6)}`;
      const price = randomPrice();
      const cost = Math.round(price * (0.5 + Math.random()*0.3));
      const stock = randomInt(500, 2000);
      const barcode = `BAR${Date.now().toString(36)}${idx}${randomInt(1000,9999)}`;
      try {
        const res = await fetch(`${BASE}/api/products`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ name, price, cost, stock, barcode }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(JSON.stringify(data));
        products.push({ id: data.id, name, price, cost, stock, barcode });
        created++;
        if (created % 100 === 0) console.log(`  ... ${created}/${count} created`);
      } catch (e) {
        failed++;
        console.error(`  failed product ${idx}:`, e.message);
        // push dummy to keep count?
      }
    }
  }
  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);
  console.log(`✅ Products done: ${created} success, ${failed} failed`);
  // verify via GET
  const res = await fetch(`${BASE}/api/products`, { headers: { Authorization: `Bearer ${token}` } });
  const list = res.ok ? await res.json() : [];
  console.log(`📦 Verify products count via API: ${list.length}`);
  return products.length ? products : list.slice(0, count).map(p=>({id:p.id, name:p.name, price:p.price}));
}

async function createSales(token, products, count=500) {
  console.log(`🚀 Creating ${count} sales...`);
  if (!products.length) throw new Error("No products for sales");
  let success = 0, failed = 0;
  const concurrency = 5;
  const queue = Array.from({ length: count }, (_,i)=>i);

  async function worker(){
    while(queue.length){
      const idx = queue.shift();
      // pick 1-5 random products
      const nItems = randomInt(1,5);
      const items = [];
      let subtotal = 0;
      for(let k=0;k<nItems;k++){
        const p = products[randomInt(0, products.length-1)];
        const qty = randomInt(1,3);
        const sub = p.price * qty;
        subtotal += sub;
        items.push({ productId: p.id, name: p.name, price: p.price, quantity: qty, subtotal: sub });
      }
      const discount = Math.random() < 0.2 ? randomInt(0, Math.floor(subtotal*0.1)) : 0;
      const tax = 0;
      const total = Math.max(0, subtotal - discount + tax);
      const paymentMethod = ["cash","card","mobile"][randomInt(0,2)];
      const receiptNumber = generateReceiptNumber();
      try {
        const res = await fetch(`${BASE}/api/sales`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ items, subtotal, tax, discount, total, paymentMethod, receiptNumber }),
        });
        const data = await res.json();
        if(!res.ok) throw new Error(JSON.stringify(data));
        success++;
        if(success % 50 === 0) console.log(`  ... ${success}/${count} sales`);
      } catch(e){
        failed++;
        console.error(`  sale ${idx} failed:`, e.message);
      }
    }
  }
  const workers = Array.from({length: concurrency}, ()=> worker());
  await Promise.all(workers);
  console.log(`✅ Sales done: ${success} success, ${failed} failed`);
  const res = await fetch(`${BASE}/api/sales`, { headers: { Authorization: `Bearer ${token}` } });
  const list = res.ok ? await res.json() : [];
  console.log(`🧾 Verify sales count via API: ${list.length}`);
  return { success, failed, total: list.length };
}

async function verifyAnalytics(token) {
  try {
    const res = await fetch(`${BASE}/api/stats`, { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    console.log("📊 /api/stats:", data);
  } catch(e){ console.error("stats", e.message); }
  try {
    const res = await fetch(`${BASE}/api/erp/analytics`, { headers: { Authorization: `Bearer ${token}` } });
    const data = res.ok ? await res.json() : await res.text();
    console.log("📊 /api/erp/analytics:", typeof data === 'string' ? data.slice(0,500) : JSON.stringify(data).slice(0,1000));
  } catch(e){ console.error("erp analytics", e.message); }
  try {
    const res = await fetch(`${BASE}/api/erp/reports/trial-balance`, { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json();
    console.log("📊 trial-balance balanced:", data.balanced, "totals", data.totals, "rows", data.rows?.length);
  } catch(e){ console.error(e); }
}

async function main() {
  console.log("🔐 Logging in as super_admin...");
  const superLogin = await login(SUPER_EMAIL, SUPER_PASS);
  console.log(`✅ Super login ok: ${superLogin.user.email} token len ${superLogin.token.length}`);

  const shop = await createShop(superLogin.token);
  const admin = await createShopAdmin(superLogin.token, shop.id);

  console.log("🔐 Logging in as shop_admin...");
  const shopLogin = await login(admin.email, admin.password);
  console.log(`✅ Shop login ok: ${shopLogin.user.email} shopId=${shopLogin.user.shopId}`);

  const products = await createProducts(shopLogin.token, 1000);
  const sales = await createSales(shopLogin.token, products, 500);

  await verifyAnalytics(shopLogin.token);

  console.log("\n=== CREDENTIALS ===");
  console.log(`Shop: ${shop.name} (id=${shop.id})`);
  console.log(`Shop Admin Email: ${admin.email}`);
  console.log(`Shop Admin Password: ${admin.password}`);
  console.log(`Shop Admin Role: shop_admin`);
  console.log(`Shop Login URL: ${BASE}/  (use email/password above)`);
  console.log(`Super Admin: ${SUPER_EMAIL} / ${SUPER_PASS} (for comparison)`);
  console.log(`Products created: ${products.length}`);
  console.log(`Sales created: ${sales.success} / verified total ${sales.total}`);
  console.log("===================\n");

  // also write to file for easy retrieval
  const fs = await import("fs");
  fs.writeFileSync("shop-test-credentials.json", JSON.stringify({ shop, admin, shopLoginUser: shopLogin.user, productsCount: products.length, sales }, null, 2));
  console.log("💾 Written shop-test-credentials.json");
}

main().catch(e=>{ console.error("❌ Test failed:", e); process.exit(1); });
