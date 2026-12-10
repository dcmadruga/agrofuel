-- CreateEnum
CREATE TYPE "MeterType" AS ENUM ('horimetro', 'hodometro', 'nenhum');

-- CreateEnum
CREATE TYPE "MachineType" AS ENUM ('trator', 'colheitadeira', 'pulverizador', 'caminhao', 'utilitario', 'outro');

-- CreateEnum
CREATE TYPE "MeasurementMode" AS ENUM ('manual', 'semiautomatica', 'automatica');

-- CreateEnum
CREATE TYPE "RecordSource" AS ENUM ('manual', 'semiautomatico', 'automatico');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('entrada_recebimento', 'saida_abastecimento', 'transferencia_saida', 'transferencia_entrada', 'ajuste_positivo', 'ajuste_negativo', 'estorno');

-- CreateEnum
CREATE TYPE "RefuelingStatus" AS ENUM ('confirmado', 'estornado');

-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('pendente', 'recebida', 'cancelada');

-- CreateEnum
CREATE TYPE "InventoryMethod" AS ENUM ('regua', 'sensor', 'visual');

-- CreateTable
CREATE TABLE "fuel_products" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'L',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fuel_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activities" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "document" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operators" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID,
    "name" TEXT NOT NULL,
    "document" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tanks" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "capacity" DECIMAL(12,2) NOT NULL,
    "min_level" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tanks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pumps" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "tank_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "measurement" "MeasurementMode" NOT NULL DEFAULT 'manual',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pumps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "machines" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "MachineType" NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "year" INTEGER,
    "product_id" UUID NOT NULL,
    "meter_type" "MeterType" NOT NULL,
    "tank_capacity" DECIMAL(12,2) NOT NULL,
    "initial_meter" DECIMAL(12,1) NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "machines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "machine_meter_readings" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "machine_id" UUID NOT NULL,
    "value" DECIMAL(12,1) NOT NULL,
    "read_at" TIMESTAMPTZ(3) NOT NULL,
    "source" "RecordSource" NOT NULL DEFAULT 'manual',
    "refueling_id" UUID,
    "justification" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "machine_meter_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_purchases" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "document" TEXT NOT NULL,
    "purchased_liters" DECIMAL(12,2) NOT NULL,
    "unit_price" DECIMAL(12,4) NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "purchased_at" TIMESTAMPTZ(3) NOT NULL,
    "status" "PurchaseStatus" NOT NULL DEFAULT 'pendente',
    "notes" TEXT,
    "cancel_reason" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fuel_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_receipts" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "tank_id" UUID NOT NULL,
    "received_liters" DECIMAL(12,2) NOT NULL,
    "divergence_reason" TEXT,
    "received_at" TIMESTAMPTZ(3) NOT NULL,
    "movement_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fuel_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "tank_id" UUID NOT NULL,
    "type" "MovementType" NOT NULL,
    "liters" DECIMAL(12,2) NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "reason" TEXT,
    "ref_kind" TEXT NOT NULL,
    "ref_id" UUID NOT NULL,
    "reverses_id" UUID,
    "linked_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refuelings" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "machine_id" UUID NOT NULL,
    "operator_id" UUID NOT NULL,
    "tank_id" UUID NOT NULL,
    "pump_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "activity_id" UUID,
    "liters" DECIMAL(12,2) NOT NULL,
    "meter" DECIMAL(12,1),
    "full_tank" BOOLEAN NOT NULL DEFAULT false,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "source" "RecordSource" NOT NULL DEFAULT 'manual',
    "notes" TEXT,
    "meter_justification" TEXT,
    "balance_before" DECIMAL(12,2) NOT NULL,
    "balance_justification" TEXT,
    "idempotency_key" TEXT,
    "movement_id" UUID NOT NULL,
    "status" "RefuelingStatus" NOT NULL DEFAULT 'confirmado',
    "reversed_at" TIMESTAMPTZ(3),
    "reversed_by_id" UUID,
    "reversal_reason" TEXT,
    "reversal_movement_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refuelings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfers" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "from_tank_id" UUID NOT NULL,
    "to_tank_id" UUID NOT NULL,
    "liters" DECIMAL(12,2) NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "reason" TEXT,
    "out_movement_id" UUID NOT NULL,
    "in_movement_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_counts" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "tank_id" UUID NOT NULL,
    "method" "InventoryMethod" NOT NULL,
    "measured" DECIMAL(12,2) NOT NULL,
    "calculated" DECIMAL(12,2) NOT NULL,
    "difference" DECIMAL(12,2) NOT NULL,
    "adjustment_movement_id" UUID,
    "reason" TEXT,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_counts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fuel_products_company_id_name_key" ON "fuel_products"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_products_company_id_id_key" ON "fuel_products"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "activities_company_id_name_key" ON "activities"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "activities_company_id_id_key" ON "activities"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_company_id_id_key" ON "suppliers"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "operators_company_id_id_key" ON "operators"("company_id", "id");

