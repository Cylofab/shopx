import { jsPDF } from "jspdf";
import { readFileSync } from "fs";

const doc = new jsPDF({ orientation: "p", unit: "mm", format: "a4" });
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 20;
const CONTENT_W = PAGE_W - MARGIN * 2;
let y = MARGIN;
let x = MARGIN;

function header(text, size = 24, color = [6, 95, 70]) {
  if (y > 240) addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  doc.setTextColor(color[0], color[1], color[2]);
  doc.text(text, MARGIN, y);
  y += size * 0.5;
}

function subheader(text, size = 14, color = [30, 41, 59]) {
  if (y > 250) addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(size);
  doc.setTextColor(color[0], color[1], color[2]);
  doc.text(text, MARGIN, y);
  y += size * 0.45;
}

function body(text, size = 9, indent = 0) {
  const lines = doc.splitTextToSize(text, CONTENT_W - indent);
  for (const line of lines) {
    if (y > 275) addPage();
    doc.setFont("helvetica", "normal");
    doc.setFontSize(size);
    doc.setTextColor(51, 65, 85);
    doc.text(line, MARGIN + indent, y);
    y += size * 0.45;
  }
}

function bullet(text, size = 9, indent = 5) {
  body(`• ${text}`, size, indent);
}

function divider() {
  if (y > 270) addPage();
  doc.setDrawColor(200, 200, 200);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  y += 6;
}

function addPage() {
  doc.addPage();
  y = MARGIN;
}

function cell(text, w, size = 8, bold = false) {
  doc.setFont("helvetica", bold ? "bold" : "normal");
  doc.setFontSize(size);
  doc.setTextColor(30, 41, 59);
  const lines = doc.splitTextToSize(text || "", w - 2);
  const lh = size * 0.4;
  const h = Math.max(lines.length * lh + 1, 5);
  const cx = doc.getTextDimensions("A").w;
  doc.rect(x, y, w, h);
  doc.text(lines, x + 1, y + lh + 0.5);
  x += w;
  return h;
}

function table(headers, rows, colWidths) {
  if (!colWidths) {
    const aw = CONTENT_W / headers.length;
    colWidths = headers.map(() => aw);
  }
  x = MARGIN;
  let maxH = 0;
  headers.forEach((h, i) => { const ch = cell(h, colWidths[i], 8, true); if (ch > maxH) maxH = ch; });
  y += maxH + 0.5;
  for (const row of rows) {
    if (y > 275) addPage();
    x = MARGIN;
    maxH = 0;
    const hts = [];
    row.forEach((c, i) => { const ch = cell(c, colWidths[i], 7); hts.push(ch); if (ch > maxH) maxH = ch; });
    y += maxH + 0.5;
  }
  y += 4;
}

// ==============================
// COVER PAGE
// ==============================
doc.setFillColor(6, 95, 70);
doc.rect(0, 0, PAGE_W, 70, "F");
doc.setTextColor(255, 255, 255);
doc.setFont("helvetica", "bold");
doc.setFontSize(32);
doc.text("ShopX POS", MARGIN, 35);
doc.setFontSize(14);
doc.text("Project Technical Report", MARGIN, 50);
doc.setFontSize(10);
doc.text("Point of Sale System — Multi-Tenant Architecture", MARGIN, 62);
y = 90;
doc.setTextColor(100, 116, 139);
doc.setFont("helvetica", "normal");
doc.setFontSize(10);
const meta = [
  `Generated: ${new Date().toISOString().split("T")[0]}`,
  "Framework: Next.js 14 (App Router)",
  "Database: Oracle XE 21c",
  "ORM: TypeORM",
  "Language: TypeScript",
];
meta.forEach(m => { doc.text(m, MARGIN, y); y += 7; });

// ==============================
// TABLE OF CONTENTS
// ==============================
doc.addPage(); y = MARGIN + 5;
header("Table of Contents", 18);
y += 3;
const toc = [
  "1. Project Overview",
  "2. Tech Stack",
  "3. Architecture & Project Structure",
  "4. Features",
  "5. Pages (Routes)",
  "6. API Endpoints",
  "7. Authentication & Authorization",
  "8. Roles & Permissions Matrix",
  "9. Database Schema",
  "10. TypeORM Entities",
  "11. Environment Configuration",
  "12. Seed Data & Default Accounts",
];
toc.forEach((t, i) => { bullet(t, 10); y += 1; });

