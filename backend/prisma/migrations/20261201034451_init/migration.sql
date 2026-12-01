/*
  Warnings:

  - A unique constraint covering the columns `[device_id]` on the table `Hiker` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Hiker" ADD COLUMN     "device_id" VARCHAR(50);

-- CreateIndex
CREATE UNIQUE INDEX "Hiker_device_id_key" ON "Hiker"("device_id");
