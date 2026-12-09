-- CreateTable
CREATE TABLE "RentedMillEmployee" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "designation" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'STAFF',
    "payCycle" TEXT NOT NULL DEFAULT 'MONTHLY',
    "wageRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "joinDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RentedMillEmployee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentedMillAttendance" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PRESENT',
    "otHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "workNote" TEXT,
    "dayWage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "payrollId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RentedMillAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentedMillAdvance" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "recovered" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "expenseId" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentedMillAdvance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentedMillPayroll" (
    "id" TEXT NOT NULL,
    "payrollNo" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "cycle" TEXT NOT NULL,
    "periodFrom" TIMESTAMP(3) NOT NULL,
    "periodTo" TIMESTAMP(3) NOT NULL,
    "paidDays" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "grossAmount" DOUBLE PRECISION NOT NULL,
    "advanceDeducted" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netAmount" DOUBLE PRECISION NOT NULL,
    "paidDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "expenseId" TEXT,
    "advanceAlloc" TEXT,
    "notes" TEXT,
    "createdByName" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentedMillPayroll_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RentedMillEmployee_kind_idx" ON "RentedMillEmployee"("kind");

-- CreateIndex
CREATE INDEX "RentedMillEmployee_payCycle_idx" ON "RentedMillEmployee"("payCycle");

-- CreateIndex
CREATE INDEX "RentedMillEmployee_isActive_idx" ON "RentedMillEmployee"("isActive");

-- CreateIndex
CREATE INDEX "RentedMillAttendance_date_idx" ON "RentedMillAttendance"("date");

-- CreateIndex
CREATE INDEX "RentedMillAttendance_payrollId_idx" ON "RentedMillAttendance"("payrollId");

-- CreateIndex
CREATE UNIQUE INDEX "RentedMillAttendance_employeeId_date_key" ON "RentedMillAttendance"("employeeId", "date");

-- CreateIndex
CREATE INDEX "RentedMillAdvance_employeeId_idx" ON "RentedMillAdvance"("employeeId");

-- CreateIndex
CREATE INDEX "RentedMillAdvance_date_idx" ON "RentedMillAdvance"("date");

-- CreateIndex
CREATE UNIQUE INDEX "RentedMillPayroll_payrollNo_key" ON "RentedMillPayroll"("payrollNo");

-- CreateIndex
CREATE INDEX "RentedMillPayroll_employeeId_idx" ON "RentedMillPayroll"("employeeId");

-- CreateIndex
CREATE INDEX "RentedMillPayroll_periodFrom_idx" ON "RentedMillPayroll"("periodFrom");

-- CreateIndex
CREATE INDEX "RentedMillPayroll_status_idx" ON "RentedMillPayroll"("status");

-- AddForeignKey
ALTER TABLE "RentedMillAttendance" ADD CONSTRAINT "RentedMillAttendance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "RentedMillEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentedMillAttendance" ADD CONSTRAINT "RentedMillAttendance_payrollId_fkey" FOREIGN KEY ("payrollId") REFERENCES "RentedMillPayroll"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentedMillAdvance" ADD CONSTRAINT "RentedMillAdvance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "RentedMillEmployee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentedMillPayroll" ADD CONSTRAINT "RentedMillPayroll_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "RentedMillEmployee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