// ==============================
// 1. PROJECT OVERVIEW
// ==============================
doc.addPage(); y = MARGIN + 5;
header("1. Project Overview");
y += 2;
body("ShopX POS is a multi-tenant Point-of-Sale system built with Next.js 14 (App Router) and Oracle Database. It supports multiple shops with role-based access control, providing a complete POS terminal, dashboard analytics, product/customer/sales management, staff management, and receipt generation — all wrapped in a modern responsive UI styled with Tailwind CSS.");
y += 3;
body("Key architectural highlights:");
bullet("Multi-tenant: each shop operates in isolation with its own products, customers, sales, staff, and categories");
bullet("Role-based access: three tiers — super_admin (system-wide), shop_admin (per-shop), cashier (limited POS)");
bullet("JWT-based authentication with optional TOTP two-factor authentication (Speakeasy/Google Authenticator)");
bullet("Oracle Database via TypeORM with legacy table structures preserved for backward compatibility");
bullet("Receipt generation: HTML on-screen preview + PDF download (jsPDF + html2canvas)");

// ==============================
// 2. TECH STACK
// ==============================
doc.addPage(); y = MARGIN + 5;
header("2. Tech Stack");
y += 2;
table(
  ["Layer", "Technology", "Purpose"],
  [
    ["Framework", "Next.js 14 (App Router)", "Full-stack React framework"],
    ["Language", "TypeScript 5.x", "Type-safe development"],
    ["Styling", "Tailwind CSS 3.x", "Utility-first CSS framework"],
    ["Database", "Oracle 19c+ / XE 21c", "Relational database"],
    ["ORM", "TypeORM 1.x", "Database ORM with decorators"],
    ["Auth - JWT", "jsonwebtoken", "Token-based authentication"],
    ["Auth - Password", "bcryptjs (cost 12)", "Password hashing"],
    ["Auth - 2FA", "Speakeasy", "TOTP two-factor authentication"],
    ["Charts", "Recharts", "Dashboard charts (bar, pie)"],
    ["PDF", "jsPDF + html2canvas", "Receipt PDF generation"],
    ["Email", "Nodemailer", "SMTP email (verification, reset)"],
    ["Icons", "Lucide React", "UI icon set"],
    ["Toast", "react-hot-toast", "Notification toasts"],
  ],
  [50, 80, 70]
);

// ==============================
// 3. ARCHITECTURE
// ==============================
doc.addPage(); y = MARGIN + 5;
header("3. Architecture & Project Structure");
y += 2;
subheader("Directory Layout");
y += 1;
body(readFileSync("/home/chathura/repo/shopx/README.md", "utf-8").match(/```\n([\s\S]*?)```/)?.[1]?.split("\n").slice(1).join("\n") || "", 8);
y += 4;
subheader("Data Flow");
y += 1;
body("1. User authenticates via POST /api/auth/login → receives JWT token");
body("2. Token stored in localStorage (shopx_token), sent as Authorization: Bearer header");
body("3. Protected API routes extract user from JWT via getAuthUser()");
body("4. Routes filter data by user's shopId (unless super_admin)");
body("5. Dashboard layout guards routes — redirects to /login if no valid session");

// ==============================
// 4. FEATURES
// ==============================
doc.addPage(); y = MARGIN + 5;
header("4. Features");
y += 2;
const features = [
  ["POS Terminal", "Product search & category grid, cart management, barcode input, cash/card/mobile payment methods, discount & tax, receipt preview & PDF download, customer selection with loyalty points"],
  ["Dashboard", "KPI cards (today's sales, total orders, products, customers), bar chart of daily sales, pie chart of top products by revenue"],
  ["Product Management", "Full CRUD with name, barcode/SKU, price, cost, stock, category assignment, description, category auto-create, shop-scoped data"],
  ["Customer Management", "Full CRUD for VIP customers with name, phone, address, loyalty points tracking, shop-scoped data"],
  ["Sales History", "Searchable list, payment method filter, receipt download per sale, detailed sale modal with line items, cashier attribution"],
  ["Multi-Tenant Shops", "Super admin can create/manage shops; each shop has isolated products, customers, sales, staff, and categories"],
  ["Staff Management", "Shop admins can create/manage cashier accounts under their shop with email verification and password setup"],
  ["Two-Factor Auth", "TOTP-based 2FA using Speakeasy library, compatible with Google Authenticator & Authy"],
  ["Email Features", "Email verification on staff account creation, password reset flow with expiring token links"],
  ["Receipt Printing", "Formatted receipt with store info, itemized list, subtotal/tax/discount/total, barcode, cashier name, customer name"],
];
features.forEach(([name, desc]) => {
  subheader(name, 11);
  body(desc, 9, 3);
  y += 1;
});

