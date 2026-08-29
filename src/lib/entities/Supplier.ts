import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "SUPPLIERS" })
export class Supplier {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "NAME", type: "varchar2", length: 255 })
  name!: string;

  @Column({ name: "EMAIL", type: "varchar2", length: 255, nullable: true })
  email?: string;

  @Column({ name: "PHONE", type: "varchar2", length: 50, nullable: true })
  phone?: string;

  @Column({ name: "ADDRESS", type: "varchar2", length: 500, nullable: true })
  address?: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;

  @Column({ name: "IS_ACTIVE", type: "number", default: 1 })
  isActive!: number;

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;
}
