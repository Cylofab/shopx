import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "JOURNAL_LINES" })
export class JournalLine {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "ENTRY_ID", type: "varchar2", length: 64 })
  entryId!: string;

  @Column({ name: "ACCOUNT_CODE", type: "varchar2", length: 20 })
  accountCode!: string;

  @Column({ name: "DEBIT", type: "number", precision: 12, scale: 2, default: 0 })
  debit!: number;

  @Column({ name: "CREDIT", type: "number", precision: 12, scale: 2, default: 0 })
  credit!: number;

  @Column({ name: "DESCRIPTION", type: "varchar2", length: 500, nullable: true })
  description?: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;
}