// ==============================
// 5. PAGES
// ==============================
doc.addPage(); y = MARGIN + 5;
header("5. Pages (Routes)");
y += 2;
table(
  ["URL", "Page", "Access", "Description"],
  [
    ["/", "Login / Register", "Public", "Email/password sign-in, register, 2FA verification"],
    ["/forgot-password", "Forgot Password", "Public", "Request password reset email"],
    ["/reset-password", "Reset Password", "Public", "Set new password with token"],
    ["/verify-email", "Verify Email", "Public", "Verify email with token"],
    ["/dashboard", "Dashboard", "shop_admin+", "KPI cards, daily sales chart, top products pie"],
    ["/pos", "POS Terminal", "cashier+", "Product search, cart, payment, receipt"],
    ["/products", "Product List", "cashier+", "Searchable product table, delete"],
    ["/products/new", "Add Product", "cashier+", "Product creation form"],
    ["/products/[id]", "Edit Product", "cashier+", "Product edit form"],
    ["/customers", "Customer List", "cashier+", "Searchable customer table, delete"],
    ["/customers/new", "Add Customer", "cashier+", "Customer creation form"],
    ["/customers/[id]", "Edit Customer", "cashier+", "Customer edit form"],
    ["/sales", "Sales History", "shop_admin+", "Searchable sales log, receipt download"],
    ["/super-admin", "Super Admin Home", "super_admin", "Super admin overview & stats"],
    ["/super-admin/shops", "Shop List", "super_admin", "Manage all shops"],
    ["/super-admin/shops/new", "Add Shop", "super_admin", "Create new shop"],
    ["/super-admin/shops/[id]", "Edit Shop", "super_admin", "Edit shop details & staff"],
  ],
  [55, 40, 25, 80]
);

// ==============================
// 6. API ENDPOINTS
// ==============================
doc.addPage(); y = MARGIN + 5;
header("6. API Endpoints");
y += 1;
body("All endpoints (except auth/login and verify-2fa) require Authorization: Bearer <token>.", 9);
y += 2;

subheader("Authentication", 11);
table(
  ["Method", "Endpoint", "Auth", "Description"],
  [
    ["POST", "/api/auth/login", "Public", "Login with email + password, returns JWT"],
    ["POST", "/api/auth/verify-2fa", "Public", "Verify TOTP code after login"],
    ["GET", "/api/auth/me", "All", "Current authenticated user profile"],
    ["POST", "/api/auth/setup-2fa", "All", "Generate or verify 2FA setup"],
    ["POST", "/api/auth/verify-email", "Public", "Verify email with token"],
    ["POST", "/api/auth/reset-password", "Public", "Send or execute password reset"],
  ],
  [20, 55, 25, 100]
);
y += 2;

subheader("Products", 11);
table(
  ["Method", "Endpoint", "Auth", "Description"],
  [
    ["GET", "/api/products", "All", "List products (scoped to user's shop)"],
    ["POST", "/api/products", "All", "Create product"],
    ["GET", "/api/products/[id]", "All", "Get single product"],
    ["PATCH", "/api/products/[id]", "All", "Update product"],
    ["DELETE", "/api/products/[id]", "shop_admin+", "Delete product"],
  ],
  [20, 55, 25, 100]
);
y += 2;

subheader("Customers", 11);
table(
  ["Method", "Endpoint", "Auth", "Description"],
  [
    ["GET", "/api/customers", "All", "List customers (scoped to shop)"],
    ["POST", "/api/customers", "All", "Create customer"],
    ["GET", "/api/customers/[id]", "All", "Get single customer"],
    ["PATCH", "/api/customers/[id]", "All", "Update customer"],
    ["DELETE", "/api/customers/[id]", "shop_admin+", "Delete customer"],
  ],
  [20, 55, 25, 100]
);
y += 2;

subheader("Sales", 11);
table(
  ["Method", "Endpoint", "Auth", "Description"],
  [
    ["GET", "/api/sales", "shop_admin+", "List sales (scoped to shop)"],
    ["POST", "/api/sales", "All", "Create sale (updates stock & loyalty points)"],
  ],
  [20, 55, 25, 100]
);
y += 2;