-- CreateIndex
CREATE INDEX "tanks_company_id_idx" ON "tanks"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "tanks_farm_id_name_key" ON "tanks"("farm_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "tanks_farm_id_id_key" ON "tanks"("farm_id", "id");

-- CreateIndex
CREATE INDEX "pumps_company_id_idx" ON "pumps"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "pumps_farm_id_id_key" ON "pumps"("farm_id", "id");

-- CreateIndex
CREATE INDEX "machines_farm_id_idx" ON "machines"("farm_id");

-- CreateIndex
CREATE UNIQUE INDEX "machines_company_id_code_key" ON "machines"("company_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "machines_company_id_id_key" ON "machines"("company_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "machine_meter_readings_refueling_id_key" ON "machine_meter_readings"("refueling_id");

-- CreateIndex
CREATE INDEX "machine_meter_readings_machine_id_read_at_idx" ON "machine_meter_readings"("machine_id", "read_at");

-- CreateIndex
CREATE INDEX "fuel_purchases_company_id_purchased_at_idx" ON "fuel_purchases"("company_id", "purchased_at");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_purchases_farm_id_id_key" ON "fuel_purchases"("farm_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_receipts_purchase_id_key" ON "fuel_receipts"("purchase_id");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_receipts_movement_id_key" ON "fuel_receipts"("movement_id");

-- CreateIndex
CREATE INDEX "fuel_receipts_company_id_received_at_idx" ON "fuel_receipts"("company_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "fuel_receipts_farm_id_purchase_id_key" ON "fuel_receipts"("farm_id", "purchase_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_reverses_id_key" ON "stock_movements"("reverses_id");

-- CreateIndex
CREATE INDEX "stock_movements_tank_id_occurred_at_idx" ON "stock_movements"("tank_id", "occurred_at");

-- CreateIndex
CREATE INDEX "stock_movements_company_id_occurred_at_idx" ON "stock_movements"("company_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "refuelings_movement_id_key" ON "refuelings"("movement_id");

-- CreateIndex
CREATE UNIQUE INDEX "refuelings_reversal_movement_id_key" ON "refuelings"("reversal_movement_id");

-- CreateIndex
CREATE INDEX "refuelings_company_id_occurred_at_idx" ON "refuelings"("company_id", "occurred_at");

-- CreateIndex
CREATE INDEX "refuelings_machine_id_occurred_at_idx" ON "refuelings"("machine_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "refuelings_company_id_idempotency_key_key" ON "refuelings"("company_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "transfers_out_movement_id_key" ON "transfers"("out_movement_id");

-- CreateIndex
CREATE UNIQUE INDEX "transfers_in_movement_id_key" ON "transfers"("in_movement_id");

-- CreateIndex
CREATE INDEX "transfers_company_id_occurred_at_idx" ON "transfers"("company_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_counts_adjustment_movement_id_key" ON "inventory_counts"("adjustment_movement_id");

-- CreateIndex
CREATE INDEX "inventory_counts_company_id_occurred_at_idx" ON "inventory_counts"("company_id", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "farms_company_id_id_key" ON "farms"("company_id", "id");

-- AddForeignKey
ALTER TABLE "fuel_products" ADD CONSTRAINT "fuel_products_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operators" ADD CONSTRAINT "operators_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operators" ADD CONSTRAINT "operators_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tanks" ADD CONSTRAINT "tanks_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tanks" ADD CONSTRAINT "tanks_company_id_product_id_fkey" FOREIGN KEY ("company_id", "product_id") REFERENCES "fuel_products"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pumps" ADD CONSTRAINT "pumps_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pumps" ADD CONSTRAINT "pumps_farm_id_tank_id_fkey" FOREIGN KEY ("farm_id", "tank_id") REFERENCES "tanks"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machines" ADD CONSTRAINT "machines_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machines" ADD CONSTRAINT "machines_company_id_product_id_fkey" FOREIGN KEY ("company_id", "product_id") REFERENCES "fuel_products"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machine_meter_readings" ADD CONSTRAINT "machine_meter_readings_company_id_machine_id_fkey" FOREIGN KEY ("company_id", "machine_id") REFERENCES "machines"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "machine_meter_readings" ADD CONSTRAINT "machine_meter_readings_refueling_id_fkey" FOREIGN KEY ("refueling_id") REFERENCES "refuelings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_purchases" ADD CONSTRAINT "fuel_purchases_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_purchases" ADD CONSTRAINT "fuel_purchases_company_id_supplier_id_fkey" FOREIGN KEY ("company_id", "supplier_id") REFERENCES "suppliers"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_purchases" ADD CONSTRAINT "fuel_purchases_company_id_product_id_fkey" FOREIGN KEY ("company_id", "product_id") REFERENCES "fuel_products"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_receipts" ADD CONSTRAINT "fuel_receipts_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_receipts" ADD CONSTRAINT "fuel_receipts_farm_id_purchase_id_fkey" FOREIGN KEY ("farm_id", "purchase_id") REFERENCES "fuel_purchases"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_receipts" ADD CONSTRAINT "fuel_receipts_farm_id_tank_id_fkey" FOREIGN KEY ("farm_id", "tank_id") REFERENCES "tanks"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_receipts" ADD CONSTRAINT "fuel_receipts_movement_id_fkey" FOREIGN KEY ("movement_id") REFERENCES "stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_farm_id_tank_id_fkey" FOREIGN KEY ("farm_id", "tank_id") REFERENCES "tanks"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_reverses_id_fkey" FOREIGN KEY ("reverses_id") REFERENCES "stock_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_company_id_machine_id_fkey" FOREIGN KEY ("company_id", "machine_id") REFERENCES "machines"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_company_id_operator_id_fkey" FOREIGN KEY ("company_id", "operator_id") REFERENCES "operators"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_farm_id_tank_id_fkey" FOREIGN KEY ("farm_id", "tank_id") REFERENCES "tanks"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_farm_id_pump_id_fkey" FOREIGN KEY ("farm_id", "pump_id") REFERENCES "pumps"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_company_id_product_id_fkey" FOREIGN KEY ("company_id", "product_id") REFERENCES "fuel_products"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_company_id_activity_id_fkey" FOREIGN KEY ("company_id", "activity_id") REFERENCES "activities"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_movement_id_fkey" FOREIGN KEY ("movement_id") REFERENCES "stock_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refuelings" ADD CONSTRAINT "refuelings_reversal_movement_id_fkey" FOREIGN KEY ("reversal_movement_id") REFERENCES "stock_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_farm_id_from_tank_id_fkey" FOREIGN KEY ("farm_id", "from_tank_id") REFERENCES "tanks"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_farm_id_to_tank_id_fkey" FOREIGN KEY ("farm_id", "to_tank_id") REFERENCES "tanks"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_company_id_farm_id_fkey" FOREIGN KEY ("company_id", "farm_id") REFERENCES "farms"("company_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_counts" ADD CONSTRAINT "inventory_counts_farm_id_tank_id_fkey" FOREIGN KEY ("farm_id", "tank_id") REFERENCES "tanks"("farm_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
