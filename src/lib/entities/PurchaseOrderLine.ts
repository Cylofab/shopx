import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "PURCHASE_ORDER_LINES" })
export class PurchaseOrderLine {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "PO_ID", type: "varchar2", length: 64 })
  poId!: string;

  @Column({ name: "PLU_CODE", type: "varchar2", length: 255 })
  pluCode!: string;

  @Column({ name: "QUANTITY", type: "number" })
  quantity!: number;

  @Column({ name: "UNIT_COST", type: "number", precision: 12, scale: 2 })
  unitCost!: number;

  @Column({ name: "LINE_TOTAL", type: "number", precision: 12, scale: 2 })
  lineTotal!: number;
}