subheader("Categories", 11);
table(
  ["Method", "Endpoint", "Auth", "Description"],
  [
    ["GET", "/api/categories", "shop_admin+", "List categories (departments)"],
    ["POST", "/api/categories", "shop_admin+", "Create category"],
  ],
  [20, 55, 25, 100]
);
y += 2;

subheader("Shops", 11);
table(
  ["Method", "Endpoint", "Auth", "Description"],
  [
    ["GET", "/api/shops", "super_admin", "List all shops"],
    ["POST", "/api/shops", "super_admin", "Create new shop"],
    ["GET", "/api/shops/[id]", "super_admin", "Get shop details"],
    ["PATCH", "/api/shops/[id]", "super_admin", "Update shop"],
    ["DELETE", "/api/shops/[id]", "super_admin", "Delete shop"],
  ],
  [20, 55, 25, 100]
);
y += 2;

subheader("Staff", 11);
table(
  ["Method", "Endpoint", "Auth", "Description"],
  [
    ["GET", "/api/staff", "shop_admin+", "List staff (scoped to shop)"],
    ["POST", "/api/staff", "shop_admin+", "Create staff (sends verification email)"],
    ["PATCH", "/api/staff/[id]", "shop_admin+", "Update staff"],
    ["DELETE", "/api/staff/[id]", "shop_admin+", "Deactivate staff"],
  ],
  [20, 55, 25, 100]
);
y += 2;

subheader("Stats", 11);
table(
  ["Method", "Endpoint", "Auth", "Description"],
  [
    ["GET", "/api/stats", "shop_admin+", "Dashboard statistics (revenue, counts)"],
  ],
  [20, 55, 25, 100]
);

// ==============================
// 7. AUTHENTICATION
// ==============================
doc.addPage(); y = MARGIN + 5;
header("7. Authentication & Authorization");
y += 2;

subheader("JWT Authentication Flow");
y += 1;
body("1. User submits email + password to POST /api/auth/login");
body("2. Server looks up user by email in USERS table, verifies bcrypt hash (cost 12)");
body("3. On success, returns JWT token signed with HS256 (24h expiry) containing: userId, email, role, shopId, name");
body("4. Optional step: if user has 2FA enabled, login returns require2fa=true; user must verify TOTP code via /api/auth/verify-2fa");
body("5. Frontend stores token in localStorage (shopx_token), sends as Authorization: Bearer header");
body("6. Protected routes call getAuthUser(req) which decodes & verifies the JWT");
body("7. Route handlers filter database queries by user.shopId (non super_admin) and check role permissions");
y += 3;

subheader("Password Security");
y += 1;
body("• bcrypt with cost factor 12 for password hashing");
body("• Passwords never stored in plaintext");
body("• Password reset via email with expiring token (1 hour)");
body("• Email verification on staff account creation");
y += 3;

subheader("Two-Factor Authentication");
y += 1;
body("• TOTP-based using Speakeasy library (RFC 6238 compliant)");
body("• Compatible with Google Authenticator, Authy, Microsoft Authenticator");
body("• Secret generated per-user, stored encrypted in database");
body("• Verification window: ±1 step (30s tolerance)");
body("• Setup via /api/auth/setup-2fa endpoint (requires auth)");

// ==============================
// 8. ROLES & PERMISSIONS
// ==============================
doc.addPage(); y = MARGIN + 5;
header("8. Roles & Permissions Matrix");
y += 2;
table(
  ["Feature", "super_admin", "shop_admin", "cashier"],
  [
    ["POS Terminal", "Read all shops", "Own shop", "Own shop"],
    ["Dashboard", "Read all", "Own shop", "—"],
    ["Products (CRUD)", "All shops", "Own shop", "Own shop"],
    ["Customers (CRUD)", "All shops", "Own shop", "Own shop"],
    ["Sales (View)", "All shops", "Own shop", "—"],
    ["Sales (Create)", "All shops", "Own shop", "Own shop"],
    ["Staff (CRUD)", "All shops", "Own shop", "—"],
    ["Shops (CRUD)", "All", "—", "—"],
    ["Categories (CRUD)", "All shops", "Own shop", "—"],
    ["Stats", "All shops", "Own shop", "—"],
    ["2FA Setup", "Self", "Self", "Self"],
    ["Super Admin Panel", "Full", "—", "—"],
  ],
  [55, 40, 40, 40]
);
y += 3;
subheader("Role Descriptions");
y += 1;
bullet("super_admin — System-wide access. Can create/manage shops, view all data across shops, manage all staff, access super admin dashboard.");
bullet("shop_admin — Per-shop administrator. Can manage products, customers, sales, staff, and categories for their assigned shop only. Can access dashboard and sales history.");
bullet("cashier — Limited POS operator. Can use the POS terminal to process sales, view products, and look up customers. Cannot view dashboard, sales history, staff, or categories.");

