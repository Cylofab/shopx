import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "FISCAL_PERIODS" })
export class FiscalPeriod {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64 })
  shopId!: string;

  @Column({ name: "NAME", type: "varchar2", length: 100 })
  name!: string;

  @Column({ name: "START_DATE", type: "varchar2", length: 30 })
  startDate!: string;

  @Column({ name: "END_DATE", type: "varchar2", length: 30 })
  endDate!: string;

  @Column({ name: "STATUS", type: "varchar2", length: 20, default: "OPEN" })
  status!: string; // OPEN|CLOSED

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;
}
