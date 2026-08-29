import { Entity, Column, PrimaryColumn, OneToMany } from "typeorm";

@Entity({ name: "SHOPS" })
export class Shop {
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

  @Column({ name: "IS_ACTIVE", type: "number", default: 1 })
  isActive!: number;

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;

  @Column({ name: "UPDATED_AT", type: "varchar2", length: 30, nullable: true })
  updatedAt?: string;
}
