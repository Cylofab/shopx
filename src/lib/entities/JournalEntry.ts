import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "JOURNAL_ENTRIES" })
export class JournalEntry {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64 })
  shopId!: string;

  @Column({ name: "ENTRY_DATE", type: "varchar2", length: 30 })
  entryDate!: string; // ISO string

  @Column({ name: "REFERENCE", type: "varchar2", length: 100, nullable: true })
  reference?: string; // saleId, poId, etc.

  @Column({ name: "REFERENCE_TYPE", type: "varchar2", length: 30 })
  referenceType!: string; // SALE|PAYMENT|PURCHASE|EXPENSE|ADJUSTMENT|RECONCILIATION

  @Column({ name: "DESCRIPTION", type: "varchar2", length: 500, nullable: true })
  description?: string;

  @Column({ name: "CREATED_BY", type: "varchar2", length: 64, nullable: true })
  createdBy?: string;

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;

  @Column({ name: "POSTED", type: "number", default: 1 })
  posted!: number; // 1/0

  @Column({ name: "REVERSED", type: "number", default: 0 })
  reversed!: number;

  @Column({ name: "REVERSAL_OF", type: "varchar2", length: 64, nullable: true })
  reversalOf?: string;
}
