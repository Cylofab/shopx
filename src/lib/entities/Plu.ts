import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "PLU" })
export class Plu {
  @PrimaryColumn({ name: "PLU_CODE", type: "varchar2", length: 255 })
  pluCode!: string;

  @Column({ name: "PLU_NAME", type: "varchar2", length: 255, nullable: true })
  pluName?: string;

  @Column({ name: "DEFAULT_PRICE", type: "number", nullable: true })
  defaultPrice?: number;

  @Column({ name: "VIP_PRICE", type: "number", nullable: true })
  vipPrice?: number;

  @Column({ name: "DEPARTMENT", type: "number", nullable: true })
  department?: number;

  @Column({ name: "STOCK", type: "number", nullable: true })
  stock?: number;

  @Column({ name: "BOTTOM_STOCK", type: "number", nullable: true })
  bottomStock?: number;

  @Column({ name: "PURCHASE_PRICE", type: "number", nullable: true })
  purchasePrice?: number;

  @Column({ name: "COST_PRICE", type: "number", nullable: true })
  costPrice?: number;

  @Column({ name: "COMMISSION", type: "number", nullable: true })
  commission?: number;

  @Column({ name: "TAX_RATE", type: "number", nullable: true })
  taxRate?: number;

  @Column({ name: "VALID1_YES_2_NO_3_SPECIAL_PRICE", type: "number", nullable: true })
  valid?: number;

  @Column({ name: "BARCODE_PRINT1_YES_2_NO", type: "number", nullable: true })
  barcodePrint?: number;

  @Column({ name: "LARGE_PRICE", type: "number", nullable: true })
  largePrice?: number;

  @Column({ name: "MEDIUM_PRICE", type: "number", nullable: true })
  mediumPrice?: number;

  @Column({ name: "KITCHEN_PRINT", type: "number", nullable: true })
  kitchenPrint?: number;

  @Column({ name: "SPECIAL_PRICE", type: "number", nullable: true })
  specialPrice?: number;

  @Column({ name: "KITCHEN_NAME", type: "varchar2", length: 255, nullable: true })
  kitchenName?: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;

  @Column({ name: "MODIFIED_BY", type: "varchar2", length: 255, nullable: true })
  modifiedBy?: string;

  @Column({ name: "MODIFIED_AT", type: "varchar2", length: 30, nullable: true })
  modifiedAt?: string;
}
