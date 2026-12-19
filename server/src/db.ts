import { setServers } from "node:dns";
import mongoose from "mongoose";
import { log } from "./logger.js";
import { ConnectionModel } from "./models/connection.model.js";
import { SessionModel } from "./models/session.model.js";
import { UserModel } from "./models/user.model.js";

/** False when MONGODB_URI isn't set: the server then keeps everything in memory. */
export const dbEnabled = (): boolean => mongoose.connection.readyState !== mongoose.ConnectionStates.disconnected;

/** Connects and makes sure the collections' indexes exist. `dbName` keeps this app apart from others on the cluster. */
export async function connectDb(uri: string, dbName: string): Promise<void> {
  const connect = () => mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 10_000 });
  try {
    await connect();
  } catch (err) {
    // On some networks Node finds no working DNS server for the SRV lookup that mongodb+srv:// needs
    if (!(err instanceof Error && err.message.includes("querySrv"))) throw err;
    log.warn("db", "DNS lookup for MongoDB failed, retrying with public DNS servers");
    setServers(["1.1.1.1", "8.8.8.8"]);
    await connect();
  }
  await Promise.all([UserModel.init(), SessionModel.init(), ConnectionModel.init()]);
}

export const disconnectDb = (): Promise<void> => mongoose.disconnect();
