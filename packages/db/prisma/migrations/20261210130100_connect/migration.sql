-- CreateEnum
CREATE TYPE "DeviceKind" AS ENUM ('medidor', 'controlador', 'sensor_nivel', 'gateway');

-- CreateEnum
CREATE TYPE "DeviceEventStatus" AS ENUM ('recebido', 'processado', 'aguardando_complemento', 'rejeitado');

-- CreateTable
CREATE TABLE "automation_devices" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "DeviceKind" NOT NULL,
    "adapter" TEXT NOT NULL DEFAULT 'generico-http-v1',
    "manufacturer" TEXT,
    "model" TEXT,
    "serial" TEXT,
    "protocol" TEXT,
    "pump_id" UUID,
    "tank_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "key_hash" TEXT NOT NULL,
    "key_prefix" TEXT NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_events" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "device_id" UUID NOT NULL,
    "external_id" TEXT NOT NULL,
    "adapter" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "raw" JSONB NOT NULL,
    "normalized" JSONB,
    "occurred_at" TIMESTAMPTZ(3),
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "DeviceEventStatus" NOT NULL DEFAULT 'recebido',
    "reason" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "refueling_id" UUID,
    "processed_at" TIMESTAMPTZ(3),
    "handled_by_id" UUID,

    CONSTRAINT "device_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "automation_devices_company_id_idx" ON "automation_devices"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "automation_devices_company_id_id_key" ON "automation_devices"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "automation_devices_farm_id_id_key" ON "automation_devices"("farm_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "device_events_refueling_id_key" ON "device_events"("refueling_id");

-- CreateIndex
CREATE INDEX "device_events_company_id_received_at_idx" ON "device_events"("company_id", "received_at");

-- CreateIndex
CREATE INDEX "device_events_company_id_status_idx" ON "device_events"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "device_events_device_id_external_id_key" ON "device_events"("device_id", "external_id");

-- AddForeignKey
ALTER TABLE "automation_devices" ADD CONSTRAINT "automation_devices_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_devices" ADD CONSTRAINT "automation_devices_farm_id_pump_id_fkey" FOREIGN KEY ("farm_id", "pump_id") REFERENCES "pumps"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_devices" ADD CONSTRAINT "automation_devices_farm_id_tank_id_fkey" FOREIGN KEY ("farm_id", "tank_id") REFERENCES "tanks"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_events" ADD CONSTRAINT "device_events_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_events" ADD CONSTRAINT "device_events_farm_id_device_id_fkey" FOREIGN KEY ("farm_id", "device_id") REFERENCES "automation_devices"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_events" ADD CONSTRAINT "device_events_refueling_id_fkey" FOREIGN KEY ("refueling_id") REFERENCES "refuelings"("id") ON DELETE SET NULL ON UPDATE CASCADE;
