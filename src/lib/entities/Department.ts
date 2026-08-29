import { Entity, PrimaryColumn, Column } from "typeorm";

@Entity({ name: "DEPARTMENT" })
export class Department {
  @PrimaryColumn({ name: "INDEX", type: "number" })
  id!: number;

  @Column({ name: "NAME", type: "varchar2", length: 255, nullable: true })
  name?: string;

  @Column({ name: "DISCOUNT1_YES_2_NO", type: "number", nullable: true })
  discount?: number;

  @Column({ name: "SERVICE_FEE1_YES_2_NO", type: "number", nullable: true })
  serviceFee?: number;

  @Column({ name: "ZOOM_IN_PRINT1_YES_2_NO", type: "number", nullable: true })
  zoomInPrint?: number;

  @Column({ name: "STOCK_MANAGE1_NO_2_YES", type: "number", nullable: true })
  stockManage?: number;

  @Column({ name: "DEPARTMENT_GROUP", type: "number", nullable: true })
  departmentGroup?: number;

  @Column({ name: "TAX_INDEX", type: "number", nullable: true })
  taxIndex?: number;

  @Column({ name: "MULTI_PRICE0_DEFAULT_PRICE_1_MULTI_PRICE", type: "number", nullable: true })
  multiPrice?: number;

  @Column({ name: "GET_WEIGHT_VALUE0_NO_1_YES", type: "number", nullable: true })
  getWeightValue?: number;

  @Column({ name: "SHOP_ID", type: "varchar2", length: 64, nullable: true })
  shopId?: string;
}