// ==============================
// 9. DATABASE
// ==============================
doc.addPage(); y = MARGIN + 5;
header("9. Database Schema");
y += 2;
body("Database: Oracle XE 21c, PDB: XEPDB1, Schema: shopx", 9);
y += 2;

subheader("Core Tables");
y += 1;
table(
  ["Table", "Purpose", "Key Columns"],
  [
    ["SHOPS", "Multi-tenant shop records", "id (PK), name, email, phone, address, is_active, created_at, updated_at"],
    ["USERS", "Staff accounts (all roles)", "id (PK), email, password_hash, name, role, shop_id (FK), twofa_secret, twofa_enabled, email_verified, is_active"],
    ["PLU", "Products (Price Look Up)", "plu_code (PK), plu_name, default_price, cost_price, stock, department, shop_id (FK), modified_by, modified_at"],
    ["DEPARTMENT", "Product categories", "index (PK), name, discount, service_fee, stock_manage, shop_id (FK)"],
    ["VIP", "Customers / loyalty members", "vip_card (PK), vip_name, vip_phone, vip_address, member_points, residual_money, shop_id (FK), added_by"],
    ["SALES", "POS transaction records", "id (PK), receipt_number, items_json (CLOB), subtotal, tax, discount, total, payment_method, customer_id, cashier_id, shop_id (FK), created_at"],
  ],
  [35, 55, 110]
);
y += 5;

subheader("Legacy Tables (from Program_*.xls import)");
y += 1;
body("The following tables were imported from legacy Excel files and preserve the original structure:", 9);
y += 1;
const legacyTables = [
  "CASHIER, CLERK, CONDIMENT, CUSTOMKEYBOARD",
  "DEPARTMENTGROUP, DISCOUNT, FOODPACKAGE",
  "FOREIGNCURRENCY, I18NPARAMETER, PAYMENTTYPE",
  "PLUSTOCKIN, RECEIPTHEADERFOOTER, SERVICEFEE",
  "SYSTEMPASSWORD, SYTEMPARAMETER, \"TABLE\", TAX",
];
legacyTables.forEach(t => bullet(t, 8));
y += 4;

subheader("Key Relationships");
y += 1;
bullet("PLU.shop_id → SHOPS.id (multi-tenant isolation)");
bullet("VIP.shop_id → SHOPS.id");
bullet("SALES.shop_id → SHOPS.id");
bullet("USERS.shop_id → SHOPS.id");
bullet("DEPARTMENT.shop_id → SHOPS.id");
bullet("PLU.department → DEPARTMENT.INDEX (legacy category link)");
bullet("SALES.customer_id → VIP.vip_card");
bullet("SALES.cashier_id → USERS.id");

// ==============================
// 10. TYPEORM ENTITIES
// ==============================
doc.addPage(); y = MARGIN + 5;
header("10. TypeORM Entities");
y += 2;
body("Six entity classes are defined in src/lib/entities/ using TypeORM decorators:", 9);
y += 2;

const entities = [
  {
    name: "Shop",
    table: "SHOPS",
    desc: "Multi-tenant shop. Has id, name, email, phone, address, isActive, createdAt, updatedAt.",
  },
  {
    name: "User",
    table: "USERS",
    desc: "Staff account with role-based access. Stores bcrypt password hash, 2FA secret, email verification token, reset password token.",
  },
  {
    name: "Plu",
    table: "PLU",
    desc: "Product record with legacy field names mapped via @Column decorator. Includes pricing (default, VIP, cost), stock levels, department linkage, shop assignment, and audit fields.",
  },
  {
    name: "Department",
    table: "DEPARTMENT",
    desc: "Product category with numeric primary key (INDEX from legacy). Includes discount/service fee flags, stock management toggle, department group, tax index.",
  },
  {
    name: "Vip",
    table: "VIP",
    desc: "Customer/loyalty member with name, phone, address, sex, birthday, fixed discount, member points, residual money, status flag.",
  },
  {
    name: "Sale",
    table: "SALES",
    desc: "POS transaction with receipt number, items stored as JSON CLOB, subtotal/tax/discount/total, payment method, customer/cashier references, and shop assignment.",
  },
];
entities.forEach(e => {
  subheader(`${e.name} → ${e.table}`, 11);
  body(e.desc, 9, 3);
  y += 1;
});
y += 3;

