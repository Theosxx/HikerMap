
import { notifyAdmin } from "../lib/onesignal";
import { prisma } from "../lib/prisma";

const TIMEOUT_MS = 60_000;
const CHECK_INTERVAL_MS = 15_000;

let checking = false;

async function checkDeviceStatus() {
  if (checking) return;

  checking = true;

  try {
    // Ambil semua node yang pernah mengirimkan paket.
    const devices = await prisma.position.groupBy({
      by: ["deviceId"],
    });

    for (const device of devices) {
      const deviceId = device.deviceId;

      const latest = await prisma.position.findFirst({
        where: { deviceId },
        orderBy: { receivedAt: "desc" },
      });

      if (!latest) continue;

      const state = await prisma.deviceMonitorState.findUnique({
        where: { deviceId },
      });

      const elapsed =
        Date.now() - latest.receivedAt.getTime();

      const isCurrentlyOffline = elapsed >= TIMEOUT_MS;
      const wasOffline = state?.isOffline ?? false;

      // Perubahan status ONLINE -> OFFLINE
      if (isCurrentlyOffline && !wasOffline) {
        await prisma.deviceMonitorState.upsert({
          where: { deviceId },
          create: {
            deviceId,
            isOffline: true,
          },
          update: {
            isOffline: true,
          },
        });

        await notifyAdmin(
          "Peringatan HikerMap",
          `Node ${deviceId} tidak mengirimkan paket selama 60 detik.`
        );

        console.log(`[MONITOR] ${deviceId} dinyatakan offline`);
      }

      // Perubahan status OFFLINE -> ONLINE
      if (!isCurrentlyOffline && wasOffline) {
        await prisma.deviceMonitorState.update({
          where: { deviceId },
          data: {
            isOffline: false,
          },
        });

        await notifyAdmin(
          "Koneksi HikerMap Pulih",
          `Node ${deviceId} kembali terdeteksi.`
        );

        console.log(`[MONITOR] ${deviceId} kembali online`);
      }
    }
  } catch (error) {
    console.error(
      "[MONITOR] Gagal memeriksa status node:",
      error
    );
  } finally {
    checking = false;
  }
}

export function startDeviceMonitor() {
  void checkDeviceStatus();

  setInterval(() => {
    void checkDeviceStatus();
  }, CHECK_INTERVAL_MS);

  console.log(
    "[MONITOR] Pemantauan multi-node aktif; timeout 60 detik"
  );
}
