
import { notifyAdmin } from "../lib/onesignal";
import { prisma } from "../lib/prisma";

const TIMEOUT_MS = 300_000;
const CHECK_INTERVAL_MS = 15_000;

let checking = false;

async function checkSingleDevice(
  deviceId: string,
  lastReceivedAt: Date,
  wasOffline: boolean
) {
  const elapsed = Date.now() - lastReceivedAt.getTime();
  const isCurrentlyOffline = elapsed >= TIMEOUT_MS;

  if (isCurrentlyOffline && !wasOffline) {
    await notifyAdmin(
      "Peringatan HikerMap",
      `Node ${deviceId} tidak terdeteksi selama 5 menit. Periksa koneksi LoRa dan gateway.`
    );

    await prisma.deviceMonitorState.upsert({
      where: { deviceId },
      create: { deviceId, isOffline: true, lastSeenAt: lastReceivedAt },
      update: { isOffline: true, lastSeenAt: lastReceivedAt },
    });

    console.log(`[MONITOR] ${deviceId} dinyatakan offline`);
    return;
  }

  if (!isCurrentlyOffline && wasOffline) {
    await notifyAdmin(
      "Koneksi HikerMap Pulih",
      `Node ${deviceId} kembali terdeteksi. Paket posisi sudah diterima kembali.`
    );

    await prisma.deviceMonitorState.upsert({
      where: { deviceId },
      create: { deviceId, isOffline: false, lastSeenAt: lastReceivedAt },
      update: { isOffline: false, lastSeenAt: lastReceivedAt },
    });

    console.log(`[MONITOR] ${deviceId} kembali online`);
  }
}

async function checkDeviceStatus() {
  // Hindari pemeriksaan yang tumpang tindih.
  if (checking) return;
  checking = true;

  try {
    const latestPerDevice = await prisma.position.groupBy({
      by: ["deviceId"],
      _max: { receivedAt: true },
    });

    // Jangan menyatakan offline sebelum pernah ada paket.
    if (latestPerDevice.length === 0) return;

    const states = await prisma.deviceMonitorState.findMany({
      where: {
        deviceId: { in: latestPerDevice.map((entry) => entry.deviceId) },
      },
    });
    const stateByDevice = new Map(states.map((s) => [s.deviceId, s]));

    for (const entry of latestPerDevice) {
      const lastReceivedAt = entry._max.receivedAt;
      if (!lastReceivedAt) continue;

      const wasOffline = stateByDevice.get(entry.deviceId)?.isOffline ?? false;
      try {
        await checkSingleDevice(entry.deviceId, lastReceivedAt, wasOffline);
      } catch (error) {
        console.error(
          `[MONITOR] Gagal memeriksa status node ${entry.deviceId}:`,
          error
        );
      }
    }
  } catch (error) {
    console.error("[MONITOR] Gagal memeriksa status node:", error);
  } finally {
    checking = false;
  }
}

export function startDeviceMonitor() {
  // Pemeriksaan pertama langsung dijalankan.
  void checkDeviceStatus();

  // Pemeriksaan berikutnya setiap 15 detik.
  setInterval(() => {
    void checkDeviceStatus();
  }, CHECK_INTERVAL_MS);

  console.log("[MONITOR] Pemantauan node aktif; timeout 300 detik");
}
