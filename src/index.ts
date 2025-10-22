import express from "express";
import clientsRouter from "./routes/clients";
import { initRedis } from "./services/redis";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json());

app.use("/clients", clientsRouter);

const PORT = Number(process.env.PORT || 3000);

initRedis()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to initialize Redis", err);
    process.exit(1);
  });
