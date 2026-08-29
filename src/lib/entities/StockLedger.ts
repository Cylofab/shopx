import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "STOCK_LEDGER" })
export class StockLedger {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "PLU_CODE", type: "varchar2", length: 255 })
  pluCode!: string;

  @Column({ name: "QTY_DELTA", type: "number" })
  qtyDelta!: number; // +purchase -sale

  @Column({ name: "COST_DELTA", type: "number", precision: 12, scale: 2, nullable: true })
  costDelta?: number;

  @Column({ name: "REASON", type: "varchar2", length: 30 })
  reason!: string; // SALE|PURCHASE|ADJUSTMENT

  @Column({ name: "REF_ID", type: "varchar2", length: 64, nullable: true })
  refId?: string; // saleId / poId

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;

  @Column({ name: "CREATED_BY", type: "varchar2", length: 64, nullable: true })
  createdBy?: string;
}
