ALTER SESSION SET CONTAINER = XEPDB1;

-- ERP core: double-entry ledger + fiscal periods + procurement + stock ledger

-- Accounts (Chart of Accounts)
CREATE TABLE accounts (
  code VARCHAR2(20) PRIMARY KEY,
  name VARCHAR2(255) NOT NULL,
  type VARCHAR2(20) NOT NULL,
  parent_code VARCHAR2(20),
  is_active NUMBER(1) DEFAULT 1,
  shop_id VARCHAR2(64),
  created_at VARCHAR2(30)
);

-- Journal entries header
CREATE TABLE journal_entries (
  id VARCHAR2(64) PRIMARY KEY,
  shop_id VARCHAR2(64) NOT NULL,
  entry_date VARCHAR2(30) NOT NULL,
  reference VARCHAR2(100),
  reference_type VARCHAR2(30) NOT NULL,
  description VARCHAR2(500),
  created_by VARCHAR2(64),
  created_at VARCHAR2(30),
  posted NUMBER(1) DEFAULT 1,
  reversed NUMBER(1) DEFAULT 0,
  reversal_of VARCHAR2(64)
);
CREATE INDEX idx_je_shop_date ON journal_entries(shop_id, entry_date);
CREATE INDEX idx_je_ref ON journal_entries(reference, reference_type);

-- Journal lines
CREATE TABLE journal_lines (
  id VARCHAR2(64) PRIMARY KEY,
  entry_id VARCHAR2(64) NOT NULL,
  account_code VARCHAR2(20) NOT NULL,
  debit NUMBER(12,2) DEFAULT 0,
  credit NUMBER(12,2) DEFAULT 0,
  description VARCHAR2(500),
  shop_id VARCHAR2(64),
  CONSTRAINT fk_jl_entry FOREIGN KEY (entry_id) REFERENCES journal_entries(id),
  CONSTRAINT fk_jl_account FOREIGN KEY (account_code) REFERENCES accounts(code)
);
CREATE INDEX idx_jl_entry ON journal_lines(entry_id);
CREATE INDEX idx_jl_account ON journal_lines(account_code);
CREATE INDEX idx_jl_shop ON journal_lines(shop_id);

-- Fiscal periods
CREATE TABLE fiscal_periods (
  id VARCHAR2(64) PRIMARY KEY,
  shop_id VARCHAR2(64) NOT NULL,
  name VARCHAR2(100) NOT NULL,
  start_date VARCHAR2(30) NOT NULL,
  end_date VARCHAR2(30) NOT NULL,
  status VARCHAR2(20) DEFAULT 'OPEN',
  created_at VARCHAR2(30)
);
CREATE INDEX idx_fp_shop ON fiscal_periods(shop_id, status);

-- Suppliers
CREATE TABLE suppliers (
  id VARCHAR2(64) PRIMARY KEY,
  name VARCHAR2(255) NOT NULL,
  email VARCHAR2(255),
  phone VARCHAR2(50),
  address VARCHAR2(500),
  shop_id VARCHAR2(64),
  is_active NUMBER(1) DEFAULT 1,
  created_at VARCHAR2(30)
);
CREATE INDEX idx_sup_shop ON suppliers(shop_id);

-- Purchase orders
CREATE TABLE purchase_orders (
  id VARCHAR2(64) PRIMARY KEY,
  supplier_id VARCHAR2(64) NOT NULL,
  status VARCHAR2(20) DEFAULT 'DRAFT',
  subtotal NUMBER(12,2) DEFAULT 0,
  tax NUMBER(12,2) DEFAULT 0,
  discount NUMBER(12,2) DEFAULT 0,
  total NUMBER(12,2) DEFAULT 0,
  notes VARCHAR2(1000),
  shop_id VARCHAR2(64),
  created_by VARCHAR2(64),
  created_at VARCHAR2(30),
  CONSTRAINT fk_po_sup FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);
CREATE INDEX idx_po_shop ON purchase_orders(shop_id);
CREATE INDEX idx_po_supplier ON purchase_orders(supplier_id);

-- Purchase order lines
CREATE TABLE purchase_order_lines (
  id VARCHAR2(64) PRIMARY KEY,
  po_id VARCHAR2(64) NOT NULL,
  plu_code VARCHAR2(255) NOT NULL,
  quantity NUMBER NOT NULL,
  unit_cost NUMBER(12,2) NOT NULL,
  line_total NUMBER(12,2) NOT NULL,
  CONSTRAINT fk_pol_po FOREIGN KEY (po_id) REFERENCES purchase_orders(id),
  CONSTRAINT fk_pol_plu FOREIGN KEY (plu_code) REFERENCES plu(plu_code)
);
CREATE INDEX idx_pol_po ON purchase_order_lines(po_id);
CREATE INDEX idx_pol_plu ON purchase_order_lines(plu_code);

-- Stock ledger (append-only)
CREATE TABLE stock_ledger (
  id VARCHAR2(64) PRIMARY KEY,
  plu_code VARCHAR2(255) NOT NULL,
  qty_delta NUMBER NOT NULL,
  cost_delta NUMBER(12,2),
  reason VARCHAR2(30) NOT NULL,
  ref_id VARCHAR2(64),
  shop_id VARCHAR2(64),
  created_at VARCHAR2(30),
  created_by VARCHAR2(64),
  CONSTRAINT fk_sl_plu FOREIGN KEY (plu_code) REFERENCES plu(plu_code)
);
CREATE INDEX idx_sl_plu ON stock_ledger(plu_code);
CREATE INDEX idx_sl_shop ON stock_ledger(shop_id);
CREATE INDEX idx_sl_ref ON stock_ledger(ref_id);

-- Seed COA (global)
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('1000','Cash','ASSET',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('1100','Accounts Receivable','ASSET',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('1200','Inventory','ASSET',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('1300','POS Float','ASSET',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('2000','Accounts Payable','LIABILITY',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('2100','Sales Tax Payable','LIABILITY',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('2200','Gift Cards / Loyalty Deferred','LIABILITY',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('3000','Owner''s Equity','EQUITY',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('3100','Retained Earnings','EQUITY',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('4000','Sales Revenue','REVENUE',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('4100','Discounts Given','REVENUE',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('4200','Loyalty Redemptions','REVENUE',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('5000','Cost of Goods Sold','COGS',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('5100','Inventory Shrinkage','COGS',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('6000','Rent','EXPENSE',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('6100','Utilities','EXPENSE',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('6200','Payroll','EXPENSE',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));
INSERT INTO accounts(code,name,type,is_active,created_at) VALUES ('6300','Payment Fees / Cash Over Short','EXPENSE',1, TO_CHAR(SYSTIMESTAMP,'YYYY-MM-DD"T"HH24:MI:SS.FF3"Z"'));

COMMIT;
