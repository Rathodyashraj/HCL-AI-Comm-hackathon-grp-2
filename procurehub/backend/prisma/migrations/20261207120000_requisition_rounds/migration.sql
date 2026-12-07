-- DropIndex
DROP INDEX "approval_steps_requisition_id_step_no_key";

-- AlterTable
ALTER TABLE "requisitions" ADD COLUMN     "submission_round" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "req_no" DROP NOT NULL;

-- AlterTable
ALTER TABLE "approval_steps" ADD COLUMN     "round" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE UNIQUE INDEX "approval_steps_requisition_id_round_step_no_key" ON "approval_steps"("requisition_id", "round", "step_no");