subheader("DataSource Configuration", 11);
y += 1;
body("Configured in src/lib/datasource.ts as a singleton lazy-initialized module:", 9);
bullet("Type: oracle (via oracledb driver)");
bullet("Connection parameters from environment: ORACLE_USER, ORACLE_PASSWORD, ORACLE_CONNECT_STRING");
bullet("Entities: [Shop, User, Plu, Department, Vip, Sale]");
bullet("synchronize: false (schema managed manually via SQL scripts)");
bullet("Initialized once and cached; re-initializes on error");

// ==============================
// 11. ENVIRONMENT
// ==============================
doc.addPage(); y = MARGIN + 5;
header("11. Environment Configuration");
y += 2;
table(
  ["Variable", "Default", "Description"],
  [
    ["ORACLE_USER", "shopx", "Oracle database username"],
    ["ORACLE_PASSWORD", "shopx123", "Oracle database password"],
    ["ORACLE_CONNECT_STRING", "localhost:1521/XEPDB1", "Oracle connection string (host:port/PDB)"],
    ["JWT_SECRET", "shopx-dev-...", "Secret key for signing JWT tokens"],
    ["NEXT_PUBLIC_APP_URL", "http://localhost:3000", "Public app URL for email links"],
    ["SMTP_HOST", "smtp.gmail.com", "SMTP server hostname"],
    ["SMTP_PORT", "587", "SMTP server port"],
    ["SMTP_USER", "your-email@gmail.com", "SMTP login username"],
    ["SMTP_PASS", "your-app-password", "SMTP login password"],
  ],
  [55, 65, 80]
);
y += 3;
subheader("Configuration Files");
y += 1;
bullet(".env.local — Runtime environment variables");
bullet(".next.config.mjs — Next.js build configuration");
bullet("next-env.d.ts — Next.js TypeScript declarations");
bullet("tsconfig.json — TypeScript compiler options");
bullet("tailwind.config.ts — Tailwind CSS theme customization");
bullet("postcss.config.js — PostCSS configuration");

// ==============================
// 12. SEED DATA
// ==============================
doc.addPage(); y = MARGIN + 5;
header("12. Seed Data & Default Accounts");
y += 2;
subheader("Super Admin Account");
y += 1;
body("Created by running node scripts/seed.mjs:", 9);
bullet("Email: chathurapadmal3@gmail.com");
bullet("Password: chathura@1234");
bullet("Role: super_admin");
bullet("Email verified: Yes");
bullet("2FA: Disabled by default");
y += 3;

subheader("Demo Data");
y += 1;
body("A demo shop (shop_demo) with ~6,242 imported products is available from the legacy data import.", 9);
body("A second shop \"Chathura Traders\" with a cashier account is also seeded:", 9);
bullet("Email: cashier@chathuratraders.com");
bullet("Role: cashier");
y += 3;

subheader("Setup Scripts");
y += 1;
table(
  ["Script", "Purpose"],
  [
    ["scripts/schema.sql", "Create SALES table and SEQUENCE (in XEPDB1)"],
    ["scripts/migration.sql", "Multi-tenant migration: add shops, users, shop_id columns to all tables"],
    ["data/program_xls/oracle_import_xepdb1.sql", "Import legacy data from Program_*.xls files"],
    ["scripts/seed.mjs", "Seed super admin user with bcrypt-hashed password"],
  ],
  [80, 120]
);

// ==============================
// FOOTER
// ==============================
doc.addPage(); y = MARGIN + 5;
header("Report Summary", 18);
y += 3;
body("This report provides a comprehensive overview of the ShopX POS project architecture, features, API surface, database schema, authentication system, and role-based access control model.");
y += 3;
body(`Total Frontend Pages: 17`, 10);
body(`Total API Endpoints: 28`, 10);
body(`Database Tables: 23 (6 core + 17 legacy)`, 10);
body(`User Roles: 3 (super_admin, shop_admin, cashier)`, 10);
body(`Technology Stack: 8 major components`, 10);
y += 5;
body("ShopX POS — © 2026", 9);

doc.save("/home/chathura/repo/shopx/ShopX_POS_Report.pdf");
console.log("PDF generated: ShopX_POS_Report.pdf");
