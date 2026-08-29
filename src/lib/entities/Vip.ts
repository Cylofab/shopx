import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "VIP" })
export class Vip {
  @PrimaryColumn({ name: "VIP_CARD", type: "varchar2", length: 255 })
  vipCard!: string;

  @Column({ name: "VIP_NAME", type: "varchar2", length: 255, nullable: true })
  vipName?: string;

  @Column({ name: "VIP_PHONE", type: "varchar2", length: 255, nullable: true })
  vipPhone?: string;

  @Column({ name: "VIP_ADDRESS", type: "varchar2", length: 255, nullable: true })
  vipAddress?: string;

  @Column({ name: "SEX1_MALE_2_FEMALE", type: "varchar2", length: 255, nullable: true })
  sex?: string;

  @Column({ name: "BIRTHDAYMONTHDAY", type: "varchar2", length: 255, nullable: true })
  birthday?: string;

  @Column({ name: "FIXED_DISCOUNT", type: "varchar2", length: 255, nullable: true })
  fixedDiscount?: string;

  @Column({ name: "MEMBER_POINTS", type: "varchar2", length: 255, nullable: true })
  memberPoints?: string;

  @Column({ name: "RESIDUAL_MONEY", type: "varchar2", length: 255, nullable: true })
  residualMoney?: string;

  @Column({ name: "STATUS0_INVALID_1_VALID", type: "varchar2", length: 255, nullable: true })
  status?: string;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;

  @Column({ name: "ADDED_BY", type: "varchar2", length: 255, nullable: true })
  addedBy?: string;
}
