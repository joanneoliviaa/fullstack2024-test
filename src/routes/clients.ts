import express from "express";
import multer from "multer";
import slugify from "slugify";
import { PrismaClient } from "@prisma/client";
import { uploadBufferToS3 } from "../services/s3";
import { redis } from "../services/redis";

const prisma = new PrismaClient();
const upload = multer({ storage: multer.memoryStorage() });
const router = express.Router();

function clientToRedisPayload(client: any) {
  // optionally remove sensitive fields or format
  return JSON.stringify(client);
}

// Create
router.post("/", upload.single("client_logo"), async (req, res) => {
  try {
    const body = req.body;
    const file = req.file;
    let slug = (body.slug || "").trim();
    if (!slug) {
      slug = slugify(body.name || "client", { lower: true, strict: true });
    }

    // ensure unique slug: append suffix if exists
    let slugCandidate = slug;
    let i = 0;
    while (await prisma.my_client.findUnique({ where: { slug: slugCandidate } })) {
      i++;
      slugCandidate = `${slug}-${i}`;
    }
    slug = slugCandidate;

    let client_logo = process.env.DEFAULT_LOGO_URL || "";
    if (file) {
      client_logo = await uploadBufferToS3(file.buffer, file.originalname, file.mimetype);
    }

    const now = new Date();
    const created = await prisma.my_client.create({
      data: {
        name: body.name,
        slug,
        is_project: body.is_project ?? "0",
        self_capture: body.self_capture ?? "1",
        client_prefix: body.client_prefix ?? "",
        client_logo,
        address: body.address || null,
        phone_number: body.phone_number || null,
        city: body.city || null,
        created_at: now,
        updated_at: now,
      },
    });

    // save to redis
    await redis.set(slug, clientToRedisPayload(created));

    res.status(201).json(created);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Read single (try Redis first)
router.get("/:slug", async (req, res) => {
  try {
    const slug = req.params.slug;
    const cached = await redis.get(slug);
    if (cached) {
      return res.json(JSON.parse(cached));
    }

    const client = await prisma.my_client.findUnique({ where: { slug } });
    if (!client) return res.status(404).json({ error: "Not found" });

    // do not cache deleted items
    if (!client.deleted_at) {
      await redis.set(slug, clientToRedisPayload(client));
    }
    res.json(client);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// List (skip deleted)
router.get("/", async (req, res) => {
  try {
    const clients = await prisma.my_client.findMany({
      where: { deleted_at: null },
      orderBy: { id: "desc" },
    });
    res.json(clients);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Update (by slug)
router.put("/:slug", upload.single("client_logo"), async (req, res) => {
  try {
    const slug = req.params.slug;
    const existing = await prisma.my_client.findUnique({ where: { slug } });
    if (!existing) return res.status(404).json({ error: "Not found" });

    const body = req.body;
    const file = req.file;
    let client_logo = existing.client_logo;

    if (file) {
      client_logo = await uploadBufferToS3(file.buffer, file.originalname, file.mimetype);
    }

    const updated = await prisma.my_client.update({
      where: { slug },
      data: {
        name: body.name ?? existing.name,
        is_project: body.is_project ?? existing.is_project,
        self_capture: body.self_capture ?? existing.self_capture,
        client_prefix: body.client_prefix ?? existing.client_prefix,
        client_logo,
        address: body.address ?? existing.address,
        phone_number: body.phone_number ?? existing.phone_number,
        city: body.city ?? existing.city,
        updated_at: new Date(),
      },
    });

    // regenerate redis
    if (!updated.deleted_at) {
      await redis.set(slug, clientToRedisPayload(updated));
    } else {
      await redis.del(slug);
    }

    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// Delete (soft delete): set deleted_at and remove redis key
router.delete("/:slug", async (req, res) => {
  try {
    const slug = req.params.slug;
    const existing = await prisma.my_client.findUnique({ where: { slug } });
    if (!existing) return res.status(404).json({ error: "Not found" });

    const deleted = await prisma.my_client.update({
      where: { slug },
      data: { deleted_at: new Date() },
    });

    // remove from redis (delete key)
    await redis.del(slug);

    res.json({ ok: true, deleted_at: deleted.deleted_at });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
