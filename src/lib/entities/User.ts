import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "USERS" })
export class User {
  @PrimaryColumn({ name: "ID", type: "varchar2", length: 64 })
  id!: string;

  @Column({ name: "EMAIL", type: "varchar2", length: 255 })
  email!: string;

  @Column({ name: "PASSWORD_HASH", type: "varchar2", length: 255 })
  passwordHash!: string;

  @Column({ name: "NAME", type: "varchar2", length: 255, nullable: true })
  name?: string;

  @Column({ name: "ROLE", type: "varchar2", length: 20 })
  role!: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;

  @Column({ name: "TWOFA_SECRET", type: "varchar2", length: 255, nullable: true })
  twofaSecret?: string;

  @Column({ name: "TWOFA_ENABLED", type: "number", default: 0 })
  twofaEnabled!: number;

  @Column({ name: "EMAIL_VERIFIED", type: "number", default: 0 })
  emailVerified!: number;

  @Column({ name: "EMAIL_VERIFICATION_TOKEN", type: "varchar2", length: 255, nullable: true })
  emailVerificationToken?: string;

  @Column({ name: "RESET_PASSWORD_TOKEN", type: "varchar2", length: 255, nullable: true })
  resetPasswordToken?: string;

  @Column({ name: "RESET_PASSWORD_EXPIRES", type: "varchar2", length: 30, nullable: true })
  resetPasswordExpires?: string;

  @Column({ name: "IS_ACTIVE", type: "number", default: 1 })
  isActive!: number;

  @Column({ name: "CREATED_AT", type: "varchar2", length: 30, nullable: true })
  createdAt?: string;

  @Column({ name: "UPDATED_AT", type: "varchar2", length: 30, nullable: true })
  updatedAt?: string;
}
