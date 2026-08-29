import { DataSource } from "typeorm";
import oracledb from "oracledb";
import { Shop } from "./entities/Shop";
import { User } from "./entities/User";
import { Plu } from "./entities/Plu";
import { Department } from "./entities/Department";
import { Vip } from "./entities/Vip";
import { Sale } from "./entities/Sale";
import { Account } from "./entities/Account";
import { JournalEntry } from "./entities/JournalEntry";
import { JournalLine } from "./entities/JournalLine";
import { FiscalPeriod } from "./entities/FiscalPeriod";
import { Supplier } from "./entities/Supplier";
import { PurchaseOrder } from "./entities/PurchaseOrder";
import { PurchaseOrderLine } from "./entities/PurchaseOrderLine";
import { StockLedger } from "./entities/StockLedger";

let dataSource: DataSource | null = null;

function parseConnectString(cs: string): { host: string; port: number; serviceName: string } {
  const [hostPort, serviceName] = cs.split("/");
  const [host, portStr] = hostPort.split(":");
  return { host, port: parseInt(portStr || "1521"), serviceName: serviceName || "XEPDB1" };
}

const connStr = process.env.ORACLE_CONNECT_STRING || "localhost:1521/XEPDB1";
const { host, port, serviceName } = parseConnectString(connStr);

export async function getDataSource(): Promise<DataSource> {
  if (dataSource) return dataSource;

  dataSource = new DataSource({
    type: "oracle",
    driver: oracledb,
    username: process.env.ORACLE_USER || "shopx",
    password: process.env.ORACLE_PASSWORD || "shopx123",
    host,
    port,
    serviceName,
    entities: [Shop, User, Plu, Department, Vip, Sale, Account, JournalEntry, JournalLine, FiscalPeriod, Supplier, PurchaseOrder, PurchaseOrderLine, StockLedger],
    synchronize: false,
    logging: false,
  });

  try {
    await dataSource.initialize();
  } catch (err) {
    dataSource = null;
    throw err;
  }
  return dataSource;
}
