import { Request, Response, Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";

const router = Router();

const DEFAULT_DEVICE_ID = "NODE-001";

const positionSchema = z.object({
  deviceId: z.string().min(1).max(50),
  counter: z.number().int().nonnegative(),
  status: z.enum(["FIX", "NOFIX"]),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  altitude: z.number(),
  satellites: z.number().int().nonnegative(),
  hdop: z.number().nonnegative(),
  rssi: z.number().int(),
  snr: z.number(),
});

const queryDeviceSchema = z.object({
  deviceId: z.string().min(1).max(50).default(DEFAULT_DEVICE_ID),
});

// POST /api/positions
router.post("/", async (req: Request, res: Response) => {
  const parsed = positionSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      message: "Format data posisi tidak valid",
      errors: parsed.error.flatten(),
    });
  }

  const { deviceId, ...positionData } = parsed.data;
  const receivedAt = new Date();

  try {
    // Gunakan transaksi agar Position dan DeviceMonitorState tersimpan bersamaan
    // atau gagal bersamaan.
    const result = await prisma.$transaction(async (tx) => {
      const position = await tx.position.upsert({
        where: {
          deviceId_counter: {
            deviceId,
            counter: positionData.counter,
          },
        },
        update: {
          ...positionData,
          receivedAt,
        },
        create: {
          deviceId,
          ...positionData,
          receivedAt,
        },
      });

      // Hapus lastSeenAt jika belum menambahkannya ke schema.prisma
      // Jika sudah ditambahkan, biarkan seperti ini:
      await tx.deviceMonitorState.upsert({
        where: { deviceId },
        update: { isOffline: false, lastSeenAt: receivedAt },
        create: { deviceId, isOffline: false, lastSeenAt: receivedAt },
      });

      return position;
    });

    return res.status(200).json({
      message: "Posisi berhasil disimpan",
      data: result,
    });
  } catch (error) {
    console.error("Gagal menyimpan posisi:", error);
    return res.status(500).json({
      message: "Gagal menyimpan posisi ke database",
    });
  }
});
// GET /api/positions?deviceId=NODE-001
router.get("/", async (req: Request, res: Response) => {
  const rawDeviceId =
    typeof req.query.deviceId === "string" ? req.query.deviceId.trim() : "";

  if (req.query.deviceId !== undefined && (!rawDeviceId || rawDeviceId.length > 50)) {
    return res.status(400).json({ message: "Parameter deviceId tidak valid" });
  }

  try {
    const positions = await prisma.position.findMany({
      where: rawDeviceId ? { deviceId: rawDeviceId } : undefined,
      orderBy: { receivedAt: "desc" },
      take: 200,
    });

    return res.status(200).json({
      message: "Data posisi berhasil diambil",
      data: positions,
    });
  } catch (error) {
    console.error("Gagal mengambil riwayat posisi:", error);
    return res.status(500).json({ message: "Gagal mengambil data posisi" });
  }
});

// GET /api/positions/latest?deviceId=NODE-001
router.get("/latest", async (req: Request, res: Response) => {
  const q = queryDeviceSchema.safeParse(req.query);
  if (!q.success) {
    return res.status(400).json({ message: "Parameter deviceId tidak valid" });
  }

  try {
    const position = await prisma.position.findFirst({
      where: { deviceId: q.data.deviceId },
      orderBy: { receivedAt: "desc" },
    });

    if (!position) {
      return res.status(404).json({ message: "Belum ada data posisi" });
    }

    return res.status(200).json({
      message: "Posisi terbaru berhasil diambil",
      data: position,
    });
  } catch (error) {
    console.error("Gagal mengambil posisi terbaru:", error);
    return res.status(500).json({ message: "Gagal mengambil posisi" });
  }
});

export default router;