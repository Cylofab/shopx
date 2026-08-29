import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "ACCOUNTS" })
export class Account {
  @PrimaryColumn({ name: "CODE", type: "varchar2", length: 20 })
  code!: string;

  @Column({ name: "NAME", type: "varchar2", length: 255 })
  name!: string;

  @Column({ name: "TYPE", type: "varchar2", length: 20 })
  type!: string; // ASSET|LIABILITY|EQUITY|REVENUE|COGS|EXPENSE

  @Column({ name: "PARENT_CODE", type: "varchar2", length: 20, nullable: true })
  parentCode?: string;

  @Column({ name: "IS_ACTIVE", type: "number", default: 1 })
  isActive!: number;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string; // null = global COA, or per-shop override

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;
}
