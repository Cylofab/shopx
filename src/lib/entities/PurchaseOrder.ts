import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "PURCHASE_ORDERS" })
export class PurchaseOrder {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "SUPPLIER_ID", type: "varchar2", length: 64 })
  supplierId!: string;

  @Column({ name: "STATUS", type: "varchar2", length: 20, default: "DRAFT" })
  status!: string; // DRAFT|RECEIVED|CANCELLED

  @Column({ name: "SUBTOTAL", type: "number", precision: 12, scale: 2, default: 0 })
  subtotal!: number;

  @Column({ name: "TAX", type: "number", precision: 12, scale: 2, default: 0 })
  tax!: number;

  @Column({ name: "DISCOUNT", type: "number", precision: 12, scale: 2, default: 0 })
  discount!: number;

  @Column({ name: "TOTAL", type: "number", precision: 12, scale: 2, default: 0 })
  total!: number;

  @Column({ name: "NOTES", type: "varchar2", length: 1000, nullable: true })
  notes?: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;

  @Column({ name: "CREATED_BY", type: "varchar2", length: 64, nullable: true })
  createdBy?: string;

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;
}
