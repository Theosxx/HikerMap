import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";

const router = Router();

const hikerSchema = z.object({
  name: z.string().trim().min(1, "Nama pendaki wajib diisi").max(100),
  address: z.string().trim().min(1, "Alamat wajib diisi").max(100),
  phone: z.string().trim().min(1, "Nomor telepon wajib diisi").max(20),
  gender: z.enum(["MALE", "FEMALE"]),
  emergencyContact: z
    .string()
    .trim()
    .min(1, "Kontak darurat wajib diisi")
    .max(20),
  deviceId: z
    .string()
    .trim()
    .min(1, "Device ID tidak boleh kosong")
    .max(50)
    .nullable()
    .optional(),
  status: z.enum(["aktif", "selesai", "nonaktif"]).default("aktif"),
});

const hikerUpdateSchema = hikerSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "Minimal satu field harus diperbarui" }
);

function hasPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

function getUniqueConflictMessage(error: unknown): string {
  const meta =
    typeof error === "object" && error !== null && "meta" in error
      ? (error as { meta?: unknown }).meta
      : null;
  const serialized = JSON.stringify(meta ?? {}).toLowerCase();

  if (serialized.includes("device_id") || serialized.includes("deviceid")) {
    return "Node ini sudah memiliki data pendaki. Hapus data pendaki terlebih dahulu sebelum mengisi data baru.";
  }

  return "Nama atau alamat pendaki sudah terdaftar";
}

function parseHikerId(rawId: string | string[] | undefined): number | null {
  if (typeof rawId !== "string") return null;
  const id = Number(rawId);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// GET /api/hikers
router.get("/", async (req: Request, res: Response, next) => {
  try {
    const rawDeviceId =
      typeof req.query.deviceId === "string" ? req.query.deviceId.trim() : "";

    const hikers = await prisma.hiker.findMany({
      where: rawDeviceId ? { deviceId: rawDeviceId } : undefined,
      orderBy: { createdAt: "desc" },
    });

    return res.json({
      message: "Daftar pendaki berhasil diambil",
      data: hikers,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/hikers
router.post("/", async (req: Request, res: Response, next) => {
  try {
    const parsed = hikerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message: "Data pendaki tidak valid",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const hiker = await prisma.hiker.create({
      data: {
        ...parsed.data,
        deviceId: parsed.data.deviceId ?? null,
      },
    });

    return res.status(201).json({
      message: "Data pendaki berhasil disimpan",
      data: hiker,
    });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2002")) {
      return res.status(409).json({
        message: getUniqueConflictMessage(error),
      });
    }

    next(error);
  }
});

// PUT /api/hikers/:id
router.put("/:id", async (req: Request, res: Response, next) => {
  const id = parseHikerId(req.params.id);

  if (!id) {
    return res.status(400).json({
      message: "ID pendaki tidak valid",
    });
  }

  try {
    const parsed = hikerUpdateSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        message: "Data pendaki tidak valid",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const hiker = await prisma.hiker.update({
      where: { id },
      data: parsed.data,
    });

    return res.json({
      message: "Data pendaki berhasil diperbarui",
      data: hiker,
    });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2025")) {
      return res.status(404).json({
        message: "Data pendaki tidak ditemukan",
      });
    }

    if (hasPrismaErrorCode(error, "P2002")) {
      return res.status(409).json({
        message: getUniqueConflictMessage(error),
      });
    }

    next(error);
  }
});

// DELETE /api/hikers/device/:deviceId
router.delete("/device/:deviceId", async (req: Request, res: Response, next) => {
  const rawDeviceId = req.params.deviceId;
  const deviceId = typeof rawDeviceId === "string" ? rawDeviceId.trim() : "";

  if (!deviceId || deviceId.length > 50) {
    return res.status(400).json({
      message: "Device ID tidak valid",
    });
  }

  try {
    const deleted = await prisma.hiker.delete({
      where: { deviceId },
    });

    return res.json({
      message: "Data pendaki pada node berhasil dihapus",
      data: deleted,
    });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2025")) {
      return res.status(404).json({
        message: "Data pendaki untuk node tersebut tidak ditemukan",
      });
    }

    next(error);
  }
});

// DELETE /api/hikers/:id
router.delete("/:id", async (req: Request, res: Response, next) => {
  const id = parseHikerId(req.params.id);

  if (!id) {
    return res.status(400).json({
      message: "ID pendaki tidak valid",
    });
  }

  try {
    const deleted = await prisma.hiker.delete({
      where: { id },
    });

    return res.json({
      message: "Data pendaki berhasil dihapus",
      data: deleted,
    });
  } catch (error) {
    if (hasPrismaErrorCode(error, "P2025")) {
      return res.status(404).json({
        message: "Data pendaki tidak ditemukan",
      });
    }

    next(error);
  }
});

export default router;
