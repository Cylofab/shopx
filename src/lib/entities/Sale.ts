import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "SALES" })
export class Sale {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "RECEIPT_NUMBER", type: "varchar2", length: 100, nullable: true })
  receiptNumber?: string;

  @Column({ name: "ITEMS_JSON", type: "clob", nullable: true })
  itemsJson?: string;

  @Column({ name: "SUBTOTAL", type: "number", nullable: true })
  subtotal?: number;

  @Column({ name: "TAX", type: "number", nullable: true })
  tax?: number;

  @Column({ name: "DISCOUNT", type: "number", nullable: true })
  discount?: number;

  @Column({ name: "TOTAL", type: "number", nullable: true })
  total?: number;

  @Column({ name: "PAYMENT_METHOD", type: "varchar2", length: 20, nullable: true })
  paymentMethod?: string;

  @Column({ name: "CUSTOMER_ID", type: "varchar2", length: 255, nullable: true })
  customerId?: string;

  @Column({ name: "CUSTOMER_NAME", type: "varchar2", length: 255, nullable: true })
  customerName?: string;

  @Column({ name: "CASHIER_ID", type: "varchar2", length: 255, nullable: true })
  cashierId?: string;

  @Column({ name: "CASHIER_NAME", type: "varchar2", length: 255, nullable: true })
  cashierName?: string;

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;
}
